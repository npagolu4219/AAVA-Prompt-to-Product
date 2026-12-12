import { useEffect, useMemo, useRef, useState } from 'react'
import { useProjects } from '@/app/providers/ProjectsProvider'
import { useToast } from '@/app/providers/ToastProvider'
import { Badge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Markdown } from '@/components/ui/Markdown'
import type { PhaseMeta } from '@/config/sdlc'
import { createPhaseAgent, type PhaseAgentResult } from '@/services/sdlc/phaseAgent'
import type { DesignScreen, PhaseChatMessage, PhaseId, Project } from '@/types/sdlc'
import { cx, uid } from '@/utils/format'
import styles from './PhaseAssistant.module.scss'

interface Props {
  project: Project
  meta: PhaseMeta
  onBuild: (p: Project, screen: DesignScreen) => void
}

const PLACEHOLDER: Record<PhaseId, string> = {
  discover: 'Describe the problem: who struggles, with what, and what it costs them…',
  define: 'Steer the definition: MVP cut, timeline, must-haves…',
  design: 'Guide the design: mobile first, key journeys, constraints…',
  build: 'Ask for the build plan, or “build the sign in screen”…',
  test: '“Run the tests”, or “re-run” after fixes…',
  deploy: 'Where should it run? e.g. “deploy to Vercel”…',
  operate: '“How is it doing since launch?”…',
}

const suggestionsFor = (p: Project, phase: PhaseId, todo?: DesignScreen): string[] => {
  switch (phase) {
    case 'discover':
      return [p.description, `Add competitor ${p.custom ? 'Acme Suite' : 'Notion'}`]
    case 'define':
      return ['Define the MVP for a 3-month launch', 'Draft epics, stories and KPIs from Discover']
    case 'design':
      return ['Map the journey and screens from the stories', 'Design mobile first for the main persona']
    case 'build':
      return [todo ? `Build the ${todo.title.toLowerCase()} screen` : 'Show the build plan', 'Show the build plan']
    case 'test':
      return ['Run the tests on the built screens', 'Re-run after fixing the defects']
    case 'deploy':
      return ['Deploy to Vercel with a staging gate', 'Plan the release on AWS Amplify']
    default:
      return ['Report health and adoption since launch', 'What should the next iteration focus on?']
  }
}

/**
 * Conversation with one phase's agents. Answers are analyses in the language of that phase; what
 * they produce is written into the phase's page (with Undo) and ticks the gate criteria it meets.
 * Each phase reads earlier phases' artefacts, so context flows Discover → Operate.
 */
export function PhaseAssistant({ project, meta, onBuild }: Props) {
  const api = useProjects()
  const notify = useToast()
  const agent = useMemo(() => createPhaseAgent(), [])
  const messages = api.phaseChatOf(project, meta.id)
  const [draft, setDraft] = useState('')
  const [live, setLive] = useState<{ tools: NonNullable<PhaseChatMessage['tools']>; text: string } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const todo = api.screensOf(project).find((s) => s.status === 'planned' || s.status === 'designed')
  const hasArtifacts = useMemo(() => artifactsExist(project, meta.id), [project, meta.id])
  const lastApplied = [...messages].reverse().find((m) => m.applied && !m.applied.undone)?.id

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, live?.text.length, live?.tools.length])

  const send = async (text: string) => {
    const prompt = text.trim()
    if (!prompt || live) return
    setDraft('')
    const history = messages
    api.appendPhaseChat(project.id, meta.id, { id: uid('pm'), role: 'user', content: prompt, at: Date.now() })
    const controller = new AbortController()
    abort.current = controller
    setLive({ tools: [], text: '' })
    try {
      let result: PhaseAgentResult | null = null
      result = await agent.run({ project, phase: meta.id, prompt, history }, (e) => {
        if (e.type === 'tool') setLive((l) => l && { ...l, tools: [...l.tools, { agent: e.agent, name: e.name, result: e.result }] })
        else setLive((l) => l && { ...l, text: l.text + e.delta })
      }, controller.signal)
      const wrote = Object.keys(result.patch).length > 0
      api.appendPhaseChat(project.id, meta.id, {
        id: uid('pm'),
        role: 'agent',
        content: result.message,
        at: Date.now(),
        tools: result.tools,
        applied: wrote ? { summary: result.summary } : undefined,
        by: result.source && result.source !== 'mock' ? [SOURCE[result.source], result.model].filter(Boolean).join(' · ') : undefined,
        note: result.note,
      })
      if (wrote) {
        api.applyArtifacts(project.id, meta.id, result.patch, result.ticks)
        api.logActivity(project.id, { who: `AAVA ${meta.label} agents`, text: `drafted: ${result.summary.join(' · ')}`, phase: meta.id })
        notify(`${meta.label} updated: ${result.summary[0]}`, 'success')
      }
      if (result.action?.type === 'build') {
        const screen = api.screensOf(project).find((s) => s.id === result.action!.screenId)
        if (screen) onBuild(project, screen)
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') api.appendPhaseChat(project.id, meta.id, { id: uid('pm'), role: 'agent', content: `Something went wrong: ${(err as Error).message}`, at: Date.now(), error: true })
    } finally {
      abort.current = null
      setLive(null)
    }
  }

  // A prompt handed over from Home (or a new project's description) is sent once.
  const { pendingPrompt, setPendingPrompt } = api
  useEffect(() => {
    if (pendingPrompt && pendingPrompt.projectId === project.id && pendingPrompt.phase === meta.id && !live) {
      setPendingPrompt(null)
      void send(pendingPrompt.prompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, project.id, meta.id])

  const undo = (id: string) => {
    api.undoArtifacts(project.id, meta.id)
    api.patchPhaseChat(project.id, meta.id, id, { applied: { ...messages.find((m) => m.id === id)!.applied!, undone: true } })
    notify(`${meta.label} restored to its previous version`, 'info')
  }

  return (
    <section className={styles.panel} aria-label={`${meta.label} conversation`}>
      <header className={styles.head}>
        <span className={styles.badge}>
          <Icon name={meta.icon} size={15} />
        </span>
        <div className={styles.titles}>
          <strong>{meta.label} with AAVA</strong>
          <small>{meta.agents.join(' · ')}</small>
        </div>
        {messages.length > 0 && !live && <IconButton icon="refresh" label="Start this conversation over" onClick={() => api.clearPhaseChat(project.id, meta.id)} />}
      </header>

      <div ref={list} className={styles.thread}>
        {messages.length === 0 && !live && (
          <div className={styles.intro}>
            <p>
              {hasArtifacts
                ? `This phase already has artefacts (below). Ask about them, or give the ${meta.label} agents new direction and they will revise the page.`
                : `The ${meta.label} agents analyse your brief${meta.id === 'discover' ? '' : ' together with what earlier phases produced'} and fill in this page.`}
            </p>
          </div>
        )}
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className={styles.user}>
              {m.content}
            </div>
          ) : (
            <div key={m.id} className={cx(styles.agent, m.error && styles.error)}>
              <span className={styles.avatar}>
                <Icon name="sparkles" size={13} />
              </span>
              <div className={styles.agentBody}>
                {m.tools && m.tools.length > 0 && <Tools tools={m.tools} />}
                <Markdown variant="chat">{m.content}</Markdown>
                {(m.by || m.note) && (
                  <small className={styles.by} title={m.note}>
                    {m.by ?? 'Built-in agents'}
                    {m.note && ` · ${m.note}`}
                  </small>
                )}
                {m.applied && (
                  <div className={cx(styles.applied, m.applied.undone && styles.undone)}>
                    <Icon name={m.applied.undone ? 'undo' : 'check'} size={14} />
                    <div>
                      <strong>{m.applied.undone ? `Undone, ${meta.label} restored` : `Filled in ${meta.label}`}</strong>
                      <span>{m.applied.summary.join(' · ')}</span>
                    </div>
                    {!m.applied.undone && m.id === lastApplied && api.canUndo(project, meta.id) && (
                      <Button size="sm" variant="ghost" icon="undo" onClick={() => undo(m.id)}>
                        Undo
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ),
        )}
        {live && (
          <div className={styles.agent}>
            <span className={cx(styles.avatar, styles.thinking)}>
              <Icon name="sparkles" size={13} />
            </span>
            <div className={styles.agentBody}>
              <Tools tools={live.tools} running={!live.text} next={meta.agents[live.tools.length % meta.agents.length]} />
              {live.text && <Markdown variant="chat">{live.text}</Markdown>}
            </div>
          </div>
        )}
      </div>

      {messages.length === 0 && !live && (
        <div className={styles.suggest}>
          {suggestionsFor(project, meta.id, todo)
            .filter((s, i, a) => s && a.indexOf(s) === i)
            .map((s) => (
              <button key={s} type="button" onClick={() => void send(s)} title={s}>
                <Icon name="sparkles" size={12} />
                <span>{s}</span>
              </button>
            ))}
        </div>
      )}

      <form
        className={styles.composer}
        onSubmit={(e) => {
          e.preventDefault()
          void send(draft)
        }}
      >
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send(draft)
            }
          }}
          placeholder={PLACEHOLDER[meta.id]}
          aria-label={`Message the ${meta.label} agents`}
          disabled={Boolean(live)}
        />
        {live ? (
          <Button variant="danger" size="sm" icon="stop" onClick={() => abort.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="primary" size="sm" icon="send" disabled={!draft.trim()}>
            Send
          </Button>
        )}
      </form>
    </section>
  )
}

const SOURCE = { copilot: 'GitHub Copilot', 'github-models': 'GitHub Models', 'azure-openai': 'Azure OpenAI' } as const

function Tools({ tools, running, next }: { tools: NonNullable<PhaseChatMessage['tools']>; running?: boolean; next?: string }) {
  return (
    <ul className={styles.tools}>
      {tools.map((t, i) => (
        <li key={i}>
          <Icon name="check" size={12} />
          <Badge size="sm" tone="neutral">
            {t.agent}
          </Badge>
          <code>{t.name}</code>
          <span>{t.result}</span>
        </li>
      ))}
      {running && (
        <li className={styles.running}>
          <span className={styles.spinner} aria-hidden />
          <Badge size="sm" tone="primary">
            {next ?? 'AAVA'}
          </Badge>
          <span>working…</span>
        </li>
      )}
    </ul>
  )
}

function artifactsExist(p: Project, phase: PhaseId) {
  switch (phase) {
    case 'discover':
      return p.discover.competitors.length > 0 || p.discover.personas.length > 0
    case 'define':
      return p.define.epics.length > 0
    case 'design':
      return p.design.screens.length > 0
    case 'build':
      return p.build.commits.length > 0
    case 'test':
      return p.test.suites.some((s) => s.passed + s.failed > 0)
    case 'deploy':
      return p.deploy.environments.some((e) => e.version)
    default:
      return p.operate.usage.length > 0
  }
}
