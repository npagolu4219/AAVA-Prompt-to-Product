import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Icon, type IconName } from '@/components/ui/Icon'
import { PHASES } from '@/config/sdlc'
import type { Health, PhaseStatus } from '@/types/sdlc'
import { cx } from '@/utils/format'
import { HEALTH } from './labels'
import styles from './Projects.module.scss'

export function HealthBadge({ health, size = 'sm' }: { health: Health; size?: 'sm' | 'md' }) {
  const h = HEALTH[health]
  return (
    <Badge tone={h.tone} dot size={size}>
      {h.label}
    </Badge>
  )
}

/** Seven-segment lifecycle bar (done / active / upcoming). */
export function PhaseTrack({ index, label }: { index: number; label?: boolean }) {
  return (
    <div className={styles.track} role="img" aria-label={`Phase ${Math.min(index + 1, PHASES.length)} of ${PHASES.length}: ${PHASES[Math.min(index, PHASES.length - 1)].label}`}>
      {PHASES.map((ph, i) => {
        const st: PhaseStatus = i < index ? 'done' : i === index ? 'active' : 'upcoming'
        return (
          <span key={ph.id} className={cx(styles.seg, styles[st])} title={`${ph.label} · ${st}`}>
            {label && <span>{ph.label}</span>}
          </span>
        )
      })}
    </div>
  )
}

interface CardProps {
  title: string
  icon?: IconName
  meta?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}

export function Card({ title, icon, meta, actions, children, className }: CardProps) {
  return (
    <section className={cx(styles.card, className)}>
      <header className={styles.cardHead}>
        <h3>
          {icon && <Icon name={icon} size={15} />}
          {title}
        </h3>
        {meta && <span className={styles.cardMeta}>{meta}</span>}
        {actions && <div className={styles.cardActions}>{actions}</div>}
      </header>
      {children}
    </section>
  )
}

/** Horizontal meter, value 0–1. */
export function Meter({ value, tone = 'primary', label }: { value: number; tone?: 'primary' | 'success' | 'warning' | 'danger'; label?: string }) {
  return (
    <span className={cx(styles.meter, styles[`m-${tone}`])} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
      <span style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className={styles.stat}>
      <span>{label}</span>
      <strong className={tone && styles[tone]}>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  )
}

/** Tiny area chart for a short series. */
export function Sparkline({ data, height = 64, label }: { data: number[]; height?: number; label: string }) {
  if (data.length < 2) return null
  const w = 280
  const max = Math.max(...data)
  const min = Math.min(...data) * 0.9
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, height - 4 - ((v - min) / (max - min || 1)) * (height - 10)] as const)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg className={styles.spark} viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={`${line} L${w},${height} L0,${height} Z`} className={styles.sparkArea} />
      <path d={line} className={styles.sparkLine} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <Icon name={icon} size={20} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}
