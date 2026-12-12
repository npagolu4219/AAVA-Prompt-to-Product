/**
 * The browser sends the mock agent's draft with every request. Its shape is the contract the UI
 * renders, so the model must answer in that shape: we turn the draft into a strict JSON schema
 * (every property required, optional ones nullable) and then conform the answer back onto it.
 */
type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
type Schema = Record<string, unknown>

/** Union types from src/types/sdlc.ts. A field whose draft value is in one of these stays in it. */
const ENUMS: string[][] = [
  ['done', 'active', 'upcoming'],
  ['on-track', 'at-risk', 'off-track'],
  ['low', 'medium', 'high', 'critical'],
  ['must', 'should', 'could'],
  ['angular', 'react', 'vue', 'html'],
  ['todo', 'in-progress', 'done'],
  ['planned', 'designed', 'built', 'signed-off'],
  ['high', 'medium', 'low'],
  ['unit', 'e2e', 'a11y', 'visual', 'lint', 'performance'],
  ['open', 'fixing', 'resolved'],
  ['Dev', 'QA', 'Staging', 'Production'],
  ['healthy', 'degraded', 'down', 'not-deployed'],
  ['passed', 'running', 'failed', 'pending'],
  ['released', 'candidate', 'planned'],
  ['open', 'monitoring', 'resolved'],
  ['positive', 'neutral', 'negative'],
]
/** Keys the UI joins on (ids, built-in scenarios, versions): the model may not change them. */
const FIXED = new Set(['id', 'pattern', 'screenId', 'scenarioId', 'version'])
const ENUM_KEYS = new Set(['status', 'health', 'severity', 'priority', 'stack', 'confidence', 'kind', 'env', 'sentiment', 'name'])

const enumFor = (key: string, values: Json[]): string[] | null => {
  if (!ENUM_KEYS.has(key)) return null
  const strings = values.filter((v): v is string => typeof v === 'string')
  if (!strings.length) return null
  const sets = ENUMS.filter((set) => strings.every((s) => set.includes(s)))
  if (!sets.length) return null
  return [...new Set(sets.flat())]
}

const kindOf = (v: Json) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : typeof v === 'number' ? 'number' : typeof v)

/** Schema for the values seen at one place in the draft (all elements of an array, merged). */
function schemaOf(values: Json[], key = ''): Schema {
  const present = values.filter((v) => v !== null && v !== undefined)
  const nullable = present.length < values.length
  const withNull = (s: Schema): Schema => (nullable ? { anyOf: [s, { type: 'null' }] } : s)
  if (!present.length) return { type: 'null' }
  const kind = kindOf(present[0])
  if (kind === 'object') {
    const objects = present.filter((v) => kindOf(v) === 'object') as Record<string, Json>[]
    const keys = [...new Set(objects.flatMap((o) => Object.keys(o)))]
    const properties: Record<string, Schema> = {}
    for (const k of keys) {
      const vals = objects.map((o) => (k in o ? o[k] : null))
      properties[k] = schemaOf(vals, k)
    }
    return withNull({ type: 'object', properties, required: keys, additionalProperties: false })
  }
  if (kind === 'array') {
    const items = present.flatMap((v) => (Array.isArray(v) ? v : []))
    return withNull({ type: 'array', items: items.length ? schemaOf(items, key) : { type: 'string' } })
  }
  if (kind === 'string') {
    const allowed = enumFor(key, present)
    return withNull(allowed ? { type: 'string', enum: allowed } : { type: 'string' })
  }
  return withNull({ type: kind })
}

export function resultSchema(patch: Record<string, Json>): Schema {
  return {
    type: 'object',
    properties: {
      message: { type: 'string', description: 'The analysis shown in the chat, in Markdown.' },
      summary: { type: 'array', items: { type: 'string' }, description: 'One short line per artefact written.' },
      tools: {
        type: 'array',
        items: { type: 'object', properties: { agent: { type: 'string' }, name: { type: 'string' }, result: { type: 'string' } }, required: ['agent', 'name', 'result'], additionalProperties: false },
      },
      patch: schemaOf([patch]),
    },
    required: ['message', 'summary', 'tools', 'patch'],
    additionalProperties: false,
  }
}

/**
 * Fit the model's value onto the draft's shape. Wrong types fall back to the draft, nulls become
 * "absent" when the draft had no value, ids and enums stay valid, and arrays keep the model's
 * length (it may add or drop items) with each item conformed to the draft's first item.
 */
export function conform(value: unknown, draft: Json, key = ''): Json {
  if (draft === null || draft === undefined) return (value ?? null) as Json
  const kind = kindOf(draft)
  if (kind === 'array') {
    const d = draft as Json[]
    if (!Array.isArray(value)) return d
    if (!d.length) return value.filter((v) => typeof v === 'string') as Json
    return value.map((v, i) => conform(v, d[Math.min(i, d.length - 1)], key)).filter((v) => v !== null)
  }
  if (kind === 'object') {
    const d = draft as Record<string, Json>
    if (!value || typeof value !== 'object' || Array.isArray(value)) return d
    const v = value as Record<string, unknown>
    const out: Record<string, Json> = {}
    for (const k of Object.keys(d)) {
      const next = conform(v[k], d[k], k)
      if (next !== null || d[k] === null) out[k] = next
    }
    return out
  }
  if (kindOf(value as Json) !== kind) return draft
  if (kind === 'string') {
    const allowed = enumFor(key, [draft])
    if (allowed && !allowed.includes(value as string)) return draft
    if (!(value as string).trim()) return draft
  }
  if (kind === 'number' && !Number.isFinite(value as number)) return draft
  return value as Json
}

/** Ids must keep pointing at the draft's items (stories → screens → suites). Re-key by position. */
export function keepIds(value: Json, draft: Json): Json {
  if (Array.isArray(value) && Array.isArray(draft)) {
    const last = draft.at(-1)
    return value.map((v, i) => {
      if (i < draft.length) return keepIds(v, draft[i])
      // A new item: it may not point at a scenario or screen that does not exist.
      if (!v || typeof v !== 'object' || Array.isArray(v) || !last || typeof last !== 'object' || Array.isArray(last)) return v
      const item = { ...v }
      if ('scenarioId' in last) item.scenarioId = last.scenarioId
      if ('screenId' in last) item.screenId = last.screenId
      if (typeof item.id === 'string' && draft.some((d) => d && typeof d === 'object' && !Array.isArray(d) && d.id === item.id)) item.id = `${item.id}-${i + 1}`
      return item
    })
  }
  if (value && draft && typeof value === 'object' && typeof draft === 'object' && !Array.isArray(value) && !Array.isArray(draft)) {
    const out: Record<string, Json> = {}
    for (const [k, v] of Object.entries(value)) out[k] = FIXED.has(k) && k in draft ? draft[k] : keepIds(v, draft[k] ?? null)
    return out
  }
  return value
}
