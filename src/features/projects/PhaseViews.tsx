import { useMemo, useState } from 'react'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { useToast } from '@/app/providers/ToastProvider'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { ScoreRing } from '@/components/ui/ScoreRing'
import { A2uiSurface } from '@/features/canvas/preview/A2uiSurface'
import { getTemplates } from '@/features/landing/templates'
import type { DesignScreen, EnvName, PhaseId, Project, Story } from '@/types/sdlc'
import { cx, formatRelative } from '@/utils/format'
import { PRIORITY_TONE, SCREEN_STATUS, SEVERITY_TONE } from './labels'
import { Card, Empty, Meter, Sparkline, Stat } from './parts'
import { useProjectChats } from './useProjectChats'
import styles from './Projects.module.scss'

interface ViewProps {
  project: Project
  onBuild: (p: Project, screen: DesignScreen) => void
  onOpenThread: (threadId: string) => void
  onOpenRoi: (projectName: string) => void
}

export function PhaseView({ phase, ...props }: ViewProps & { phase: PhaseId }) {
  switch (phase) {
    case 'discover':
      return <DiscoverView {...props} />
    case 'define':
      return <DefineView {...props} />
    case 'design':
      return <DesignView {...props} />
    case 'build':
      return <BuildView {...props} />
    case 'test':
      return <TestView {...props} />
    case 'deploy':
      return <DeployView {...props} />
    default:
      return <OperateView {...props} />
  }
}

const AGENT_PENDING = 'Nothing captured yet. The phase agents draft this once the project reaches this phase, and your team reviews it at the gate.'
const noop = () => undefined

// Discover ------------------------------------------------------------------------
function DiscoverView({ project }: ViewProps) {
  const d = project.discover
  return (
    <div className={styles.stack}>
      <Card title="Problem statement" icon="bulb">
        <p className={styles.lead}>{d.problem}</p>
      </Card>
      <div className={styles.stats}>
        <Stat label="Market size" value={d.marketSize} />
        <Stat label="Growth" value={d.growth} tone="good" />
        <Stat label="Competitors analysed" value={d.competitors.length} />
        <Stat label="Personas" value={d.personas.length} />
      </div>
      {d.trends.length > 0 && (
        <Card title="Market trends" icon="trendingUp" meta="Market Research agent">
          <ul className={styles.bullets}>
            {d.trends.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Competitive landscape" icon="layers" meta="Competitive Analysis agent">
        {d.competitors.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Competitor</th>
                  <th>Strengths</th>
                  <th>Gaps we can win on</th>
                  <th>Threat</th>
                </tr>
              </thead>
              <tbody>
                {d.competitors.map((c) => (
                  <tr key={c.name}>
                    <td>
                      <strong>{c.name}</strong>
                      <small>{c.positioning}</small>
                    </td>
                    <td>{c.strengths.join(' · ')}</td>
                    <td>{c.gaps.join(' · ')}</td>
                    <td>
                      <span className={styles.dots} aria-label={`Threat ${c.threat} of 5`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <i key={n} className={cx(n <= c.threat && styles.on)} />
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="search" title="No competitors yet">
            {AGENT_PENDING}
          </Empty>
        )}
      </Card>
      <Card title="Personas" icon="user" meta="Persona Manager">
        {d.personas.length ? (
          <div className={styles.personas}>
            {d.personas.map((p) => (
              <article key={p.name} className={styles.persona}>
                <header>
                  <span className={styles.face}>{p.name.slice(0, 1)}</span>
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.role}</small>
                  </div>
                </header>
                <blockquote>“{p.quote}”</blockquote>
                <div className={styles.twoCol}>
                  <div>
                    <span className={styles.eyebrow}>Goals</span>
                    <ul className={styles.bullets}>
                      {p.goals.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <span className={styles.eyebrow}>Pains</span>
                    <ul className={styles.bullets}>
                      {p.pains.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty icon="user" title="No personas yet">
            {AGENT_PENDING}
          </Empty>
        )}
      </Card>
    </div>
  )
}

// Define --------------------------------------------------------------------------
const STORY_STATUS: Record<Story['status'], { label: string; tone: 'neutral' | 'info' | 'success' }> = {
  todo: { label: 'To do', tone: 'neutral' },
  'in-progress': { label: 'In progress', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
}

function DefineView({ project }: ViewProps) {
  const d = project.define
  const { screensOf } = useProjects()
  const screens = screensOf(project)
  const [open, setOpen] = useState<string | null>(d.epics[0]?.id ?? null)
  const stories = d.epics.flatMap((e) => e.stories)
  const points = stories.reduce((n, s) => n + s.points, 0)
  const donePts = stories.filter((s) => s.status === 'done').reduce((n, s) => n + s.points, 0)

  if (!d.vision && !d.epics.length) {
    return (
      <Card title="Product definition" icon="fileText">
        <Empty icon="fileText" title="No PRD yet">
          {AGENT_PENDING}
        </Empty>
      </Card>
    )
  }

  return (
    <div className={styles.stack}>
      <Card title="Vision" icon="bulb" meta="PRD Generator">
        <p className={styles.lead}>{d.vision}</p>
      </Card>
      <div className={styles.stats}>
        <Stat label="Epics" value={d.epics.length} />
        <Stat label="Stories" value={stories.length} hint={`${points} points`} />
        <Stat label="Delivered" value={`${points ? Math.round((donePts / points) * 100) : 0}%`} hint={`${donePts} of ${points} pts`} tone={donePts ? 'good' : undefined} />
        <Stat label="Open risks" value={d.risks.length} tone={d.risks.some((r) => r.severity === 'critical' || r.severity === 'high') ? 'warn' : undefined} />
      </div>
      <Card title="Goals & KPIs" icon="gauge" meta="Goal & Metric Planner">
        <div className={styles.goals}>
          {d.goals.map((g) => (
            <div key={g.objective} className={styles.goal}>
              <strong>{g.objective}</strong>
              <ul>
                {g.kpis.map((k) => (
                  <li key={k.name}>
                    <span>{k.name}</span>
                    <span className={styles.kpiMove}>
                      {k.baseline} <Icon name="arrowRight" size={12} /> <b>{k.target}</b>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>
      <div className={styles.twoCol}>
        <Card title="In scope" icon="check">
          <ul className={styles.bullets}>
            {d.scopeIn.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Card>
        <Card title="Out of scope" icon="x">
          <ul className={cx(styles.bullets, styles.mutedList)}>
            {d.scopeOut.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Epics & stories" icon="list" meta="Epic & Story Generator">
        <div className={styles.epics}>
          {d.epics.map((e) => {
            const pts = e.stories.reduce((n, s) => n + s.points, 0)
            const done = e.stories.filter((s) => s.status === 'done').reduce((n, s) => n + s.points, 0)
            const isOpen = open === e.id
            return (
              <div key={e.id} className={styles.epic}>
                <button type="button" className={styles.epicHead} onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}>
                  <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={14} />
                  <span className={styles.mono}>{e.id}</span>
                  <strong>{e.title}</strong>
                  <Badge size="sm" tone={PRIORITY_TONE[e.priority]}>
                    {e.priority}
                  </Badge>
                  <span className={styles.epicMeter}>
                    <Meter value={pts ? done / pts : 0} tone="success" label={`${e.title} delivered`} />
                    <small>
                      {done}/{pts} pts
                    </small>
                  </span>
                </button>
                {isOpen && (
                  <ul className={styles.stories}>
                    {e.stories.map((s) => {
                      const sc = screens.find((x) => x.id === s.screenId)
                      return (
                        <li key={s.id}>
                          <div className={styles.storyTop}>
                            <span className={styles.mono}>{s.id}</span>
                            <span className={styles.storyTitle}>{s.title}</span>
                            <Badge size="sm" tone={STORY_STATUS[s.status].tone}>
                              {STORY_STATUS[s.status].label}
                            </Badge>
                            <span className={styles.points}>{s.points} pt</span>
                          </div>
                          <ul className={styles.ac}>
                            {s.acceptance.map((a) => (
                              <li key={a}>{a}</li>
                            ))}
                          </ul>
                          {sc && (
                            <small className={styles.storyScreen}>
                              <Icon name="layout" size={12} /> {sc.title} <code>{sc.route}</code>
                            </small>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </Card>
      <Card title="Risks" icon="alert">
        <ul className={styles.risks}>
          {d.risks.map((r) => (
            <li key={r.title}>
              <Badge size="sm" tone={SEVERITY_TONE[r.severity]}>
                {r.severity}
              </Badge>
              <div>
                <strong>{r.title}</strong>
                <p>{r.mitigation}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

// Design --------------------------------------------------------------------------
function ScreenThumb({ scenarioId }: { scenarioId: string }) {
  const tpl = useMemo(() => getTemplates().find((t) => t.id === scenarioId), [scenarioId])
  return (
    <div className={styles.thumb}>
      <div className={styles.thumbInner} aria-hidden inert>
        {tpl && <A2uiSurface surface={tpl.surface} onData={noop} onAction={noop} />}
      </div>
    </div>
  )
}

function DesignView({ project, onBuild }: ViewProps) {
  const d = project.design
  const { screensOf, addScreen, statusOf } = useProjects()
  const notify = useToast()
  const screens = screensOf(project)
  const stories = project.define.epics.flatMap((e) => e.stories)
  const [adding, setAdding] = useState(false)
  const editable = statusOf(project, 'design') !== 'upcoming' || Boolean(project.custom)

  return (
    <div className={styles.stack}>
      <Card title="Customer journey" icon="flow" meta="Journey Mapper">
        {d.journey.length ? (
          <div className={styles.journey}>
            {d.journey.map((j) => (
              <div key={j.stage} className={styles.jStage}>
                <div className={styles.jBar}>
                  <span style={{ height: `${j.emotion * 20}%` }} className={cx(j.emotion <= 2 ? styles.bad : j.emotion === 3 ? styles.warn : styles.good)} />
                </div>
                <strong>{j.stage}</strong>
                <small>{j.action}</small>
                {j.pain && <em>{j.pain}</em>}
              </div>
            ))}
          </div>
        ) : (
          <Empty icon="flow" title="No journey yet">
            {AGENT_PENDING}
          </Empty>
        )}
      </Card>

      <Card
        title="Screens & wireframes"
        icon="layout"
        meta={`${screens.length} screens · Layout Planner`}
        actions={
          editable && (
            <Button size="sm" icon="plus" onClick={() => setAdding((v) => !v)}>
              Add screen
            </Button>
          )
        }
      >
        {adding && (
          <div className={styles.addScreens}>
            <p className={styles.muted}>Start from an AAVA Play pattern. The Build phase sends its prompt to the Prompt-to-Product pipeline.</p>
            <div className={styles.chips}>
              {getTemplates().map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    addScreen(project, { title: t.title, route: `/${t.id}`, scenarioId: t.id, prompt: `${t.prompt} for ${project.name}` })
                    notify(`${t.title} added to ${project.name}`, 'success')
                    setAdding(false)
                  }}
                >
                  <Icon name="plus" size={12} /> {t.title}
                </button>
              ))}
            </div>
          </div>
        )}
        {screens.length ? (
          <div className={styles.screens}>
            {screens.map((s) => {
              const st = SCREEN_STATUS[s.status]
              const linked = stories.filter((x) => x.screenId === s.id).length
              return (
                <article key={s.id} className={styles.screenCard}>
                  <ScreenThumb scenarioId={s.scenarioId} />
                  <div className={styles.screenBody}>
                    <div className={styles.screenTop}>
                      <strong>{s.title}</strong>
                      <Badge size="sm" tone={st.tone}>
                        {st.label}
                      </Badge>
                    </div>
                    <small>
                      <code>{s.route}</code> · {linked} stor{linked === 1 ? 'y' : 'ies'}
                    </small>
                    {s.status === 'planned' || s.status === 'designed' ? (
                      <Button size="sm" variant="ghost" icon="wand" onClick={() => onBuild(project, s)}>
                        Build in Studio
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" icon="eye" onClick={() => onBuild(project, s)}>
                        Rebuild in Studio
                      </Button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <Empty icon="layout" title="No screens yet">
            Add screens from AAVA Play patterns. Each one becomes a Build task.
          </Empty>
        )}
      </Card>

      <div className={styles.twoCol}>
        <Card title="Feasibility" icon="gauge" meta="Feasibility Analyser">
          {d.feasibility.effortWeeks ? (
            <>
              <div className={styles.inlineStats}>
                <Stat label="Effort" value={`${d.feasibility.effortWeeks} wks`} />
                <Stat label="Confidence" value={d.feasibility.confidence} tone={d.feasibility.confidence === 'high' ? 'good' : d.feasibility.confidence === 'medium' ? undefined : 'warn'} />
              </div>
              <ul className={styles.bullets}>
                {d.feasibility.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </>
          ) : (
            <Empty icon="gauge" title="Not estimated yet" />
          )}
        </Card>
        <Card title="Design decisions" icon="book">
          {d.decisions.length ? (
            <ol className={styles.decisions}>
              {d.decisions.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ol>
          ) : (
            <Empty icon="book" title="No decisions logged" />
          )}
        </Card>
      </div>
    </div>
  )
}

// Build ---------------------------------------------------------------------------
function BuildView({ project, onBuild, onOpenThread }: ViewProps) {
  const b = project.build
  const { screensOf, setScreenStatus } = useProjects()
  const screens = screensOf(project)
  const sessions = useProjectChats(project.id)
  const built = screens.filter((s) => s.status === 'built' || s.status === 'signed-off').length

  return (
    <div className={styles.stack}>
      <div className={styles.stats}>
        <Stat label="Screens built" value={`${built}/${screens.length}`} hint="Via Prompt-to-Product" />
        <Stat label="Lines of code" value={b.loc.toLocaleString()} hint={b.stack} />
        <Stat label="AI-generated" value={`${Math.round(b.aiShare * 100)}%`} tone="good" hint="Of shipped code" />
        <Stat label="Studio sessions" value={sessions.length} hint="Linked chats" />
      </div>

      <Card title="Build board" icon="code" meta="Sense → Plan → Compose → Judge → Deliver per screen">
        {screens.length ? (
          <ul className={styles.board}>
            {screens.map((s) => {
              const st = SCREEN_STATUS[s.status]
              return (
                <li key={s.id}>
                  <div className={styles.boardMain}>
                    <strong>{s.title}</strong>
                    <small className={styles.prompt}>“{s.prompt}”</small>
                  </div>
                  <Badge size="sm" tone={st.tone}>
                    {st.label}
                  </Badge>
                  <div className={styles.boardActions}>
                    {s.status === 'built' && (
                      <Button size="sm" variant="ghost" icon="check" onClick={() => setScreenStatus(project, s.id, 'signed-off')}>
                        Sign off
                      </Button>
                    )}
                    <Button size="sm" variant={s.status === 'planned' || s.status === 'designed' ? 'primary' : 'secondary'} icon="wand" onClick={() => onBuild(project, s)}>
                      {s.status === 'planned' || s.status === 'designed' ? 'Build' : 'Refine'}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty icon="layout" title="Nothing to build yet">
            Add screens in the Design phase first.
          </Empty>
        )}
      </Card>

      <div className={styles.twoCol}>
        <Card title="Repository" icon="gitBranch">
          <dl className={styles.dl}>
            <dt>Repo</dt>
            <dd>
              <code>{b.repo}</code>
            </dd>
            <dt>Branch</dt>
            <dd>
              <code>{b.branch}</code>
            </dd>
            <dt>Stack</dt>
            <dd>{b.stack}</dd>
          </dl>
          {b.commits.length ? (
            <ul className={styles.commits}>
              {b.commits.map((c) => (
                <li key={c.sha}>
                  <code>{c.sha}</code>
                  <span>{c.message}</span>
                  <small>
                    {c.author} · {c.ago}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="gitBranch" title="No commits yet" />
          )}
        </Card>
        <Card title="Studio sessions" icon="message">
          {sessions.length ? (
            <ul className={styles.sessions}>
              {sessions.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onOpenThread(t.id)}>
                    <Icon name="message" size={14} />
                    <span>{t.title}</span>
                    <small>{t.updatedAt ? formatRelative(t.updatedAt) : t.current ? 'open now' : ''}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="message" title="No sessions yet">
              Click Build on a screen. The Studio opens with that screen’s prompt, and the chat is linked to this project.
            </Empty>
          )}
        </Card>
      </div>
    </div>
  )
}

// Test ----------------------------------------------------------------------------
function TestView({ project }: ViewProps) {
  const t = project.test
  const { screensOf } = useProjects()
  const screens = screensOf(project)
  const total = t.suites.reduce((n, s) => n + s.passed + s.failed + s.skipped, 0)
  const passed = t.suites.reduce((n, s) => n + s.passed, 0)
  const failed = t.suites.reduce((n, s) => n + s.failed, 0)
  const open = t.defects.filter((d) => d.status !== 'resolved')

  return (
    <div className={styles.stack}>
      <div className={styles.stats}>
        <Stat label="Coverage" value={`${Math.round(t.coverage * 100)}%`} tone={t.coverage >= 0.8 ? 'good' : t.coverage ? 'warn' : undefined} hint="Target 80%" />
        <Stat label="Tests passing" value={total ? `${passed}/${total}` : '—'} tone={failed ? 'warn' : total ? 'good' : undefined} />
        <Stat label="Failing" value={failed} tone={failed ? 'bad' : 'good'} />
        <Stat label="Open defects" value={open.length} tone={open.some((d) => d.severity === 'critical') ? 'bad' : open.length ? 'warn' : 'good'} />
      </div>
      <Card title="Test suites" icon="shieldCheck" meta="Critic · Playwright Verifier · axe">
        <ul className={styles.suites}>
          {t.suites.map((s) => {
            const n = s.passed + s.failed + s.skipped
            return (
              <li key={s.name}>
                <div>
                  <strong>{s.name}</strong>
                  <small>
                    {n ? `${s.passed} passed · ${s.failed} failed · ${s.skipped} skipped · ${s.durationS}s` : 'Not run yet'}
                  </small>
                </div>
                <span className={styles.suiteBar} aria-hidden>
                  {n > 0 && (
                    <>
                      <i className={styles.good} style={{ flex: s.passed }} />
                      <i className={styles.bad} style={{ flex: s.failed }} />
                      <i style={{ flex: s.skipped }} />
                    </>
                  )}
                </span>
                <Badge size="sm" tone={!n ? 'neutral' : s.failed ? 'danger' : 'success'}>
                  {!n ? 'pending' : s.failed ? 'failing' : 'passing'}
                </Badge>
              </li>
            )
          })}
        </ul>
      </Card>
      <Card title="Quality per screen" icon="gauge" meta="Weighted judge score">
        {Object.keys(t.quality).length ? (
          <div className={styles.quality}>
            {screens
              .filter((s) => t.quality[s.id] != null)
              .map((s) => (
                <div key={s.id}>
                  <ScoreRing score={t.quality[s.id]!} size={64} label={`${s.title} quality`} />
                  <span>{s.title}</span>
                </div>
              ))}
          </div>
        ) : (
          <Empty icon="gauge" title="No screens scored yet" />
        )}
      </Card>
      <Card title="Defects" icon="alert" meta={`${open.length} open`}>
        {t.defects.length ? (
          <ul className={styles.defects}>
            {t.defects.map((d) => (
              <li key={d.id} className={cx(d.status === 'resolved' && styles.resolved)}>
                <span className={styles.mono}>{d.id}</span>
                <Badge size="sm" tone={SEVERITY_TONE[d.severity]}>
                  {d.severity}
                </Badge>
                <span className={styles.defTitle}>{d.title}</span>
                <small>{d.screen}</small>
                <Badge size="sm" tone={d.status === 'resolved' ? 'success' : d.status === 'fixing' ? 'info' : 'warning'}>
                  {d.status}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon="check" title="No defects logged" />
        )}
      </Card>
    </div>
  )
}

// Deploy --------------------------------------------------------------------------
const ENV_TONE = { healthy: 'success', degraded: 'warning', down: 'danger', 'not-deployed': 'neutral' } as const
const STAGE_ICON = { passed: 'check', running: 'refresh', failed: 'x', pending: 'clock' } as const

function DeployView({ project }: ViewProps) {
  const dep = project.deploy
  const { versionIn, promote } = useProjects()
  const notify = useToast()

  return (
    <div className={styles.stack}>
      <Card title="Environments" icon="server" meta={dep.provider}>
        <div className={styles.envs}>
          {dep.environments.map((e, i) => {
            const v = versionIn(project, e.name)
            const promoted = v !== e.version
            const next = dep.environments[i + 1]
            const canPromote = Boolean(next && v && versionIn(project, next.name) !== v)
            const status = v ? (promoted ? 'healthy' : e.status === 'not-deployed' ? 'healthy' : e.status) : 'not-deployed'
            return (
              <div key={e.name} className={styles.env}>
                <div className={styles.envTop}>
                  <strong>{e.name}</strong>
                  <Badge size="sm" tone={ENV_TONE[status]} dot>
                    {status === 'not-deployed' ? 'empty' : status}
                  </Badge>
                </div>
                <span className={styles.envVersion}>{v ?? '—'}</span>
                <small>{promoted ? 'promoted just now' : e.deployedAgo ? `deployed ${e.deployedAgo} ago` : 'nothing deployed'}</small>
                <a className={styles.envUrl} href={e.url} target="_blank" rel="noreferrer" onClick={(ev) => ev.preventDefault()} title="Dummy URL">
                  {e.url.replace('https://', '')}
                </a>
                {next && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="arrowRight"
                    disabled={!canPromote}
                    onClick={() => {
                      const to = promote(project, e.name as EnvName)
                      if (to) notify(`${v} promoted to ${to}`, 'success')
                    }}
                  >
                    Promote to {next.name}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      </Card>
      <Card title="Release pipeline" icon="flow" meta="Deploy Config agent">
        <ol className={styles.pipeline}>
          {dep.pipeline.map((s) => (
            <li key={s.name} className={styles[`ps-${s.status}`]}>
              <span className={styles.psDot}>
                <Icon name={STAGE_ICON[s.status]} size={12} />
              </span>
              <span>{s.name}</span>
              <small>{s.durationS != null ? `${s.durationS}s` : s.status}</small>
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Releases" icon="package" meta="Release Notes agent">
        <ul className={styles.releases}>
          {dep.releases.map((r) => (
            <li key={r.version}>
              <div className={styles.relTop}>
                <strong>{r.version}</strong>
                <Badge size="sm" tone={r.status === 'released' ? 'success' : r.status === 'candidate' ? 'warning' : 'neutral'}>
                  {r.status}
                </Badge>
                <small>{r.date}</small>
              </div>
              <ul className={styles.bullets}>
                {r.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

// Operate -------------------------------------------------------------------------
function OperateView({ project, onOpenRoi }: ViewProps) {
  const o = project.operate
  if (!o.usage.length) {
    return (
      <Card title="Operate" icon="activity">
        <Empty icon="activity" title="Not live yet">
          Once the project reaches production, the Monitoring and Feedback Analyst agents report uptime, Core Web Vitals, usage, incidents and feedback here, and ROI tracks the value delivered.
        </Empty>
        <Button icon="trendingUp" onClick={() => onOpenRoi(project.name)}>
          View ROI so far
        </Button>
      </Card>
    )
  }
  const vit = [
    { label: 'LCP', value: `${o.vitals.lcp}s`, good: o.vitals.lcp <= 2.5 },
    { label: 'INP', value: `${o.vitals.inp}ms`, good: o.vitals.inp <= 200 },
    { label: 'CLS', value: o.vitals.cls.toFixed(2), good: o.vitals.cls <= 0.1 },
  ]
  const growth = o.usage.length > 1 ? (o.usage.at(-1)! - o.usage[0]!) / o.usage[0]! : 0

  return (
    <div className={styles.stack}>
      <div className={styles.stats}>
        <Stat label="Uptime (30d)" value={`${o.uptime}%`} tone={o.uptime >= 99.9 ? 'good' : 'warn'} hint="SLO 99.9%" />
        <Stat label="p95 latency" value={`${o.p95Ms}ms`} tone={o.p95Ms <= 800 ? 'good' : 'warn'} />
        <Stat label="Error rate" value={`${o.errorRate}%`} tone={o.errorRate < 0.5 ? 'good' : 'warn'} />
        <Stat label="NPS" value={o.nps} tone={o.nps >= 30 ? 'good' : 'warn'} />
      </div>
      <div className={styles.twoCol}>
        <Card title="Daily active users" icon="trendingUp" meta="Last 14 days">
          <div className={styles.usage}>
            <strong>{o.activeUsers.toLocaleString()}</strong>
            <Badge size="sm" tone="success" icon="arrowUp">
              {Math.round(growth * 100)}%
            </Badge>
          </div>
          <Sparkline data={o.usage} label={`Daily active users, ${o.usage[0]} to ${o.usage.at(-1)}`} />
        </Card>
        <Card title="Core Web Vitals" icon="gauge" meta="p75, real users">
          <ul className={styles.vitals}>
            {vit.map((v) => (
              <li key={v.label}>
                <span>{v.label}</span>
                <strong className={v.good ? styles.good : styles.warn}>{v.value}</strong>
                <Badge size="sm" tone={v.good ? 'success' : 'warning'}>
                  {v.good ? 'good' : 'needs work'}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <Card title="Incidents" icon="alert" meta="Monitoring agent">
        {o.incidents.length ? (
          <ul className={styles.defects}>
            {o.incidents.map((i) => (
              <li key={i.id} className={cx(i.status === 'resolved' && styles.resolved)}>
                <span className={styles.mono}>{i.id}</span>
                <Badge size="sm" tone={SEVERITY_TONE[i.severity]}>
                  {i.severity}
                </Badge>
                <span className={styles.defTitle}>{i.title}</span>
                <small>{i.opened}</small>
                <Badge size="sm" tone={i.status === 'resolved' ? 'success' : i.status === 'monitoring' ? 'info' : 'danger'}>
                  {i.status}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon="check" title="No incidents" />
        )}
      </Card>
      <Card title="User feedback" icon="message" meta="Feedback Analyst">
        <ul className={styles.feedback}>
          {o.feedback.map((f) => (
            <li key={f.quote} className={styles[`fb-${f.sentiment}`]}>
              <blockquote>“{f.quote}”</blockquote>
              <small>
                {f.source} · {f.sentiment}
              </small>
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title="Value delivered"
        icon="trendingUp"
        meta="ROI Engine"
        actions={
          <Button size="sm" variant="primary" iconRight="arrowRight" onClick={() => onOpenRoi(project.name)}>
            Open ROI
          </Button>
        }
      >
        <p className={styles.muted}>Hours saved, AI cost and payback for {project.name}, computed from the run ledger.</p>
      </Card>
    </div>
  )
}
