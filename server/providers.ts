/**
 * Model providers. All answer with JSON in the schema we pass.
 *  - `azure-openai`: Microsoft Azure OpenAI (Azure AI Foundry), the models behind Microsoft Copilot.
 *    API key or Microsoft Entra ID (`az login`). Picked by default when AZURE_OPENAI_ENDPOINT is set.
 *  - `copilot`: GitHub Copilot through the Copilot SDK (billed to your Copilot plan).
 *  - `github-models`: the GitHub Models inference API.
 */
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Provider } from './types.ts'

/** A GitHub token from the environment, or from the GitHub CLI's login when allowed. */
export function githubToken(): string | undefined {
  const env = process.env.COPILOT_GITHUB_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  if (env) return env
  if (process.env.USE_GH_CLI_TOKEN === 'false') return undefined
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 }).trim() || undefined
  } catch {
    return undefined
  }
}

/** The JSON object in a model's answer (tolerates code fences and prose around it). */
export function parseJson<T = unknown>(text: string | undefined | null): T {
  if (!text?.trim()) throw new Error('The model returned no content')
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try {
    return JSON.parse(t) as T
  } catch {
    const start = t.indexOf('{')
    const end = t.lastIndexOf('}')
    if (start < 0 || end <= start) throw new Error('The model did not answer with JSON')
    return JSON.parse(t.slice(start, end + 1)) as T
  }
}

// Copilot SDK ---------------------------------------------------------------------------
type CopilotSdk = typeof import('@github/copilot-sdk')
type Client = InstanceType<CopilotSdk['CopilotClient']>

export class CopilotProvider implements Provider {
  readonly name = 'copilot'
  readonly label = 'GitHub Copilot'
  readonly model: string
  private client: Promise<Client> | null = null
  private readonly token: string | undefined

  constructor(model: string, token: string | undefined) {
    this.model = model
    this.token = token
  }

  private start(): Promise<Client> {
    this.client ??= (async () => {
      const { CopilotClient } = await import('@github/copilot-sdk')
      // "empty" mode: no user config, skills or MCP servers from this machine leak into sessions.
      // Session state lives in its own folder, and the runtime works in an empty directory.
      const home = process.env.SDLC_COPILOT_HOME || join(tmpdir(), 'aava-sdlc-copilot')
      const work = join(home, 'work')
      mkdirSync(work, { recursive: true })
      const client = new CopilotClient({
        mode: 'empty',
        baseDirectory: home,
        workingDirectory: work,
        ...(this.token ? { gitHubToken: this.token, useLoggedInUser: false } : { useLoggedInUser: true }),
        logLevel: 'error',
      })
      await client.start()
      return client
    })().catch((err) => {
      this.client = null
      throw err
    })
    return this.client
  }

  async complete(system: string, prompt: string, schema: Record<string, unknown> | null, signal: AbortSignal): Promise<string> {
    try {
      return await this.ask(this.model, system, prompt, schema, signal)
    } catch (err) {
      // Copilot plans differ in the models they include (Copilot Free has few): let Copilot pick.
      if (this.model === 'auto' || !/is not available/i.test((err as Error).message)) throw err
      console.warn(`Model "${this.model}" is not available on this Copilot plan; using "auto"`)
      return this.ask('auto', system, prompt, schema, signal)
    }
  }

  private async ask(model: string, system: string, prompt: string, schema: Record<string, unknown> | null, signal: AbortSignal): Promise<string> {
    const client = await this.start()
    const session = await client.createSession({
      model,
      systemMessage: { mode: 'replace', content: system },
      // The agents only reason over the project JSON: no shell, files, web or MCP.
      availableTools: [],
      onPermissionRequest: () => ({ kind: 'reject' }),
    })
    const abort = () => void session.abort().catch(() => {})
    signal.addEventListener('abort', abort, { once: true })
    try {
      const timeout = Number(process.env.SDLC_TIMEOUT_MS) || 240_000
      const reply = await session.sendAndWait(schema ? { prompt, responseSchema: schema } : { prompt }, timeout)
      const content = reply?.data.content
      if (!content) throw new Error('Copilot returned no content')
      return content
    } finally {
      signal.removeEventListener('abort', abort)
      await session.disconnect().catch(() => {})
    }
  }

  async close() {
    const client = await this.client?.catch(() => null)
    await client?.stop().catch(() => {})
    this.client = null
  }
}

// GitHub Models -------------------------------------------------------------------------
export class GitHubModelsProvider implements Provider {
  readonly name = 'github-models'
  readonly label = 'GitHub Models'
  readonly model: string
  private readonly token: string
  private readonly url: string

  constructor(model: string, token: string) {
    this.model = model
    this.token = token
    this.url = process.env.GITHUB_MODELS_URL || 'https://models.github.ai/inference/chat/completions'
  }

  async complete(system: string, prompt: string, schema: Record<string, unknown> | null, signal: AbortSignal): Promise<string> {
    const res = await fetch(this.url, {
      method: 'POST',
      signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        response_format: schema ? { type: 'json_schema', json_schema: { name: 'result', strict: true, schema } } : { type: 'json_object' },
      }),
    })
    if (!res.ok) throw new Error(`GitHub Models responded ${res.status}: ${(await res.text()).slice(0, 300)}`)
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const content = body.choices?.[0]?.message?.content
    if (!content) throw new Error('GitHub Models returned no content')
    return content
  }
}

// Azure OpenAI (Microsoft) --------------------------------------------------------------
/** A Microsoft Entra ID token for Azure OpenAI from the Azure CLI (`az login`), cached until near expiry. */
let entra: { token: string; expires: number } | null = null
function entraToken(): Promise<string> {
  if (entra && entra.expires - Date.now() > 5 * 60_000) return Promise.resolve(entra.token)
  return new Promise((resolve, reject) => {
    execFile('az', ['account', 'get-access-token', '--resource', 'https://cognitiveservices.azure.com', '-o', 'json'], { timeout: 20_000 }, (err, out) => {
      if (err) return reject(new Error('Azure OpenAI: no AZURE_OPENAI_API_KEY and no Azure CLI login (run `az login`, or set the key)'))
      try {
        const j = JSON.parse(out) as { accessToken: string; expires_on?: number; expiresOn?: string }
        entra = { token: j.accessToken, expires: j.expires_on ? j.expires_on * 1000 : Date.parse(j.expiresOn ?? '') || Date.now() + 30 * 60_000 }
        resolve(entra.token)
      } catch {
        reject(new Error('Azure OpenAI: could not read the Azure CLI token'))
      }
    })
  })
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })

export class AzureOpenAIProvider implements Provider {
  readonly name = 'azure-openai'
  readonly label = 'Azure OpenAI'
  /** The deployment name (Azure routes by deployment, not model id). */
  readonly model: string
  private readonly url: string
  private readonly v1: boolean
  private readonly key: string | undefined
  /** Set when the deployment rejects strict json_schema output: use JSON mode with the schema in the prompt. */
  private jsonMode = false

  constructor(endpoint: string, deployment: string, key: string | undefined) {
    const base = endpoint.replace(/\/+$/, '').replace(/\/openai(\/.*)?$/, '')
    const version = process.env.AZURE_OPENAI_API_VERSION || '2024-10-21'
    this.v1 = version === 'v1'
    this.url = this.v1 ? `${base}/openai/v1/chat/completions` : `${base}/openai/deployments/${encodeURIComponent(deployment)}/chat/completions?api-version=${version}`
    this.model = deployment
    this.key = key
  }

  async complete(system: string, prompt: string, schema: Record<string, unknown> | null, signal: AbortSignal): Promise<string> {
    const strict = Boolean(schema) && !this.jsonMode
    const res = await this.post(
      {
        ...(this.v1 ? { model: this.model } : {}),
        messages: [
          { role: 'system', content: schema && !strict ? `${system}\n\nAnswer with one JSON object that follows this JSON schema:\n${JSON.stringify(schema)}` : system },
          { role: 'user', content: prompt },
        ],
        response_format: strict ? { type: 'json_schema', json_schema: { name: 'result', strict: true, schema } } : { type: 'json_object' },
      },
      signal,
    )
    const text = await res.text()
    if (!res.ok) {
      // Older deployments or schemas outside the strict subset: fall back to JSON mode once, then stay there.
      if (strict && res.status === 400 && /response_format|json_schema|schema/i.test(text)) {
        console.warn(`Azure OpenAI: strict JSON schema rejected (${text.slice(0, 160)}); using JSON mode`)
        this.jsonMode = true
        return this.complete(system, prompt, schema, signal)
      }
      throw new Error(`Azure OpenAI responded ${res.status}: ${text.slice(0, 300)}`)
    }
    const body = JSON.parse(text) as { choices?: { message?: { content?: string; refusal?: string }; finish_reason?: string }[] }
    const choice = body.choices?.[0]
    if (choice?.finish_reason === 'content_filter') throw new Error('Azure OpenAI content filter blocked the answer')
    if (choice?.message?.refusal) throw new Error(`Azure OpenAI refused: ${choice.message.refusal.slice(0, 160)}`)
    const content = choice?.message?.content
    if (!content) throw new Error('Azure OpenAI returned no content')
    return content
  }

  /** POST with the timeout, and up to two waits on 429 (Retry-After). */
  private async post(body: unknown, signal: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(Number(process.env.SDLC_TIMEOUT_MS) || 240_000)])
    for (let attempt = 0; ; attempt++) {
      const auth: Record<string, string> = this.key ? { 'api-key': this.key } : { Authorization: `Bearer ${await entraToken()}` }
      const res = await fetch(this.url, { method: 'POST', signal: timeout, headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(body) }).catch((e: Error) => {
        if (timeout.aborted) throw e
        const cause = (e.cause as { code?: string } | undefined)?.code ?? e.message
        throw new Error(`Azure OpenAI not reachable at ${new URL(this.url).origin} (${cause}); check AZURE_OPENAI_ENDPOINT`)
      })
      if (res.status !== 429 || attempt >= 2) return res
      const after = Number(res.headers.get('retry-after')) || 5
      console.warn(`Azure OpenAI rate limit; retrying in ${after}s`)
      await wait(Math.min(after, 30) * 1000, timeout)
    }
  }
}

export function createProvider(): Provider | null {
  const azure = process.env.AZURE_OPENAI_ENDPOINT
  const kind = (process.env.SDLC_PROVIDER || (azure ? 'azure-openai' : 'copilot')).toLowerCase()
  if (kind === 'mock') return null
  if (kind === 'azure-openai' || kind === 'azure') {
    const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || process.env.SDLC_MODEL
    if (!azure) throw new Error('SDLC_PROVIDER=azure-openai needs AZURE_OPENAI_ENDPOINT (https://<resource>.openai.azure.com)')
    if (!deployment || deployment === 'auto') throw new Error('SDLC_PROVIDER=azure-openai needs AZURE_OPENAI_DEPLOYMENT (your model deployment name, e.g. gpt-4.1)')
    return new AzureOpenAIProvider(azure, deployment, process.env.AZURE_OPENAI_API_KEY || undefined)
  }
  // The Copilot SDK drives the Copilot CLI as a child process with a GitHub login: a local-server provider.
  if (kind === 'copilot' && process.env.VERCEL) throw new Error('GitHub Copilot runs on the local server only. On Vercel set AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_DEPLOYMENT and AZURE_OPENAI_API_KEY (or SDLC_PROVIDER=github-models with GITHUB_TOKEN) in the project settings')
  const token = githubToken()
  if (kind === 'github-models') {
    if (!token) throw new Error('SDLC_PROVIDER=github-models needs GITHUB_TOKEN (a token with the "models: read" permission)')
    return new GitHubModelsProvider(process.env.SDLC_MODEL || 'openai/gpt-4.1', token)
  }
  return new CopilotProvider(process.env.SDLC_MODEL || 'auto', token)
}
