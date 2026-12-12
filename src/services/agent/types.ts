import type { AgUiEvent } from '@/types/agui'
import type { HitlDecision, RunInput } from '@/types/run'

export type AgUiEventHandler = (event: AgUiEvent) => void

/**
 * The only contract the UI depends on. Two implementations:
 *  - MockAgentClient — scripted AAVA flow with dummy data (default)
 *  - HttpAgentClient — real AG-UI endpoint over SSE (set VITE_AGENT_URL)
 */
export interface AgentClient {
  readonly kind: 'mock' | 'http'
  /** Header chip text, e.g. "Mock agent", "Azure OpenAI designer", "AG-UI · GitHub Copilot". */
  readonly label: string
  /** Ask the agent server who answers (its /health); resolves to the label to show. */
  describe?(): Promise<string | null>
  run(input: RunInput, onEvent: AgUiEventHandler, signal: AbortSignal): Promise<void>
  resolveInterrupt(decision: HitlDecision): void | Promise<void>
}

/**
 * True when a response did not come from the agent server: no route (a static host's 404 page) or
 * a proxy that couldn't reach it (Vite's /api proxy while `npm run server` is down). The server
 * itself always answers JSON.
 */
export const notAgentServer = (res: Response) => !res.ok && !(res.headers.get('content-type') ?? '').includes('application/json')

/** The agent server's provider, e.g. "Azure OpenAI · gpt-4.1" or "GitHub Copilot · auto"; null if unreachable. */
export async function serverProvider(url: string): Promise<{ label: string; model: string | null; error: string | null } | null> {
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(4000) })
    if (!res.ok || notAgentServer(res)) return null
    const j = (await res.json()) as { label?: string; provider?: string; model?: string | null; error?: string | null }
    return { label: j.label ?? j.provider ?? 'Agent server', model: j.model ?? null, error: j.error ?? null }
  } catch {
    return null
  }
}

export const abortError = () => new DOMException('Run aborted', 'AbortError')
export const isAbortError = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'
