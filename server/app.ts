/**
 * The agent server's routes, shared by `npm run server` (server/index.ts) and the Vercel function
 * (server/vercel.ts). Every route also answers under `/api`, which is what the app calls.
 *
 *   GET  /api/health
 *   POST /api/sdlc                         SDLC phase agents (Discover → Operate)
 *   POST /api/studio/design|refine|review  Studio screen designer for the in-browser pipeline
 *   POST /api/agui, /api/agui/resume       the whole Studio pipeline as an AG-UI SSE stream (local server)
 *
 * The browser sends the project, the phase, the user's message, the phase's chat history and the
 * rule-based agents' draft. The model rewrites the draft for this project, the answer is conformed
 * to the draft's shape, and the draft itself is returned when the model is not available.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { buildPrompt, SYSTEM_PROMPT } from './prompt.ts'
import { createProvider, parseJson } from './providers.ts'
import { conform, keepIds, resultSchema } from './shape.ts'
import type { ModelAnswer, PhaseResult, Provider, SdlcRequest } from './types.ts'
import { handleResume, handleRun } from './agui.ts'
import { designScreen, refineScreen, reviewScreen } from './studio.ts'

/**
 * CORS, for a page on another origin only: the app itself calls same-origin `/api` (Vite proxies it in
 * dev, Vercel routes it in production). The listed origins, or by default any http://localhost port.
 */
const ORIGINS = (process.env.SDLC_ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const allowed = (origin: string) => (ORIGINS.length ? ORIGINS.includes('*') || ORIGINS.includes(origin) : LOCAL.test(origin))
// Refine runs carry the screen's generated files.
const MAX_BODY = 8 * 1024 * 1024
const PHASES = new Set(['discover', 'define', 'design', 'build', 'test', 'deploy', 'operate'])

export let provider: Provider | null = null
export let providerError: string | null = null
try {
  provider = createProvider()
} catch (err) {
  providerError = (err as Error).message
}

export const log = (...args: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...args)

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin
  if (origin && allowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Max-Age', '600')
  }
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw Object.assign(new Error('Request body too large'), { status: 413 })
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('Body is not JSON'), { status: 400 })
  }
}

function validate(body: unknown): SdlcRequest {
  const b = body as Partial<SdlcRequest>
  const bad = (m: string) => Object.assign(new Error(m), { status: 400 })
  if (!b || typeof b !== 'object') throw bad('Expected a JSON object')
  if (!b.project || typeof b.project !== 'object' || typeof b.project.name !== 'string') throw bad('project is required')
  if (!b.phase || !PHASES.has(b.phase)) throw bad('phase must be one of discover…operate')
  if (typeof b.prompt !== 'string' || !b.prompt.trim()) throw bad('prompt is required')
  if (!b.draft || typeof b.draft !== 'object' || typeof b.draft.message !== 'string') throw bad('draft is required (the rule-based answer)')
  return { ...b, history: Array.isArray(b.history) ? b.history : [] } as SdlcRequest
}

async function runPhase(req: SdlcRequest, signal: AbortSignal): Promise<PhaseResult & { source: string; model?: string; note?: string }> {
  const { draft } = req
  if (!provider) return { ...draft, source: 'mock', note: providerError ?? 'SDLC_PROVIDER=mock' }
  const patch = (draft.patch ?? {}) as Record<string, never>
  const answer = parseJson<ModelAnswer>(await provider.complete(SYSTEM_PROMPT, buildPrompt(req), resultSchema(patch), signal))
  if (typeof answer?.message !== 'string') throw new Error('The model answer has no message')
  const fitted = keepIds(conform(answer.patch ?? {}, patch), patch) as Record<string, unknown>
  const summary = Array.isArray(answer.summary) ? answer.summary.filter((s) => typeof s === 'string' && s.trim()) : []
  const tools = Array.isArray(answer.tools) ? answer.tools.filter((t) => t && typeof t.agent === 'string' && typeof t.name === 'string' && typeof t.result === 'string') : []
  return {
    message: answer.message.trim() || draft.message,
    // Only the artefacts the draft writes; the gate ticks and hand-off are the rules' call.
    patch: Object.keys(patch).length ? fitted : {},
    summary: Object.keys(patch).length ? (summary.length ? summary : draft.summary) : [],
    tools: tools.length ? tools : draft.tools,
    ticks: draft.ticks,
    ...(draft.action ? { action: draft.action } : {}),
    source: provider.name,
    model: provider.model,
  }
}

/**
 * The request path without the `/api` prefix: the app calls `/api/studio/design` (same origin), a
 * direct call `http://localhost:8787/studio/design` keeps working. Vercel's route may also pass the
 * original path as `?path=` (see server/vercel-build.ts).
 */
export function routeOf(rawUrl: string | undefined): URL {
  const url = new URL(rawUrl ?? '/', 'http://localhost')
  const stripped = url.pathname.replace(/^\/api(?=\/|$)/, '')
  const forwarded = url.searchParams.get('path')
  url.pathname = stripped && stripped !== '/' ? stripped : forwarded ? `/${forwarded.replace(/^\/+/, '')}` : '/'
  return url
}

/** The whole agent server as one Node request handler: `npm run server` and the Vercel function both use it. */
export async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  cors(req, res)
  const url = routeOf(req.url)
  if (req.method === 'OPTIONS') return void res.writeHead(204).end()

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, provider: provider?.name ?? 'mock', label: provider?.label ?? 'Built-in agents', model: provider?.model ?? null, error: providerError })
  }

  if (req.method === 'POST' && url.pathname === '/sdlc') {
    const controller = new AbortController()
    res.on('close', () => !res.writableEnded && controller.abort())
    let input: SdlcRequest
    try {
      input = validate(await readJson(req))
    } catch (err) {
      return send(res, (err as { status?: number }).status ?? 400, { error: (err as Error).message })
    }
    const started = Date.now()
    try {
      const result = await runPhase(input, controller.signal)
      log(`${input.project.name} · ${input.phase} · ${result.source} · ${Date.now() - started}ms`)
      return send(res, 200, result)
    } catch (err) {
      if (controller.signal.aborted) return
      const message = (err as Error).message
      log(`${input.project.name} · ${input.phase} · failed: ${message}`)
      // The UI keeps working: it gets the rule-based answer and a note on why.
      return send(res, 200, { ...input.draft, source: 'mock', note: `${provider?.label ?? 'The model'} failed: ${message}` })
    }
  }

  // Studio designer for the in-browser pipeline (option 1).
  const studio = req.method === 'POST' && url.pathname.match(/^\/studio\/(design|refine|review)$/)?.[1]
  if (studio) {
    if (!provider) return send(res, 503, { error: providerError ?? 'SDLC_PROVIDER=mock: no model configured' })
    const controller = new AbortController()
    res.on('close', () => !res.writableEnded && controller.abort())
    const started = Date.now()
    try {
      const body = (await readJson(req)) as never
      const out = studio === 'design' ? await designScreen(provider, body, controller.signal) : studio === 'refine' ? await refineScreen(provider, body, controller.signal) : await reviewScreen(provider, body, controller.signal)
      log(`studio/${studio} · ${provider.name} · ${Date.now() - started}ms`)
      return send(res, 200, out)
    } catch (err) {
      if (controller.signal.aborted) return
      log(`studio/${studio} · failed: ${(err as Error).message}`)
      return send(res, (err as { status?: number }).status ?? 502, { error: (err as Error).message })
    }
  }

  // The whole Studio pipeline over AG-UI (option 2).
  if (req.method === 'POST' && url.pathname === '/agui') {
    try {
      return await handleRun(await readJson(req), req, res, provider, log)
    } catch (err) {
      if (res.headersSent) return void res.end()
      return send(res, (err as { status?: number }).status ?? 400, { error: (err as Error).message })
    }
  }
  if (req.method === 'POST' && url.pathname === '/agui/resume') {
    try {
      const out = handleResume(await readJson(req))
      return send(res, out.status, out.body)
    } catch (err) {
      return send(res, 400, { error: (err as Error).message })
    }
  }

  send(res, 404, { error: 'Not found' })
}
