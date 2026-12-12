import type { BadgeTone } from '@/components/ui/Badge'
import type { DesignScreenStatus, Health, Priority, Severity } from '@/types/sdlc'

export const HEALTH: Record<Health, { label: string; tone: BadgeTone }> = {
  'on-track': { label: 'On track', tone: 'success' },
  'at-risk': { label: 'At risk', tone: 'warning' },
  'off-track': { label: 'Off track', tone: 'danger' },
}

export const SEVERITY_TONE: Record<Severity, BadgeTone> = { low: 'neutral', medium: 'info', high: 'warning', critical: 'danger' }
export const PRIORITY_TONE: Record<Priority, BadgeTone> = { must: 'primary', should: 'info', could: 'neutral' }

export const SCREEN_STATUS: Record<DesignScreenStatus, { label: string; tone: BadgeTone }> = {
  planned: { label: 'Planned', tone: 'neutral' },
  designed: { label: 'Designed', tone: 'info' },
  built: { label: 'Built', tone: 'primary' },
  'signed-off': { label: 'Signed off', tone: 'success' },
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
