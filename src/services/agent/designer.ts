/**
 * Screen designer: the model-backed part of the Studio pipeline (Think → Act → Refine).
 *
 * The pipeline (flows.ts) stays the same everywhere; a designer only replaces the built-in pattern
 * with a screen composed for the prompt and project. Two places provide one:
 *  - the browser, when VITE_STUDIO_DESIGNER_URL is set (HttpDesigner → server/ POST /studio/*)
 *  - the server itself, when the whole pipeline runs there (VITE_AGENT_URL=…/agui)
 * Whatever comes back is cleaned by sanitizeDesign before it reaches the canvas.
 */
import type { A2uiComponent } from '@/types/a2ui'
import type { ProjectRunContext } from '@/types/run'
import type { ScenarioPlan } from '@/types/scenario'
import { notAgentServer, serverProvider } from './types'

/** The AAVA Play catalog (same list as features/canvas/preview/catalog, kept JSX-free for the server). */
export const CATALOG_NAMES = [
  'Column', 'Row', 'Grid',
  'AavaCard', 'AavaHeading', 'AavaText', 'AavaBadge', 'AavaDivider', 'AavaAvatar',
  'AavaTextField', 'AavaCheckbox', 'AavaToggle', 'AavaSelect',
  'AavaButton', 'AavaLink',
  'AavaStatCard', 'AavaBarChart', 'AavaTable', 'AavaList',
] as const

export interface DesignRequest {
  prompt: string
  /** The built-in pattern the rules picked: the starting point and the fallback. */
  draft: { title: string; screenType: string; plan: ScenarioPlan; components: A2uiComponent[]; dataModel: Record<string, unknown> }
  /** Reviewer notes on the plan (HITL ① edit). */
  planNotes: string[]
  /** A plan the reviewer rejected (HITL ① reject): propose a different one. */
  rejectedPlan?: string
  project: ProjectRunContext | null
  /** Screens already in the flow, for consistent naming and navigation. */
  otherScreens: { title: string; primaryAction?: string }[]
  dataSource: string | null
  figma: boolean
  /** The UI toolkit the code is generated for (Context → UI toolkit), e.g. @aava/play-core. */
  toolkit?: { package: string; spec: string; framework: string; components: Record<string, string | null> } | null
}

export interface ScreenDesign {
  title: string
  plan: ScenarioPlan
  components: A2uiComponent[]
  dataModel: Record<string, unknown>
  /** One or two sentences for the chat about what was designed and why. */
  message: string
  /** e.g. "GitHub Copilot · auto" */
  by: string
}

export interface RefineRequest {
  /** The user's change request, the verifier findings to fix, or a summary of the user's action. */
  instruction: string
  kind: 'user' | 'autofix' | 'action'
  /** kind "action": what the user did on the screen (two-way A2UI surface). */
  action?: { name: string; context: Record<string, unknown>; sourceComponentId?: string; masked: string[] }
  title: string
  components: A2uiComponent[]
  dataModel: Record<string, unknown>
  project: ProjectRunContext | null
}

export interface ScreenRefinement {
  components: A2uiComponent[]
  dataModel: Record<string, unknown>
  /** One line per change, for the changelog. */
  notes: string[]
  message: string
  by: string
}

export interface ReviewRequest {
  prompt: string
  title: string
  components: A2uiComponent[]
  project: ProjectRunContext | null
}

export interface ScreenReview {
  /** 0–1: how well the screen serves the brief, personas and acceptance criteria. */
  score: number
  summary: string
  findings: { componentId: string; rule: string; severity: 'hard' | 'soft'; issue: string; expected: string }[]
  by: string
}

export interface ScreenDesigner {
  /** Shown in the header chip and chat, e.g. "Azure OpenAI designer". */
  readonly label: string
  design(req: DesignRequest, signal: AbortSignal): Promise<ScreenDesign>
  refine(req: RefineRequest, signal: AbortSignal): Promise<ScreenRefinement>
  /** Optional: ask the server which provider designs (updates `label`). */
  describe?(): Promise<string>
  /** Optional critic pass in Verify (the server-side pipeline has one). */
  review?(req: ReviewRequest, signal: AbortSignal): Promise<ScreenReview>
}

// Cleaning ------------------------------------------------------------------------------
const MAX_COMPONENTS = 80
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Set `/a/b` in a nested object, creating parents. */
function setPath(model: Record<string, unknown>, path: string, value: unknown) {
  const keys = path.split('/').filter(Boolean)
  let node = model
  keys.forEach((k, i) => {
    if (i === keys.length - 1) {
      if (!(k in node)) node[k] = value
    } else {
      if (!isObj(node[k])) node[k] = {}
      node = node[k] as Record<string, unknown>
    }
  })
}

/**
 * Make a model's A2UI usable: unique ids, a `root`, children that exist, no cycles, a cap on size,
 * table rows as objects, actions in `{ event: { name } }` form and every binding present in the
 * data model. Components outside the catalog are kept: the verifiers flag them (DS-COMP-03).
 */
export function sanitizeDesign(rawComponents: unknown, rawModel: unknown): { components: A2uiComponent[]; dataModel: Record<string, unknown> } {
  const list = (Array.isArray(rawComponents) ? rawComponents : []).filter(isObj).slice(0, MAX_COMPONENTS * 2)
  const seen = new Set<string>()
  let components: A2uiComponent[] = []
  for (const raw of list) {
    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().replace(/\s+/g, '-') : ''
    if (!id || seen.has(id)) id = `${id || 'node'}-${components.length + 1}`
    seen.add(id)
    const c: A2uiComponent = { ...raw, id, component: typeof raw.component === 'string' ? raw.component : 'AavaText' }
    if (c.children !== undefined) c.children = Array.isArray(c.children) ? c.children.filter((x): x is string => typeof x === 'string') : []
    // Actions: accept "name" shorthand.
    if (typeof c.action === 'string') c.action = { event: { name: c.action } }
    if (c.action !== undefined && !(isObj(c.action) && isObj(c.action.event) && typeof c.action.event.name === 'string')) delete c.action
    // Tables: rows may come as arrays aligned with columns.
    if (c.component === 'AavaTable' && Array.isArray(c.columns) && Array.isArray(c.rows)) {
      const keys = (c.columns as unknown[]).map((col) => (isObj(col) ? String(col.key ?? '') : ''))
      c.rows = (c.rows as unknown[]).map((r) => (Array.isArray(r) ? Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '')])) : r)).filter(isObj)
    }
    for (const [k, v] of Object.entries(c)) if (v === null) delete c[k]
    components.push(c)
  }

  // Children must exist; a node has one parent; no node is its own ancestor.
  const ids = new Set(components.map((c) => c.id))
  const parent = new Map<string, string>()
  for (const c of components) {
    if (!c.children) continue
    c.children = c.children.filter((ch) => ch !== c.id && ids.has(ch) && !parent.has(ch) && (parent.set(ch, c.id), true))
  }
  // A root: keep "root", else wrap the top-level nodes in a Column.
  if (!ids.has('root')) {
    const top = components.filter((c) => !parent.has(c.id)).map((c) => c.id)
    components.unshift({ id: 'root', component: 'Column', gap: 'lg', children: top })
  } else if (parent.has('root')) {
    const p = components.find((c) => c.id === parent.get('root'))!
    p.children = p.children!.filter((x) => x !== 'root')
  }
  // Drop what the root can't reach (and anything past the cap).
  const byId = new Map(components.map((c) => [c.id, c]))
  const reach = new Set<string>()
  const walk = (id: string) => {
    if (reach.has(id) || reach.size >= MAX_COMPONENTS) return
    reach.add(id)
    byId.get(id)?.children?.forEach(walk)
  }
  walk('root')
  components = components.filter((c) => reach.has(c.id)).map((c) => (c.children ? { ...c, children: c.children.filter((x) => reach.has(x)) } : c))

  // A Grid of 2–4 stat cards gets one column per card.
  for (const c of components) {
    const kids = c.component === 'Grid' ? (c.children ?? []).map((id) => byId.get(id)) : []
    if (kids.length >= 2 && kids.length <= 4 && kids.every((k) => k?.component === 'AavaStatCard')) c.columns = kids.length
  }

  // Data model: every binding resolves.
  const dataModel: Record<string, unknown> = isObj(rawModel) ? structuredClone(rawModel) : {}
  for (const c of components) {
    const v = c.value
    if (isObj(v) && typeof v.path === 'string') {
      const empty = c.component === 'AavaCheckbox' || c.component === 'AavaToggle' ? false : c.component === 'AavaSelect' && Array.isArray(c.options) ? String(c.options[0] ?? '') : ''
      setPath(dataModel, v.path.startsWith('/') ? v.path : `/${v.path}`, empty)
      if (!v.path.startsWith('/')) c.value = { path: `/${v.path}` }
    }
  }
  return { components, dataModel }
}

/** Components whose JSON changed between two versions, plus the ones that are new. */
export function changedComponents(before: A2uiComponent[], after: A2uiComponent[]): A2uiComponent[] {
  const prev = new Map(before.map((c) => [c.id, JSON.stringify(c)]))
  return after.filter((c) => prev.get(c.id) !== JSON.stringify(c))
}

// Browser client ------------------------------------------------------------------------
/** Calls the designer endpoints of server/ (`npm run server`). */
export class HttpDesigner implements ScreenDesigner {
  /** "AI designer" until the server says which provider it runs (Azure OpenAI, GitHub Copilot…). */
  label = 'AI designer'
  private readonly url: string
  constructor(url: string) {
    this.url = url.replace(/\/$/, '')
  }
  private async post<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
    const res = await fetch(`${this.url}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }).catch((e: unknown) => {
      if (signal.aborted) throw e
      // A network error (no response at all): the agent server isn't running or isn't reachable.
      throw new Error(this.offline())
    })
    if (notAgentServer(res)) throw new Error(this.offline())
    const json = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok || json.error) throw new Error(json.error || `Designer responded ${res.status}`)
    return json
  }
  private offline() {
    return `no agent server at ${this.url}; start it with \`npm run server\` (or run \`npm run dev:all\`)`
  }
  async describe() {
    const p = await serverProvider(this.url)
    if (p) this.label = `${p.label} designer`
    return this.label
  }
  async design(req: DesignRequest, signal: AbortSignal) {
    const d = await this.post<ScreenDesign>('/studio/design', req, signal)
    return { ...d, ...sanitizeDesign(d.components, d.dataModel) }
  }
  async refine(req: RefineRequest, signal: AbortSignal) {
    const r = await this.post<ScreenRefinement>('/studio/refine', req, signal)
    return { ...r, ...sanitizeDesign(r.components, r.dataModel) }
  }
}
