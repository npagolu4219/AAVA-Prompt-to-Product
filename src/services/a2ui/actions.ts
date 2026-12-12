/**
 * A2UI user actions (two-way surfaces): a component's `action: { event: { name, context } }` is
 * resolved against the surface's data model, checked on the client, and only then sent to the agent.
 *
 *  - Only the paths the action names travel (A2UI v0.9): `context: { email: { path: '/user/email' } }`.
 *  - Client-side validation (required fields, email format) stops the action before any model call.
 *  - Secrets (passwords, card numbers, CVC…) are masked: a design agent never needs the real values.
 */
import { isBinding, type A2uiAction, type A2uiComponent } from '@/types/a2ui'
import type { SurfaceActionInput } from '@/types/run'
import { getAt } from '@/utils/jsonPatch'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SECRET_PATH = /pass(word)?|secret|token|pin\b|cvc|cvv|card|ssn|iban|account/i

/** The context entries of an action that are bindings: key → path. */
const boundPaths = (action: A2uiAction) =>
  Object.entries(action.event.context ?? {}).flatMap(([key, v]) => (isBinding(v) ? [[key, v.path] as const] : []))

/** The component whose `value` is bound to a path (the field the user filled in). */
const fieldAt = (components: A2uiComponent[], path: string) => components.find((c) => isBinding(c.value) && c.value.path === path)

const labelOf = (c: A2uiComponent | undefined, fallback: string) => (typeof c?.label === 'string' && c.label.trim() ? c.label.trim() : fallback)

/** Problems that stop the action on the client: empty required fields, invalid emails. */
export function validateAction(action: A2uiAction, components: A2uiComponent[], dataModel: Record<string, unknown>): string[] {
  const problems: string[] = []
  for (const [key, path] of boundPaths(action)) {
    const field = fieldAt(components, path)
    const value = getAt(dataModel, path)
    const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim())
    if (field?.required && empty) problems.push(`${labelOf(field, key)} is required`)
    else if (field?.type === 'email' && typeof value === 'string' && value && !EMAIL.test(value)) problems.push(`${labelOf(field, key)} isn’t a valid email`)
  }
  return problems
}

function mask(value: unknown): string {
  const s = String(value ?? '')
  if (!s) return ''
  const digits = s.replace(/\D/g, '')
  return digits.length >= 12 ? `•••• ${digits.slice(-4)}` : `•••• (${s.length} chars)`
}

/**
 * Resolve the action's context into values (literals pass through, bindings read the data model),
 * masking anything secret. The result is what the agent receives.
 */
export function resolveAction(action: A2uiAction, components: A2uiComponent[], dataModel: Record<string, unknown>, surfaceId: string, sourceComponentId?: string): SurfaceActionInput {
  const context: Record<string, unknown> = {}
  const masked: string[] = []
  for (const [key, v] of Object.entries(action.event.context ?? {})) {
    if (!isBinding(v)) {
      context[key] = v
      continue
    }
    const value = getAt(dataModel, v.path)
    const field = fieldAt(components, v.path)
    if (field?.type === 'password' || SECRET_PATH.test(v.path) || SECRET_PATH.test(key)) {
      context[key] = mask(value)
      masked.push(key)
    } else context[key] = value ?? null
  }
  return { name: action.event.name, context, surfaceId, sourceComponentId, masked }
}

/** "cabin: Business · email: ana@x.io" for chat and tool rows. */
export function describeContext(context: Record<string, unknown>, max = 6): string {
  const parts = Object.entries(context).map(([k, v]) => `${k}: ${typeof v === 'string' ? v || '—' : JSON.stringify(v)}`)
  return parts.length ? parts.slice(0, max).join(' · ') + (parts.length > max ? ` · +${parts.length - max} more` : '') : 'no values'
}
