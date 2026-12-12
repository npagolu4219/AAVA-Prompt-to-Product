import { useMemo, useState } from 'react'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { useToast } from '@/app/providers/ToastProvider'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Modal } from '@/components/ui/Modal'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { PHASES } from '@/config/sdlc'
import { PageHeader } from '@/features/nav/PageHeader'
import { navigateHash, projectHash } from '@/features/nav/routing'
import type { PhaseId, StackId } from '@/types/sdlc'
import { cx, formatPercent } from '@/utils/format'
import { HealthBadge, Meter, PhaseTrack, Stat } from './parts'
import styles from './Projects.module.scss'

/**
 * Portfolio of projects, each moving through the SDLC (Discover → Operate). The lifecycle strip
 * counts projects per phase and doubles as a filter.
 */
export function ProjectsPage() {
  const { projects, phaseIndexOf, progressOf, screensOf } = useProjects()
  const [phase, setPhase] = useState<PhaseId | 'all'>('all')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  const counts = useMemo(() => PHASES.map((_, i) => projects.filter((p) => Math.min(phaseIndexOf(p), PHASES.length - 1) === i).length), [projects, phaseIndexOf])
  const shown = projects.filter((p) => {
    if (phase !== 'all' && PHASES[Math.min(phaseIndexOf(p), PHASES.length - 1)].id !== phase) return false
    const q = query.trim().toLowerCase()
    return !q || `${p.name} ${p.domain} ${p.owner} ${p.description}`.toLowerCase().includes(q)
  })

  const live = projects.filter((p) => phaseIndexOf(p) >= 6).length
  const atRisk = projects.filter((p) => p.health !== 'on-track').length
  const avg = projects.length ? projects.reduce((n, p) => n + progressOf(p), 0) / projects.length : 0
  const screens = projects.reduce((n, p) => n + screensOf(p).length, 0)

  return (
    <div className={styles.page}>
      <PageHeader
        icon="folder"
        title="Projects"
        subtitle="Every project runs the full SDLC: Discover, Define, Design, Build, Test, Deploy and Operate, with a human-approved gate after each phase"
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
            New project
          </Button>
        }
      />
      <div className={styles.body}>
        <div className={styles.stats}>
          <Stat label="Projects" value={projects.length} hint={`${screens} screens planned`} />
          <Stat label="Live in production" value={live} tone="good" hint="In Operate" />
          <Stat label="Need attention" value={atRisk} tone={atRisk ? 'warn' : 'good'} hint="At risk or off track" />
          <Stat label="Avg. lifecycle progress" value={formatPercent(avg)} hint="Across all gates" />
        </div>

        <nav className={styles.lifecycle} aria-label="Filter by SDLC phase">
          {PHASES.map((ph, i) => (
            <button key={ph.id} type="button" className={cx(styles.lcItem, phase === ph.id && styles.lcActive)} onClick={() => setPhase(phase === ph.id ? 'all' : ph.id)} aria-pressed={phase === ph.id}>
              <span className={styles.lcIcon}>
                <Icon name={ph.icon} size={16} />
              </span>
              <span className={styles.lcLabel}>{ph.label}</span>
              <strong>{counts[i]}</strong>
            </button>
          ))}
        </nav>

        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Icon name="search" size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects, owners, domains" aria-label="Search projects" />
          </label>
          {phase !== 'all' && (
            <Button size="sm" variant="ghost" icon="x" onClick={() => setPhase('all')}>
              {PHASES.find((p) => p.id === phase)!.label} only
            </Button>
          )}
        </div>

        {shown.length ? (
          <div className={styles.grid}>
            {shown.map((p) => {
              const idx = phaseIndexOf(p)
              const cur = PHASES[Math.min(idx, PHASES.length - 1)]
              const prog = progressOf(p)
              return (
                <a key={p.id} className={styles.projectCard} href={projectHash(p.id)}>
                  <div className={styles.pcTop}>
                    <span className={styles.avatar} aria-hidden>
                      {p.code}
                    </span>
                    <div className={styles.pcTitle}>
                      <strong>{p.name}</strong>
                      <span>{p.domain}</span>
                    </div>
                    <HealthBadge health={p.health} />
                  </div>
                  <p className={styles.pcDesc}>{p.description}</p>
                  <PhaseTrack index={idx} />
                  <div className={styles.pcPhase}>
                    <Badge tone="primary" size="sm" icon={cur.icon}>
                      {cur.label}
                    </Badge>
                    <span>
                      Phase {Math.min(idx + 1, PHASES.length)} of {PHASES.length}
                    </span>
                    <span className={styles.pcPct}>{formatPercent(prog)}</span>
                  </div>
                  <Meter value={prog} label={`${p.name} progress`} />
                  <div className={styles.pcFoot}>
                    <span>
                      <Icon name="user" size={13} /> {p.owner}
                    </span>
                    <span>
                      <Icon name="clock" size={13} /> Target {p.targetDate}
                    </span>
                    {p.custom && (
                      <Badge size="sm" tone="accent">
                        New
                      </Badge>
                    )}
                  </div>
                </a>
              )
            })}
          </div>
        ) : (
          <div className={styles.emptyPage}>
            <Icon name="folder" size={22} />
            <strong>No projects match</strong>
            <p>Clear the phase filter or search, or start a new project.</p>
          </div>
        )}
      </div>
      <NewProjectDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}

const STACKS: { value: StackId; label: string }[] = [
  { value: 'angular', label: 'Angular' },
  { value: 'react', label: 'React' },
  { value: 'vue', label: 'Vue' },
  { value: 'html', label: 'HTML' },
]

function NewProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { create, setPendingPrompt } = useProjects()
  const notify = useToast()
  const [form, setForm] = useState({ name: '', description: '', domain: '', owner: 'You', stack: 'angular' as StackId, targetDate: '' })
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const valid = form.name.trim().length > 1 && form.description.trim().length > 5

  const submit = () => {
    if (!valid) return
    const target = form.targetDate ? new Date(`${form.targetDate}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'TBD'
    const id = create({ ...form, name: form.name.trim(), description: form.description.trim(), domain: form.domain.trim() || 'General', targetDate: target })
    // The description is the first brief for the Discover agents.
    setPendingPrompt({ projectId: id, phase: 'discover', prompt: form.description.trim() })
    notify(`${form.name.trim()} created — Discover agents are analysing the problem`, 'success')
    setForm({ name: '', description: '', domain: '', owner: 'You', stack: 'angular', targetDate: '' })
    onClose()
    navigateHash(projectHash(id, 'discover'))
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New project"
      subtitle="It starts in Discover. Agents and your team move it through each gate."
      icon="folder"
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" icon="plus" disabled={!valid} onClick={submit}>
            Create project
          </Button>
        </>
      }
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label>
          <span>Project name</span>
          <input autoFocus value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Field Service App" />
        </label>
        <label>
          <span>Problem / description</span>
          <textarea rows={3} value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Who has the problem, and what should the product let them do?" />
        </label>
        <div className={styles.formRow}>
          <label>
            <span>Domain</span>
            <input value={form.domain} onChange={(e) => set({ domain: e.target.value })} placeholder="Retail · B2B" />
          </label>
          <label>
            <span>Owner</span>
            <input value={form.owner} onChange={(e) => set({ owner: e.target.value })} />
          </label>
        </div>
        <div className={styles.formRow}>
          <div className={styles.field}>
            <span>Target stack</span>
            <SegmentedControl value={form.stack} options={STACKS} onChange={(stack) => set({ stack })} label="Target stack" size="sm" block />
          </div>
          <label>
            <span>Target date</span>
            <input type="date" value={form.targetDate} onChange={(e) => set({ targetDate: e.target.value })} />
          </label>
        </div>
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
