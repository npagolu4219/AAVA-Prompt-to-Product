/**
 * Studio on Copilot: the screen designer (plan + A2UI composition), the fixer and the critic.
 * Used two ways: over HTTP by the in-browser pipeline (POST /studio/design | refine | review) and
 * directly by the server-side pipeline (agui.ts).
 */
import { CATALOG_NAMES, sanitizeDesign, type DesignRequest, type RefineRequest, type ReviewRequest, type ScreenDesign, type ScreenDesigner, type ScreenRefinement, type ScreenReview } from '../src/services/agent/designer.ts'
import type { A2uiComponent } from '../src/types/a2ui.ts'
import type { ProjectRunContext } from '../src/types/run.ts'
import { parseJson } from './providers.ts'
import type { Provider } from './types.ts'

/** What each catalog component renders and the props it reads (features/canvas/preview/catalog). */
const CATALOG = `AAVA Play catalog (the ONLY allowed "component" values; props not listed are ignored):
Layout
- Column: gap "xs"|"sm"|"md"|"lg", align "center", maxWidth number (px, e.g. 420 for auth forms), children
- Row: justify "start"|"between"|"end"|"center", children (wraps on mobile)
- Grid: columns 2|3|4 (match the number of children, e.g. 3 stat cards → 3), children (collapses on mobile)
Content
- AavaCard: title, subtitle, children
- AavaHeading: text, level 1|2|3
- AavaText: text, tone "default"|"muted"|"subtle", size "sm"|"md"|"lg", weight "regular"|"strong", align "start"|"center"
- AavaBadge: text, tone "brand"|"primary"|"success"|"warning"|"danger"|"neutral"
- AavaDivider: label (optional, e.g. "or")
- AavaAvatar: name (initials are derived)
Inputs (value is a binding {"path": "/form/field"} into the data model)
- AavaTextField: label, type "text"|"email"|"password"|"tel"|"date"|"number"|"search", placeholder, required, hideLabel, value
- AavaSelect: label, options string[], hideLabel, value
- AavaCheckbox: label, value
- AavaToggle: label, description, value
Actions (action = {"event": {"name": "camelCaseEvent"}})
- AavaButton: label, variant "primary"|"secondary"|"ghost", fullWidth, icon ("plus"|"download"|"check"|"search"|"arrowRight"|"refresh"|"send"|"filter"), action
- AavaLink: text, action
Data display
- AavaStatCard: label, value (string), delta (always shown with an arrow and "vs prev.", e.g. "+3 days"), trend "up"|"down", sentiment "positive"|"negative"
- AavaBarChart: data [{"label": string, "value": number}], valuePrefix, valueSuffix
- AavaTable: columns [{"key": string, "label": string, "align"?: "end"}], rows [{key: string value}], statusKey (column rendered as a status badge; values Paid|Pending|Refunded|Failed|Active|Invited|Suspended|Churned get colours), action (row click)
- AavaList: variant "list"|"grid", items [{"title", "subtitle"?, "meta"?, "badge"?, "tone"?, "unread"?}], action (item click)`

const A2UI_RULES = `A2UI rules:
- A flat array of components: {"id": unique string, "component": one of the catalog names, "children"?: [ids], ...props}. The tree is rebuilt from the component with id "root" (a Column).
- Every id in "children" must exist; a node has exactly one parent. Keep it under 60 components.
- Inputs bind "value" to a path, and "dataModel" holds the initial value at that path (strings "", booleans false, select = first option).
- No colours, CSS, HTML, markdown or code in props. Only catalog components; anything else is blocked by Design Lint.
- Accessibility: start with one AavaHeading level 1; never skip heading levels; every input and button has a label.
- A button that submits inputs names them in its action context, so their values are sent back: {"event": {"name": "confirmBooking", "context": {"email": {"path": "/booking/email"}, "cabin": {"path": "/booking/cabin"}}}}.
- Content is real for the domain: specific labels, realistic sample rows (5–8), numbers and names. No lorem ipsum, no "Item 1".`

const SYSTEM_DESIGN = `You are the AAVA Layout Planner and A2UI Composer. You design one product screen at a time from AAVA Play components, as A2UI JSON that the AAVA Studio renders, verifies and compiles to Angular.

${CATALOG}

${A2UI_RULES}

Design well: one clear primary action (variant "primary"), secondary actions as "secondary"/"ghost", group related content in AavaCards, KPIs in a Grid of AavaStatCards, filters in a Row above tables/lists. Mobile-first: forms in a Column with maxWidth 420–560.
When a project context is given, design for its personas and make the screen satisfy every acceptance criterion of its stories.
The draft is the built-in pattern the rules picked: reuse what fits (especially rows that came from the user's database), change what doesn't fit the brief.

Answer with JSON only, no prose:
{"title": "Screen title", "plan": {"summary": "one sentence", "items": ["4–7 short plan items: layout, components, data, states"]}, "message": "1–2 sentences for the chat on the design decisions", "components": [...], "dataModel": {...}}`

const SYSTEM_REFINE = `You are the AAVA Fixer. You change an existing A2UI screen (AAVA Play components) as little as needed to do what is asked, keeping every untouched component exactly as it is (same id, same props).

${CATALOG}

${A2UI_RULES}

Answer with JSON only, no prose:
{"components": [the FULL updated component list], "dataModel": {...full data model}, "notes": ["one line per change, e.g. 'Made the primary button full width'"], "message": "one sentence summary"}
If the request can't be done with the catalog, return the components unchanged and explain in "message".`

const SYSTEM_REVIEW = `You are the AAVA Critic. You review one A2UI screen built from AAVA Play components against the brief, the personas and the acceptance criteria: information hierarchy, clarity of the primary action, empty/error states, labels and copy, and whether each acceptance criterion is visible on the screen.
Be specific and fair; a solid screen scores 0.9 or more. Only report real problems (at most 6). componentId must be an id from the screen ("root" for screen-level issues).`

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'number', description: '0–1' },
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          componentId: { type: 'string' },
          rule: { type: 'string', description: 'e.g. UX-HIER-01, UX-COPY-02, AC-COVER-01' },
          severity: { type: 'string', enum: ['hard', 'soft'] },
          issue: { type: 'string' },
          expected: { type: 'string' },
        },
        required: ['componentId', 'rule', 'severity', 'issue', 'expected'],
        additionalProperties: false,
      },
    },
  },
  required: ['score', 'summary', 'findings'],
  additionalProperties: false,
}

const projectBlock = (p: ProjectRunContext | null) =>
  p
    ? `# Project\n${JSON.stringify({ name: p.name, domain: p.domain, stack: p.stack, personas: p.personas, kpis: p.kpis, screen: p.screen, stories: p.stories })}\n`
    : ''

/** Long arrays in a draft (DB rows) are trimmed so the prompt stays small. */
const compact = (components: A2uiComponent[]) =>
  components.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Array.isArray(v) && v.length > 8 && k !== 'children' ? v.slice(0, 8) : v])))

async function ask<T>(provider: Provider, system: string, prompt: string, signal: AbortSignal, check: (v: T) => string | null): Promise<T> {
  let text = await provider.complete(system, prompt, null, signal)
  for (let attempt = 0; ; attempt++) {
    let problem: string
    try {
      const value = parseJson<T>(text)
      const bad = check(value)
      if (!bad) return value
      problem = bad
    } catch (e) {
      problem = (e as Error).message
    }
    if (attempt >= 1) throw new Error(problem)
    text = await provider.complete(system, `${prompt}\n\n# Your previous answer was rejected\n${problem}. Answer again with the JSON object only.`, null, signal)
  }
}

const hasComponents = (v: { components?: unknown }) => (Array.isArray(v?.components) && v.components.length > 1 ? null : 'The answer has no "components" array')

export async function designScreen(provider: Provider, req: DesignRequest, signal: AbortSignal): Promise<ScreenDesign> {
  const prompt = [
    projectBlock(req.project),
    req.otherScreens.length ? `# Screens already in this flow\n${req.otherScreens.map((s) => `- ${s.title}${s.primaryAction ? ` (primary action: ${s.primaryAction})` : ''}`).join('\n')}\n` : '',
    req.dataSource ? `# Data\nRows in the draft come from the connected database "${req.dataSource}": keep them where they fit.\n` : '',
    req.figma ? '# Source\nA Figma frame was attached; the draft reflects its structure. Stay close to it.\n' : '',
    req.toolkit
      ? `# UI toolkit\nThe screen compiles to ${req.toolkit.framework} with ${req.toolkit.package} (${req.toolkit.spec}). Catalog components map to: ${Object.entries(req.toolkit.components)
          .filter(([, v]) => v)
          .map(([k, v]) => `${k} → <${v}>`)
          .join(', ')}. Prefer components that map to the toolkit.\n`
      : '',
    `# Draft (built-in "${req.draft.title}" pattern, ${req.draft.screenType})`,
    JSON.stringify({ plan: req.draft.plan, components: compact(req.draft.components), dataModel: req.draft.dataModel }),
    req.planNotes.length ? `\n# Reviewer notes on the plan (apply them)\n${req.planNotes.map((n) => `- ${n}`).join('\n')}` : '',
    req.rejectedPlan ? `\n# The reviewer rejected this plan; propose a clearly different layout\n${req.rejectedPlan}` : '',
    `\n# Brief\n${req.prompt}`,
  ]
    .filter(Boolean)
    .join('\n')
  const raw = await ask<{ title?: string; plan?: { summary?: string; items?: string[] }; message?: string; components?: unknown; dataModel?: unknown }>(provider, SYSTEM_DESIGN, prompt, signal, hasComponents)
  const { components, dataModel } = sanitizeDesign(raw.components, raw.dataModel)
  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 60) : req.draft.title,
    plan: {
      summary: typeof raw.plan?.summary === 'string' ? raw.plan.summary : req.draft.plan.summary,
      items: Array.isArray(raw.plan?.items) ? raw.plan.items.filter((x): x is string => typeof x === 'string').slice(0, 8) : req.draft.plan.items,
    },
    message: typeof raw.message === 'string' ? raw.message : '',
    components,
    dataModel,
    by: by(provider),
  }
}

export async function refineScreen(provider: Provider, req: RefineRequest, signal: AbortSignal): Promise<ScreenRefinement> {
  const prompt = [
    projectBlock(req.project),
    `# Screen "${req.title}"`,
    JSON.stringify({ components: req.components, dataModel: req.dataModel }),
    req.kind === 'autofix'
      ? `\n# Verifier findings to fix (fix each one; change nothing else)\n${req.instruction}`
      : req.kind === 'action'
        ? `\n# The user acted on this screen\nAction "${req.action?.name}"${req.action?.sourceComponentId ? ` from #${req.action.sourceComponentId}` : ''}, values sent: ${JSON.stringify(req.action?.context ?? {})}${req.action?.masked.length ? ` (masked: ${req.action.masked.join(', ')})` : ''}.\nAnswer the way the running product would, on this same screen: e.g. a confirmation or summary card, results for the chosen filters, the next step's state, or a clear error. Use the values in text you write (never show a masked or redacted value). Don't change the values of the inputs the user filled in, and keep the rest of the screen as it is. "message" is one sentence for the chat.`
        : `\n# Change request\n${req.instruction}`,
  ]
    .filter(Boolean)
    .join('\n')
  const raw = await ask<{ components?: unknown; dataModel?: unknown; notes?: unknown; message?: string }>(provider, SYSTEM_REFINE, prompt, signal, hasComponents)
  const { components, dataModel } = sanitizeDesign(raw.components, raw.dataModel ?? req.dataModel)
  return {
    components,
    dataModel,
    notes: Array.isArray(raw.notes) ? raw.notes.filter((x): x is string => typeof x === 'string').slice(0, 10) : [],
    message: typeof raw.message === 'string' ? raw.message : '',
    by: by(provider),
  }
}

export async function reviewScreen(provider: Provider, req: ReviewRequest, signal: AbortSignal): Promise<ScreenReview> {
  const prompt = [projectBlock(req.project), `# Brief\n${req.prompt}`, `# Screen "${req.title}"`, JSON.stringify(compact(req.components))].filter(Boolean).join('\n')
  const raw = parseJson<ScreenReview>(await provider.complete(SYSTEM_REVIEW, prompt, REVIEW_SCHEMA, signal))
  const ids = new Set(req.components.map((c) => c.id))
  return {
    score: Math.max(0, Math.min(1, Number(raw.score) || 0.85)),
    summary: String(raw.summary ?? ''),
    findings: (Array.isArray(raw.findings) ? raw.findings : []).slice(0, 6).map((f) => ({ ...f, componentId: ids.has(f.componentId) ? f.componentId : 'root' })),
    by: by(provider),
  }
}

const by = (p: Provider) => `${p.label} · ${p.model}`

/** The designer the server-side pipeline uses. */
export class ProviderDesigner implements ScreenDesigner {
  readonly label: string
  private readonly provider: Provider
  constructor(provider: Provider) {
    this.provider = provider
    this.label = `${provider.label} designer`
  }
  design(req: DesignRequest, signal: AbortSignal) {
    return designScreen(this.provider, req, signal)
  }
  refine(req: RefineRequest, signal: AbortSignal) {
    return refineScreen(this.provider, req, signal)
  }
  review(req: ReviewRequest, signal: AbortSignal) {
    return reviewScreen(this.provider, req, signal)
  }
}

export { CATALOG_NAMES }
