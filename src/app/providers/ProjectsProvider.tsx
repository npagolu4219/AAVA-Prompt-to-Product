import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { PHASES } from '@/config/sdlc'
import { blankProject, SEED_PROJECTS } from '@/data/projects'
import { findScenario } from '@/data/scenarios'
import { useLocalStorage } from '@/hooks'
import type { ProjectRunContext } from '@/types/run'
import type { Activity, DesignScreen, DesignScreenStatus, EnvName, PhaseArtifacts, PhaseChatMessage, PhaseId, PhaseStatus, Project, ProjectProgress } from '@/types/sdlc'

const KEY = 'aava-p2p.projects.v1'
const ENV_ORDER: EnvName[] = ['Dev', 'QA', 'Staging', 'Production']

interface Stored {
  activeId: string | null
  /** Chat thread → project it belongs to. */
  links: Record<string, string>
  progress: Record<string, ProjectProgress>
  custom: Project[]
}

const INITIAL: Stored = { activeId: null, links: {}, progress: {}, custom: [] }

export interface GateItem {
  label: string
  done: boolean
}

interface ProjectsApi {
  projects: Project[]
  get: (id: string) => Project | undefined
  /** Project new Studio runs are attached to (null = a standalone chat). */
  active: Project | null
  setActive: (id: string | null) => void
  linkThread: (threadId: string, projectId: string) => void
  projectOfThread: (threadId: string) => Project | null
  threadsOf: (projectId: string) => string[]
  phaseIndexOf: (p: Project) => number
  statusOf: (p: Project, phase: PhaseId) => PhaseStatus
  gateOf: (p: Project, phase: PhaseId) => GateItem[]
  approvalOf: (p: Project, phase: PhaseId) => { by: string; on: string; note?: string } | undefined
  /** Overall progress through the SDLC, 0–1. */
  progressOf: (p: Project) => number
  toggleCheck: (p: Project, phase: PhaseId, index: number) => void
  /** Approve the current phase gate and move the project to the next phase. */
  approveGate: (p: Project, note?: string) => void
  /** Reopen the previous phase (moves the project back one phase). */
  reopen: (p: Project) => void
  /** Version currently in an environment (after promotions). */
  versionIn: (p: Project, env: EnvName) => string | null
  /** Promote the version from one environment to the next one. */
  promote: (p: Project, from: EnvName) => EnvName | null
  /** Design screens: seed + added ones, with status changes applied. */
  screensOf: (p: Project) => DesignScreen[]
  addScreen: (p: Project, screen: Omit<DesignScreen, 'id' | 'status'>) => void
  setScreenStatus: (p: Project, screenId: string, status: DesignScreenStatus) => void
  /** Seed activity plus what happened in this browser, newest first. */
  activityOf: (p: Project) => Activity[]
  logActivity: (projectId: string, entry: Omit<Activity, 'ago'>) => void
  /** Design screen a prompt is about (explicit id, else matched by screen pattern). */
  screenFor: (p: Project, prompt: string, screenId?: string) => DesignScreen | null
  /** Project knowledge sent to the agents with every run of a project chat. */
  runContext: (projectId: string, prompt: string, screenId?: string) => ProjectRunContext | null
  /** Conversation with a phase's agents. */
  phaseChatOf: (p: Project, phase: PhaseId) => PhaseChatMessage[]
  appendPhaseChat: (projectId: string, phase: PhaseId, msg: PhaseChatMessage) => void
  patchPhaseChat: (projectId: string, phase: PhaseId, id: string, patch: Partial<PhaseChatMessage>) => void
  clearPhaseChat: (projectId: string, phase: PhaseId) => void
  /** Write a phase's artefacts into the project and tick the gate criteria they satisfy. */
  applyArtifacts: (projectId: string, phase: PhaseId, patch: Partial<PhaseArtifacts>, ticks: number[]) => void
  undoArtifacts: (projectId: string, phase: PhaseId) => void
  canUndo: (p: Project, phase: PhaseId) => boolean
  /** Prompt handed over from another page (e.g. Home) for a phase conversation to send. */
  pendingPrompt: { projectId: string; phase: PhaseId; prompt: string } | null
  setPendingPrompt: (v: { projectId: string; phase: PhaseId; prompt: string } | null) => void
  create: (input: Parameters<typeof blankProject>[0]) => string
  remove: (id: string) => void
}

const Ctx = createContext<ProjectsApi | null>(null)

const agoOf = (at: number) => {
  const m = Math.round((Date.now() - at) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`
}

const today = () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/**
 * Projects and their SDLC progress. Seed projects are dummy data (data/projects.ts); what the user
 * changes — gate ticks, approvals, promotions, new projects, chat links — is stored on top of them.
 */
export function ProjectsProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useLocalStorage<Stored>(KEY, INITIAL)

  const [pendingPrompt, setPendingPrompt] = useState<ProjectsApi['pendingPrompt']>(null)
  // Artefacts written by the phase agents replace the seed's, per phase.
  const projects = useMemo(
    () =>
      [...stored.custom, ...SEED_PROJECTS].map((seed) => {
        const pr = stored.progress[seed.id]
        if (!pr) return seed
        const p = pr.overrides ? { ...seed, ...pr.overrides } : seed
        if (!pr.extraScreens?.length && !pr.screenStatus) return p
        // Screens added in Design and statuses set by Studio runs are part of the project itself.
        const screens = [...p.design.screens, ...(pr.extraScreens ?? [])].map((sc) => ({ ...sc, status: pr.screenStatus?.[sc.id] ?? sc.status }))
        return { ...p, design: { ...p.design, screens } }
      }),
    [stored.custom, stored.progress],
  )
  const get = useCallback((id: string) => projects.find((p) => p.id === id), [projects])

  const patchProgress = useCallback(
    (id: string, fn: (p: ProjectProgress) => ProjectProgress) => setStored((s) => ({ ...s, progress: { ...s.progress, [id]: fn(s.progress[id] ?? {}) } })),
    [setStored],
  )

  const api = useMemo<ProjectsApi>(() => {
    const phaseIndexOf = (p: Project) => stored.progress[p.id]?.phaseIndex ?? p.phaseIndex
    const statusOf = (p: Project, phase: PhaseId): PhaseStatus => {
      const i = PHASES.findIndex((x) => x.id === phase)
      const cur = phaseIndexOf(p)
      return i < cur ? 'done' : i === cur ? 'active' : 'upcoming'
    }
    const gateOf = (p: Project, phase: PhaseId): GateItem[] => {
      const meta = PHASES.find((x) => x.id === phase)!
      const status = statusOf(p, phase)
      const checks = stored.progress[p.id]?.checks ?? {}
      return meta.gate.map((label, i) => {
        const key = `${phase}:${i}`
        // Seed: closed phases are fully ticked; the current phase starts half-way (dummy progress).
        const seeded = status === 'done' || (status === 'active' && !p.custom && i < Math.floor(meta.gate.length / 2))
        return { label, done: key in checks ? checks[key] : seeded }
      })
    }
    const approvalOf = (p: Project, phase: PhaseId) => {
      if (statusOf(p, phase) !== 'done') return undefined
      return stored.progress[p.id]?.approvals?.[phase] ?? p.approvals[phase] ?? { by: p.owner, on: '—' }
    }
    const progressOf = (p: Project) => {
      const cur = phaseIndexOf(p)
      if (cur >= PHASES.length) return 1
      const gate = gateOf(p, PHASES[cur].id)
      return (cur + gate.filter((g) => g.done).length / gate.length) / PHASES.length
    }
    // Projects from this provider are already merged (seed + overrides + added screens + statuses).
    const screensOf = (p: Project) => p.design.screens
    const screenFor = (p: Project, prompt: string, screenId?: string) => {
      const screens = screensOf(p)
      if (screenId) return screens.find((s) => s.id === screenId) ?? null
      const scenario = findScenario(prompt)?.id
      if (!scenario) return null
      // Prefer the screen still to be built when a pattern appears twice.
      return screens.find((s) => s.scenarioId === scenario && s.status !== 'signed-off') ?? screens.find((s) => s.scenarioId === scenario) ?? null
    }
    const versionIn = (p: Project, envName: EnvName) => stored.progress[p.id]?.promoted?.[envName] ?? p.deploy.environments.find((e) => e.name === envName)?.version ?? null

    return {
      projects,
      get,
      active: (stored.activeId && projects.find((p) => p.id === stored.activeId)) || null,
      setActive: (id) => setStored((s) => (s.activeId === id ? s : { ...s, activeId: id })),
      linkThread: (threadId, projectId) => setStored((s) => (s.links[threadId] === projectId ? s : { ...s, links: { ...s.links, [threadId]: projectId } })),
      projectOfThread: (threadId) => {
        const id = stored.links[threadId]
        return (id && projects.find((p) => p.id === id)) || null
      },
      threadsOf: (projectId) => Object.entries(stored.links).filter(([, pid]) => pid === projectId).map(([tid]) => tid),
      phaseIndexOf,
      statusOf,
      gateOf,
      approvalOf,
      progressOf,
      toggleCheck: (p, phase, index) => {
        const current = gateOf(p, phase)[index]?.done ?? false
        patchProgress(p.id, (pr) => ({ ...pr, checks: { ...pr.checks, [`${phase}:${index}`]: !current } }))
      },
      approveGate: (p, note) => {
        const cur = phaseIndexOf(p)
        if (cur >= PHASES.length) return
        const phase = PHASES[cur].id
        patchProgress(p.id, (pr) => ({ ...pr, phaseIndex: cur + 1, approvals: { ...pr.approvals, [phase]: { by: 'You', on: today(), note } } }))
      },
      reopen: (p) => {
        const cur = phaseIndexOf(p)
        if (cur <= 0) return
        patchProgress(p.id, (pr) => ({ ...pr, phaseIndex: cur - 1 }))
      },
      versionIn,
      promote: (p, from) => {
        const i = ENV_ORDER.indexOf(from)
        const to = ENV_ORDER[i + 1]
        const version = versionIn(p, from)
        if (!to || !version) return null
        patchProgress(p.id, (pr) => ({ ...pr, promoted: { ...pr.promoted, [to]: version } }))
        return to
      },
      screensOf,
      addScreen: (p, sc) =>
        patchProgress(p.id, (pr) => ({ ...pr, extraScreens: [...(pr.extraScreens ?? []), { ...sc, id: `${p.code.toLowerCase()}-${Date.now().toString(36)}`, status: 'designed' }] })),
      setScreenStatus: (p, screenId, status) => patchProgress(p.id, (pr) => ({ ...pr, screenStatus: { ...pr.screenStatus, [screenId]: status } })),
      activityOf: (p) => [...(stored.progress[p.id]?.activity ?? []).map(({ at, ...a }) => ({ ...a, ago: agoOf(at) })), ...p.activity],
      logActivity: (projectId, entry) =>
        patchProgress(projectId, (pr) => ({ ...pr, activity: [{ ...entry, ago: '', at: Date.now() }, ...(pr.activity ?? [])].slice(0, 40) })),
      screenFor,
      runContext: (projectId, prompt, screenId) => {
        const p = projects.find((x) => x.id === projectId)
        if (!p) return null
        const sc = screenFor(p, prompt, screenId)
        const stories = p.define.epics.flatMap((e) => e.stories).filter((st) => sc && st.screenId === sc.id)
        return {
          id: p.id,
          name: p.name,
          domain: p.domain,
          phase: PHASES[Math.min(phaseIndexOf(p), PHASES.length - 1)].label,
          stack: p.build.stack,
          personas: p.discover.personas.map((x) => `${x.name} (${x.role})`),
          kpis: p.define.goals.flatMap((g) => g.kpis.map((k) => `${k.name}: ${k.baseline} → ${k.target}`)),
          screen: sc ? { id: sc.id, title: sc.title, route: sc.route } : null,
          stories: stories.map((st) => ({ id: st.id, title: st.title, acceptance: st.acceptance })),
        }
      },
      phaseChatOf: (p, phase) => stored.progress[p.id]?.phaseChats?.[phase] ?? [],
      appendPhaseChat: (projectId, phase, msg) =>
        patchProgress(projectId, (pr) => ({ ...pr, phaseChats: { ...pr.phaseChats, [phase]: [...(pr.phaseChats?.[phase] ?? []), msg] } })),
      patchPhaseChat: (projectId, phase, id, patch) =>
        patchProgress(projectId, (pr) => ({ ...pr, phaseChats: { ...pr.phaseChats, [phase]: (pr.phaseChats?.[phase] ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)) } })),
      clearPhaseChat: (projectId, phase) => patchProgress(projectId, (pr) => ({ ...pr, phaseChats: { ...pr.phaseChats, [phase]: [] } })),
      applyArtifacts: (projectId, phase, patch, ticks) =>
        patchProgress(projectId, (pr) => {
          const keys = Object.keys(patch) as (keyof PhaseArtifacts)[]
          const prev: Partial<PhaseArtifacts> = {}
          for (const k of keys) if (pr.overrides?.[k]) Object.assign(prev, { [k]: pr.overrides[k] })
          const tickKeys = ticks.map((i) => `${phase}:${i}`)
          const prevChecks = Object.fromEntries(tickKeys.map((k) => [k, pr.checks && k in pr.checks ? pr.checks[k]! : null]))
          return {
            ...pr,
            overrides: { ...pr.overrides, ...patch },
            checks: { ...pr.checks, ...Object.fromEntries(tickKeys.map((k) => [k, true])) },
            undo: { ...pr.undo, [phase]: { keys, prev, checks: prevChecks } },
          }
        }),
      undoArtifacts: (projectId, phase) =>
        patchProgress(projectId, (pr) => {
          const u = pr.undo?.[phase]
          if (!u) return pr
          const overrides = { ...pr.overrides }
          for (const k of u.keys) {
            if (u.prev[k]) Object.assign(overrides, { [k]: u.prev[k] })
            else delete overrides[k]
          }
          const checks = { ...pr.checks }
          for (const [k, v] of Object.entries(u.checks)) {
            if (v === null) delete checks[k]
            else checks[k] = v
          }
          const { [phase]: _done, ...undo } = pr.undo ?? {}
          return { ...pr, overrides, checks, undo }
        }),
      canUndo: (p, phase) => Boolean(stored.progress[p.id]?.undo?.[phase]),
      pendingPrompt,
      setPendingPrompt,
      create: (input) => {
        const project = blankProject(input)
        setStored((s) => ({ ...s, custom: [project, ...s.custom] }))
        return project.id
      },
      remove: (id) =>
        setStored((s) => {
          const { [id]: _drop, ...progress } = s.progress
          return {
            ...s,
            custom: s.custom.filter((p) => p.id !== id),
            progress,
            activeId: s.activeId === id ? null : s.activeId,
            links: Object.fromEntries(Object.entries(s.links).filter(([, pid]) => pid !== id)),
          }
        }),
    }
  }, [projects, get, stored, setStored, patchProgress, pendingPrompt])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useProjects() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useProjects must be used inside <ProjectsProvider>')
  return ctx
}
