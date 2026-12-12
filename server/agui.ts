/**
 * Full Studio backend (option 2): POST /agui runs the AAVA pipeline Sense → Deliver on the server
 * and streams AG-UI events over SSE; POST /agui/resume answers its HITL interrupts.
 *
 * It runs the app's own pipeline (src/services/agent/mock/flows.ts, loaded through loader.ts) with a
 * Copilot designer: Copilot plans and composes the screen, critiques it in Verify and fixes it in
 * Refine; lint, accessibility, codegen, spec and flow linking are the same deterministic code the
 * browser uses. Point the app at it with VITE_AGENT_URL=http://localhost:8787/agui.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AgUiEvent } from '../src/types/agui.ts'
import type { HitlDecision, Interrupt, RunInput } from '../src/types/run.ts'
import { ProviderDesigner } from './studio.ts'
import type { Provider } from './types.ts'

/** Interrupts waiting for /agui/resume, by interrupt id. */
const pending = new Map<string, { resolve: (d: HitlDecision) => void; threadId: string }>()
const HITL_TIMEOUT_MS = 30 * 60_000

interface RunAgentInput {
  threadId?: string
  messages?: { role: string; content: string }[]
  forwardedProps?: { input?: RunInput; mode?: RunInput['mode']; options?: RunInput['options']; refine?: RunInput['context']; project?: RunInput['sdlc'] }
}

/** RunInput from the AG-UI body: the app sends it whole in forwardedProps.input. */
function toRunInput(body: RunAgentInput): RunInput {
  const fp = body.forwardedProps ?? {}
  const base = fp.input
  const prompt = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? base?.prompt ?? ''
  if (!prompt.trim()) throw Object.assign(new Error('No user message'), { status: 400 })
  return {
    threadId: body.threadId ?? base?.threadId ?? 'thread',
    prompt,
    mode: fp.mode ?? base?.mode ?? 'full',
    // The token never reaches the server's pipeline (nor any model).
    figma: base?.figma?.url ? { url: base.figma.url, token: '' } : undefined,
    options: { autoApprovePlan: false, speed: 1, ...(base?.options ?? fp.options ?? {}) },
    context: base?.context ?? fp.refine,
    screen: base?.screen ?? { id: 'screen-1', slug: 'screen', index: 0, max: 10 },
    project: base?.project ?? [],
    dataSource: base?.dataSource ?? null,
    resources: base?.resources ?? [],
    sdlc: base?.sdlc ?? fp.project ?? null,
    action: base?.action,
  }
}

export async function handleRun(body: unknown, req: IncomingMessage, res: ServerResponse, provider: Provider | null, log: (...a: unknown[]) => void) {
  const input = toRunInput(body as RunAgentInput)
  const { runFullFlow, runRefineFlow } = await import('../src/services/agent/mock/flows.ts')

  const controller = new AbortController()
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.flushHeaders()
  const write = (event: AgUiEvent) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify({ ...event, timestamp: Date.now() })}\n\n`)
  }
  // Comments keep proxies and the browser from closing the stream while a model or a human thinks.
  const ping = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15_000)
  req.on('close', () => controller.abort())
  res.on('close', () => controller.abort())

  const mine = new Set<string>()
  const ask = (interrupt: Interrupt) =>
    new Promise<HitlDecision>((resolve, reject) => {
      mine.add(interrupt.id)
      const timer = setTimeout(() => (pending.delete(interrupt.id), reject(new Error('No decision within 30 minutes'))), HITL_TIMEOUT_MS)
      pending.set(interrupt.id, { resolve: (d) => (clearTimeout(timer), resolve(d)), threadId: input.threadId })
      controller.signal.addEventListener('abort', () => (clearTimeout(timer), pending.delete(interrupt.id), reject(new DOMException('Run aborted', 'AbortError'))), { once: true })
    })

  const started = Date.now()
  const ctx = { input, emit: write, signal: controller.signal, ask, designer: provider ? new ProviderDesigner(provider) : null }
  try {
    await (input.mode === 'refine' && input.context ? runRefineFlow(ctx) : runFullFlow(ctx))
    log(`studio · ${input.mode} · “${input.prompt.slice(0, 40)}” · ${provider ? provider.name : 'rules'} · ${Date.now() - started}ms`)
  } catch (e) {
    if (!controller.signal.aborted) {
      const message = e instanceof Error ? e.message : String(e)
      log(`studio · failed: ${message}`)
      write({ type: 'RUN_ERROR', message })
    }
  } finally {
    clearInterval(ping)
    mine.forEach((id) => pending.delete(id))
    res.end()
  }
}

export function handleResume(body: unknown): { status: number; body: unknown } {
  const d = body as Partial<HitlDecision>
  if (!d?.interruptId || !['approve', 'edit', 'reject'].includes(String(d.decision))) return { status: 400, body: { error: 'interruptId and decision (approve | edit | reject) are required' } }
  const waiting = pending.get(d.interruptId)
  if (!waiting) return { status: 404, body: { error: 'No run is waiting on that interrupt' } }
  pending.delete(d.interruptId)
  waiting.resolve({ interruptId: d.interruptId, decision: d.decision!, note: typeof d.note === 'string' ? d.note : undefined })
  return { status: 200, body: { ok: true } }
}
