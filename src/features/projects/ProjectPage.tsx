import { useEffect, useState } from 'react'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { useToast } from '@/app/providers/ToastProvider'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { PHASES, type PhaseMeta } from '@/config/sdlc'
import { PageHeader } from '@/features/nav/PageHeader'
import { navigateHash, projectHash } from '@/features/nav/routing'
import type { DesignScreen, PhaseId, Project } from '@/types/sdlc'
import { cx, formatPercent, formatRelative } from '@/utils/format'
import { useRun } from '@/app/providers/RunProvider'
import { useProjectChats } from './useProjectChats'
import { initials } from './labels'
import { Card, HealthBadge, Meter } from './parts'
import { PhaseAssistant } from './PhaseAssistant'
import { PhaseView } from './PhaseViews'
import styles from './Projects.module.scss'

interface Props {
  id: string
  phase?: string
  onBuild: (p: Project, screen: DesignScreen) => void
  /** Start a new conversation grounded on this project. */
  onChat: (p: Project, prompt: string) => void
  onOpenThread: (threadId: string) => void
  onOpenRoi: (projectName: string) => void
}

/** One project's SDLC: phase stepper, the selected phase's artefacts, and its gate. */
export function ProjectPage({ id, phase, onBuild, onChat, onOpenThread, onOpenRoi }: Props) {
  const { get, phaseIndexOf, statusOf, progressOf, approvalOf, remove, setActive } = useProjects()
  const project = get(id)
  // Visiting a project makes it the current one: Home and new Studio chats start inside it.
  useEffect(() => {
    if (project) setActive(project.id)
  }, [project, setActive])

  if (!project) {
    return (
      <div className={styles.page}>
        <PageHeader icon="folder" title="Project not found" />
        <div className={styles.body}>
          <div className={styles.emptyPage}>
            <Icon name="folder" size={22} />
            <strong>This project does not exist in this browser</strong>
            <p>It may have been removed.</p>
            <Button icon="chevronLeft" onClick={() => navigateHash(projectHash())}>
              All projects
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const idx = phaseIndexOf(project)
  const current = PHASES[Math.min(idx, PHASES.length - 1)]
  const selected = PHASES.find((p) => p.id === phase) ?? current
  const go = (ph: PhaseId) => navigateHash(projectHash(project.id, ph))

  return (
    <div className={styles.page}>
      <PageHeader
        icon="folder"
        title={project.name}
        subtitle={`${project.code} · ${project.domain} · ${project.build.stack[0]!.toUpperCase()}${project.build.stack.slice(1)} · owner ${project.owner}`}
        actions={
          <>
            <Button variant="ghost" icon="chevronLeft" onClick={() => navigateHash(projectHash())}>
              All projects
            </Button>
            {project.custom && (
              <Button
                variant="ghost"
                icon="trash"
                aria-label="Delete project"
                onClick={() => {
                  if (!window.confirm(`Delete ${project.name}? This cannot be undone.`)) return
                  remove(project.id)
                  navigateHash(projectHash())
                }}
              />
            )}
          </>
        }
      />
      <div className={cx(styles.body, styles.wide)}>
        <section className={styles.summary}>
          <p>{project.description}</p>
          <div className={styles.summaryMeta}>
            <HealthBadge health={project.health} size="md" />
            <span>
              <Icon name="clock" size={14} /> {project.startDate} → {project.targetDate}
            </span>
            <span className={styles.team} aria-label={`Team: ${project.team.map((t) => `${t.name}, ${t.role}`).join('; ')}`}>
              {project.team.slice(0, 5).map((t) => (
                <span key={t.name} className={styles.face} title={`${t.name} · ${t.role}`}>
                  {initials(t.name)}
                </span>
              ))}
            </span>
            <span className={styles.summaryProg}>
              <Meter value={progressOf(project)} label="Lifecycle progress" />
              <strong>{formatPercent(progressOf(project))}</strong>
            </span>
          </div>
        </section>

        <ol className={styles.stepper} aria-label="SDLC phases">
          {PHASES.map((ph, i) => {
            const st = statusOf(project, ph.id)
            const appr = approvalOf(project, ph.id)
            return (
              <li key={ph.id}>
                <button type="button" className={cx(styles.step, styles[st], selected.id === ph.id && styles.stepSel)} onClick={() => go(ph.id)} aria-current={selected.id === ph.id ? 'step' : undefined}>
                  <span className={styles.stepDot}>{st === 'done' ? <Icon name="check" size={14} /> : <Icon name={ph.icon} size={14} />}</span>
                  <span className={styles.stepText}>
                    <strong>
                      <span className={styles.stepNo}>{i + 1}</span> {ph.label}
                    </strong>
                    <small>{st === 'done' ? `✓ ${appr?.on ?? 'Approved'}` : st === 'active' ? 'In progress' : 'Upcoming'}</small>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>

        <div className={styles.layout}>
          <main className={styles.mainCol}>
            <div className={styles.phaseHead}>
              <div>
                <span className={styles.eyebrow}>
                  Phase {PHASES.indexOf(selected) + 1} · {selected.label}
                </span>
                <h2>{selected.question}</h2>
              </div>
              <div className={styles.agents} aria-label="AAVA agents in this phase">
                {selected.agents.map((a) => (
                  <Badge key={a} size="sm" tone="neutral" icon="sparkles">
                    {a}
                  </Badge>
                ))}
              </div>
            </div>
            <PhaseAssistant key={`chat-${project.id}-${selected.id}`} project={project} meta={selected} onBuild={onBuild} />
            <PhaseView key={`${project.id}-${selected.id}`} project={project} phase={selected.id} onBuild={onBuild} onOpenThread={onOpenThread} onOpenRoi={onOpenRoi} />
          </main>
          <aside className={styles.sideCol}>
            <GateCard project={project} meta={selected} />
            {selected.id === 'build' && <ChatsCard project={project} onChat={onChat} onOpenThread={onOpenThread} />}
            <ActivityCard project={project} onPhase={go} />
          </aside>
        </div>
      </div>
    </div>
  )
}

function GateCard({ project, meta }: { project: Project; meta: PhaseMeta }) {
  const { statusOf, gateOf, toggleCheck, approveGate, approvalOf, reopen, phaseIndexOf } = useProjects()
  const notify = useToast()
  const [note, setNote] = useState('')
  const status = statusOf(project, meta.id)
  const gate = gateOf(project, meta.id)
  const done = gate.filter((g) => g.done).length
  const approval = approvalOf(project, meta.id)
  const idx = PHASES.indexOf(meta)
  const isLastClosed = status === 'done' && idx === phaseIndexOf(project) - 1
  const next = PHASES[idx + 1]

  return (
    <Card
      title={`${meta.label} gate`}
      icon="shieldCheck"
      meta={
        <Badge size="sm" tone={status === 'done' ? 'success' : status === 'active' ? 'primary' : 'neutral'}>
          {status === 'done' ? 'Approved' : status === 'active' ? `${done}/${gate.length}` : 'Locked'}
        </Badge>
      }
    >
      <p className={styles.muted}>Exit criteria. A human approves the gate before the project moves on: agents propose and people decide.</p>
      <ul className={styles.checklist}>
        {gate.map((g, i) => (
          <li key={g.label}>
            <label className={cx(status !== 'active' && styles.locked)}>
              <input type="checkbox" checked={g.done} disabled={status !== 'active'} onChange={() => toggleCheck(project, meta.id, i)} />
              <span>{g.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {status === 'active' && (
        <>
          <Meter value={done / gate.length} tone={done === gate.length ? 'success' : 'primary'} label="Gate readiness" />
          <textarea className={styles.note} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approval note (optional)" aria-label="Approval note" />
          <Button
            variant="primary"
            block
            icon="check"
            disabled={done < gate.length}
            onClick={() => {
              approveGate(project, note.trim() || undefined)
              setNote('')
              notify(next ? `${meta.label} approved — ${project.name} moves to ${next.label}` : `${project.name}: lifecycle complete`, 'success')
              if (next) navigateHash(projectHash(project.id, next.id))
            }}
          >
            {next ? `Approve & move to ${next.label}` : 'Approve & close lifecycle'}
          </Button>
          {done < gate.length && <p className={styles.hint}>Tick every criterion to enable approval.</p>}
        </>
      )}
      {status === 'done' && approval && (
        <div className={styles.approved}>
          <Icon name="check" size={16} />
          <div>
            <strong>
              Approved by {approval.by} · {approval.on}
            </strong>
            {'note' in approval && approval.note && <p>“{approval.note}”</p>}
          </div>
          {isLastClosed && (
            <Button size="sm" variant="ghost" icon="undo" onClick={() => reopen(project)}>
              Reopen
            </Button>
          )}
        </div>
      )}
      {status === 'upcoming' && <p className={styles.hint}>Opens when the {PHASES[idx - 1]?.label} gate is approved.</p>}
    </Card>
  )
}

const SUGGEST: Record<PhaseId, (p: Project) => string[]> = {
  discover: (p) => [`Summarise the top pains for ${p.discover.personas[0]?.name ?? 'our users'}`, 'Sketch a landing screen that explains the value'],
  define: () => ['Draft the sign-in screen from the auth stories', 'Mock the main dashboard for the KPIs'],
  design: () => ['Wireframe the orders list with filters', 'Try a notifications inbox layout'],
  build: () => [],
  test: () => ['Fix contrast issues on the dashboard', 'Add empty and error states to the orders list'],
  deploy: () => ['Add a release notes banner to the dashboard', 'Build a maintenance-mode screen'],
  operate: (p) => [`Act on feedback: “${p.operate.feedback.find((f) => f.sentiment !== 'positive')?.quote ?? 'improve onboarding'}”`, 'Add a usage insights screen'],
}

/** Project-specific conversations: start one grounded on the project, or reopen a linked chat. */
function ChatsCard({ project, onChat, onOpenThread }: { project: Project; onChat: Props['onChat']; onOpenThread: Props['onOpenThread'] }) {
  const { phaseIndexOf, screensOf } = useProjects()
  const { isBusy } = useRun()
  const chats = useProjectChats(project.id)
  const [draft, setDraft] = useState('')
  const phase = PHASES[Math.min(phaseIndexOf(project), PHASES.length - 1)]
  const next = screensOf(project).filter((s) => s.status === 'planned' || s.status === 'designed')
  const suggestions = (phase.id === 'build' && next.length ? next.slice(0, 2).map((s) => `${s.title}: ${s.prompt}`) : SUGGEST[phase.id](project)).slice(0, 2)
  const send = (text: string) => {
    const t = text.trim()
    if (!t || isBusy) return
    onChat(project, t)
    setDraft('')
  }

  return (
    <Card title="Conversations" icon="message" meta={`${chats.length} linked`}>
      <form
        className={styles.chatForm}
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
      >
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(draft)
            }
          }}
          placeholder={`Ask AAVA to build for ${project.name}…`}
          aria-label={`New conversation for ${project.name}`}
        />
        <Button type="submit" variant="primary" size="sm" icon="send" disabled={!draft.trim() || isBusy}>
          Start
        </Button>
      </form>
      <p className={styles.hint}>The agents get this project’s personas, stories, acceptance criteria and stack.</p>
      {suggestions.length > 0 && (
        <div className={styles.suggest}>
          {suggestions.map((s) => (
            <button key={s} type="button" className={styles.chip} onClick={() => setDraft(s)} title={s}>
              <Icon name="sparkles" size={12} />
              <span>{s}</span>
            </button>
          ))}
        </div>
      )}
      {chats.length > 0 && (
        <ul className={cx(styles.sessions, styles.chatsList)}>
          {chats.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpenThread(c.id)} disabled={isBusy && !c.current}>
                <Icon name="message" size={14} />
                <span>{c.title}</span>
                {c.current ? (
                  <Badge size="sm" tone="primary">
                    {c.status === 'waiting' ? 'needs you' : c.status === 'running' ? 'running' : 'open'}
                  </Badge>
                ) : (
                  <small>{formatRelative(c.updatedAt)}</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

const BOTS = /^(AAVA|Monitoring|Pipeline|Critic|Playwright)/

function ActivityCard({ project, onPhase }: { project: Project; onPhase: (p: PhaseId) => void }) {
  const { activityOf } = useProjects()
  return (
    <Card title="Activity" icon="activity">
      <ul className={styles.activity}>
        {activityOf(project).slice(0, 8).map((a, i) => {
          const ph = PHASES.find((p) => p.id === a.phase)!
          return (
            <li key={i}>
              <span className={styles.face}>{BOTS.test(a.who) ? <Icon name="sparkles" size={12} /> : initials(a.who)}</span>
              <div>
                <p>
                  <strong>{a.who}</strong> {a.text}
                </p>
                <small>
                  {a.ago} ·{' '}
                  <button type="button" className={styles.linkBtn} onClick={() => onPhase(ph.id)}>
                    {ph.label}
                  </button>
                </small>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
