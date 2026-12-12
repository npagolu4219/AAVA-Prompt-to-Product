/**
 * Deterministic verifiers for a composed A2UI screen: Design Lint (catalog, tokens, props,
 * structure), accessibility audit (labels, names, headings) and render checks (bindings, empty
 * collections). Built-in patterns ship with scripted findings; screens composed by a model are
 * inspected here instead, so their score reflects what was actually generated.
 */
import type { A2uiComponent } from '@/types/a2ui'
import type { Gap } from '@/types/run'
import type { QualityInput } from '@/types/scenario'
import { CATALOG_NAMES, type ScreenReview } from '@/services/agent/designer'

const CATALOG = new Set<string>(CATALOG_NAMES)
const LAYOUT = new Set(['Column', 'Row', 'Grid'])
const INPUTS = new Set(['AavaTextField', 'AavaSelect', 'AavaCheckbox', 'AavaToggle'])
const ENUMS: Record<string, Record<string, string[]>> = {
  Column: { gap: ['xs', 'sm', 'md', 'lg'], align: ['center', 'start', 'stretch'] },
  Row: { justify: ['start', 'between', 'end', 'center'] },
  AavaText: { tone: ['default', 'muted', 'subtle'], size: ['sm', 'md', 'lg'], weight: ['regular', 'strong'], align: ['start', 'center'] },
  AavaBadge: { tone: ['brand', 'primary', 'success', 'warning', 'danger', 'neutral'] },
  AavaButton: { variant: ['primary', 'secondary', 'ghost'] },
  AavaStatCard: { trend: ['up', 'down'], sentiment: ['positive', 'negative'] },
  AavaList: { variant: ['list', 'grid'] },
}
const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i

const clamp = (n: number) => Math.round(Math.max(0.4, Math.min(1, n)) * 100) / 100
const el = (c: A2uiComponent) => `#${c.id}`
const isBinding = (v: unknown): v is { path: string } => typeof v === 'object' && v !== null && typeof (v as { path?: unknown }).path === 'string'

function has(model: Record<string, unknown>, path: string) {
  let node: unknown = model
  for (const k of path.split('/').filter(Boolean)) {
    if (typeof node !== 'object' || node === null || !(k in node)) return false
    node = (node as Record<string, unknown>)[k]
  }
  return true
}

export function inspectComponents(components: A2uiComponent[], dataModel: Record<string, unknown>, review?: ScreenReview | null): QualityInput {
  const gaps: Gap[] = []
  const add = (g: Gap) => gaps.push(g)
  const ids = new Set(components.map((c) => c.id))
  let raw = 0

  // Headings in tree order.
  const byId = new Map(components.map((c) => [c.id, c]))
  const order: A2uiComponent[] = []
  const walk = (id: string, seen = new Set<string>()) => {
    const c = byId.get(id)
    if (!c || seen.has(id)) return
    seen.add(id)
    order.push(c)
    c.children?.forEach((ch) => walk(ch, seen))
  }
  walk('root')
  const headings = order.filter((c) => c.component === 'AavaHeading').map((c) => Math.min(3, Math.max(1, Number(c.level) || 1)))

  for (const c of components) {
    if (!CATALOG.has(c.component)) add({ el: el(c), prop: 'component', found: c.component, expected: 'AAVA Play catalog component', rule: 'DS-COMP-03', fix: 'component', severity: 'hard', source: 'lint' })
    c.children?.forEach((ch) => !ids.has(ch) && add({ el: el(c), prop: 'children', found: ch, expected: 'existing node id', rule: 'A2UI-TREE-01', fix: 'prop', severity: 'hard', source: 'lint' }))
    for (const [prop, allowed] of Object.entries(ENUMS[c.component] ?? {})) {
      const v = c[prop]
      if (typeof v === 'string' && !allowed.includes(v)) add({ el: el(c), prop, found: v, expected: allowed.join(' | '), rule: 'DS-PROP-01', fix: 'prop', severity: 'soft', source: 'lint' })
    }
    if (c.component === 'Grid' && ![2, 3, 4].includes(Number(c.columns))) add({ el: el(c), prop: 'columns', found: String(c.columns), expected: '2 | 3 | 4', rule: 'DS-PROP-01', fix: 'prop', severity: 'soft', source: 'lint' })
    for (const [prop, v] of Object.entries(c)) {
      if (typeof v === 'string' && RAW_COLOUR.test(v) && prop !== 'text') {
        raw++
        add({ el: el(c), prop, found: v, expected: 'AAVA colour token', rule: 'DS-COLOR-01', fix: 'token', severity: 'hard', source: 'lint' })
      }
      if (prop === 'style' || prop === 'className') add({ el: el(c), prop, found: 'inline styling', expected: 'catalog props only', rule: 'DS-STYLE-02', fix: 'prop', severity: 'soft', source: 'lint' })
    }
    if (INPUTS.has(c.component) && !(typeof c.label === 'string' && c.label.trim())) add({ el: el(c), prop: 'label', found: 'missing', expected: 'visible or sr-only label', rule: 'A11Y-LABEL-01', fix: 'a11y', severity: 'hard', source: 'audit' })
    if (c.component === 'AavaButton' && !(typeof c.label === 'string' && c.label.trim())) add({ el: el(c), prop: 'label', found: 'missing', expected: 'accessible name', rule: 'A11Y-NAME-01', fix: 'a11y', severity: 'hard', source: 'audit' })
    if ((c.component === 'AavaButton' || c.component === 'AavaLink') && !c.action) add({ el: el(c), prop: 'action', found: 'none', expected: 'event the screen handles', rule: 'UX-ACTION-01', fix: 'prop', severity: 'soft', source: 'critic' })
    if (isBinding(c.value) && !has(dataModel, c.value.path)) add({ el: el(c), prop: 'value', found: c.value.path, expected: 'path in the data model', rule: 'DATA-BIND-01', fix: 'prop', severity: 'soft', source: 'playwright' })
    if (c.component === 'AavaTable' && !(Array.isArray(c.rows) && c.rows.length)) add({ el: el(c), prop: 'rows', found: '0 rows', expected: 'sample or bound rows', rule: 'VIS-EMPTY-01', fix: 'prop', severity: 'soft', source: 'playwright' })
    if (c.component === 'AavaList' && !(Array.isArray(c.items) && c.items.length)) add({ el: el(c), prop: 'items', found: '0 items', expected: 'sample or bound items', rule: 'VIS-EMPTY-01', fix: 'prop', severity: 'soft', source: 'playwright' })
    if (c.component === 'AavaBarChart' && !(Array.isArray(c.data) && c.data.length)) add({ el: el(c), prop: 'data', found: '0 points', expected: 'series data', rule: 'VIS-EMPTY-01', fix: 'prop', severity: 'soft', source: 'playwright' })
  }
  if (!headings.length || headings[0] !== 1) add({ el: 'h1', prop: 'level', found: headings.length ? `h${headings[0]} first` : 'no heading', expected: 'one h1 first', rule: 'A11Y-HEAD-01', fix: 'a11y', severity: 'soft', source: 'audit' })
  headings.forEach((h, i) => i > 0 && h - headings[i - 1] > 1 && add({ el: `h${h}`, prop: 'level', found: `h${headings[i - 1]} → h${h}`, expected: 'no skipped levels', rule: 'A11Y-HEAD-02', fix: 'a11y', severity: 'soft', source: 'audit' }))

  for (const f of review?.findings ?? []) {
    add({ el: `#${f.componentId}`, prop: 'ux', found: f.issue, expected: f.expected, rule: f.rule || 'UX-CRITIC-01', fix: 'prop', severity: f.severity === 'hard' ? 'hard' : 'soft', source: 'critic' })
  }

  const count = (pred: (g: Gap) => boolean) => gaps.filter(pred).length
  const leaves = components.filter((c) => !LAYOUT.has(c.component))
  const lintErrors = count((g) => g.source === 'lint' && g.severity === 'hard')
  const a11yCritical = count((g) => g.source === 'audit' && g.severity === 'hard')
  const critic = review ? review.score : 0.94 - 0.03 * count((g) => g.source === 'critic')
  return {
    dims: [
      clamp(0.98 - 0.04 * count((g) => g.rule.startsWith('DS-PROP') || g.rule.startsWith('DS-STYLE')) - 0.15 * raw),
      clamp(leaves.length ? leaves.filter((c) => CATALOG.has(c.component)).length / leaves.length : 1),
      clamp(0.97 - 0.04 * count((g) => g.source === 'playwright') - 0.05 * count((g) => g.rule === 'A2UI-TREE-01')),
      clamp(0.98 - 0.12 * a11yCritical - 0.03 * count((g) => g.source === 'audit' && g.severity === 'soft')),
      clamp(critic - 0.04 * count((g) => g.source === 'critic' && g.severity === 'hard')),
    ],
    gaps,
    lintErrors,
    a11yCritical,
    rawColours: raw,
  }
}

/** Rule-based fixes for what the verifiers flag, used when no designer can fix it. */
export function autoFix(components: A2uiComponent[], gaps: Gap[]): { components: A2uiComponent[]; notes: string[] } {
  const notes: string[] = []
  const human = (id: string) => id.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, (m) => m.toUpperCase())
  const blocked = new Set(gaps.filter((g) => g.rule === 'DS-COMP-03').map((g) => g.el.slice(1)))
  let next = components.filter((c) => !blocked.has(c.id)).map((c) => (c.children ? { ...c, children: c.children.filter((x) => !blocked.has(x)) } : c))
  if (blocked.size) notes.push(`removed ${blocked.size} non-catalog component(s)`)
  next = next.map((c) => {
    const mine = gaps.filter((g) => g.el === `#${c.id}`)
    if (!mine.length) return c
    const out: A2uiComponent = { ...c }
    for (const g of mine) {
      if (g.rule === 'A11Y-LABEL-01' || g.rule === 'A11Y-NAME-01') out.label = human(c.id)
      if (g.rule === 'DS-PROP-01') out[g.prop] = g.expected.split(' | ')[0]
      if (g.rule === 'DS-COLOR-01' || g.rule === 'DS-STYLE-02') delete out[g.prop]
      if (g.rule === 'A2UI-TREE-01') out.children = (out.children ?? []).filter((x) => x !== g.found)
    }
    return out
  })
  const fixed = gaps.filter((g) => ['A11Y-LABEL-01', 'A11Y-NAME-01', 'DS-PROP-01', 'DS-COLOR-01', 'DS-STYLE-02', 'A2UI-TREE-01'].includes(g.rule)).length
  if (fixed) notes.push(`${fixed} lint / a11y fix(es)`)
  return { components: next, notes }
}
