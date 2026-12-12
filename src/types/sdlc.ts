// Project-specific SDLC: a project moves through 7 phases, each closed by a human-approved gate.
// The Build phase runs the existing Prompt-to-Product pipeline (Sense → Deliver) per screen.

export type PhaseId = 'discover' | 'define' | 'design' | 'build' | 'test' | 'deploy' | 'operate'
export type PhaseStatus = 'done' | 'active' | 'upcoming'
export type Health = 'on-track' | 'at-risk' | 'off-track'
export type Severity = 'low' | 'medium' | 'high' | 'critical'
export type Priority = 'must' | 'should' | 'could'
export type StackId = 'angular' | 'react' | 'vue' | 'html'

export interface TeamMember {
  name: string
  role: string
}

// Discover ------------------------------------------------------------------------
export interface Competitor {
  name: string
  positioning: string
  strengths: string[]
  gaps: string[]
  /** How strong a threat they are, 1–5. */
  threat: number
}

export interface Persona {
  name: string
  role: string
  goals: string[]
  pains: string[]
  quote: string
}

export interface Discover {
  problem: string
  marketSize: string
  growth: string
  trends: string[]
  competitors: Competitor[]
  personas: Persona[]
}

// Define --------------------------------------------------------------------------
export interface Kpi {
  name: string
  baseline: string
  target: string
}

export interface Goal {
  objective: string
  kpis: Kpi[]
}

export type StoryStatus = 'todo' | 'in-progress' | 'done'

export interface Story {
  id: string
  title: string
  points: number
  status: StoryStatus
  acceptance: string[]
  /** Design screen this story is delivered in. */
  screenId?: string
  /** Screen the Define agents propose for it (pattern, title, route, brief) — used by Design. */
  design?: { pattern: string; screen: string; route: string; brief: string }
}

export interface Epic {
  id: string
  title: string
  priority: Priority
  stories: Story[]
}

export interface Risk {
  title: string
  severity: Severity
  mitigation: string
}

export interface Define {
  vision: string
  goals: Goal[]
  scopeIn: string[]
  scopeOut: string[]
  epics: Epic[]
  risks: Risk[]
}

// Design --------------------------------------------------------------------------
export interface JourneyStage {
  stage: string
  action: string
  /** 1 (frustrated) – 5 (delighted). */
  emotion: number
  pain?: string
}

export type DesignScreenStatus = 'planned' | 'designed' | 'built' | 'signed-off'

export interface DesignScreen {
  id: string
  title: string
  route: string
  /** Built-in scenario used for the wireframe preview and the Build prompt. */
  scenarioId: string
  status: DesignScreenStatus
  /** Prompt sent to the Prompt-to-Product pipeline when this screen is built. */
  prompt: string
}

export interface Feasibility {
  effortWeeks: number
  confidence: 'high' | 'medium' | 'low'
  notes: string[]
}

export interface Design {
  journey: JourneyStage[]
  screens: DesignScreen[]
  feasibility: Feasibility
  decisions: string[]
}

// Build ---------------------------------------------------------------------------
export interface Commit {
  sha: string
  message: string
  author: string
  ago: string
}

export interface Build {
  stack: StackId
  repo: string
  branch: string
  loc: number
  aiShare: number
  commits: Commit[]
}

// Test ----------------------------------------------------------------------------
export type SuiteKind = 'unit' | 'e2e' | 'a11y' | 'visual' | 'lint' | 'performance'

export interface TestSuite {
  name: string
  kind: SuiteKind
  passed: number
  failed: number
  skipped: number
  durationS: number
}

export interface Defect {
  id: string
  title: string
  severity: Severity
  status: 'open' | 'fixing' | 'resolved'
  screen: string
}

export interface Test {
  coverage: number
  suites: TestSuite[]
  defects: Defect[]
  /** Quality score per design screen id (0–1). */
  quality: Record<string, number>
}

// Deploy --------------------------------------------------------------------------
export type EnvName = 'Dev' | 'QA' | 'Staging' | 'Production'

export interface Environment {
  name: EnvName
  version: string | null
  status: 'healthy' | 'degraded' | 'down' | 'not-deployed'
  url: string
  deployedAgo: string | null
}

export interface PipelineStage {
  name: string
  status: 'passed' | 'running' | 'failed' | 'pending'
  durationS: number | null
}

export interface Release {
  version: string
  date: string
  status: 'released' | 'candidate' | 'planned'
  notes: string[]
}

export interface Deploy {
  provider: string
  environments: Environment[]
  pipeline: PipelineStage[]
  releases: Release[]
}

// Operate -------------------------------------------------------------------------
export interface Incident {
  id: string
  title: string
  severity: Severity
  status: 'open' | 'monitoring' | 'resolved'
  opened: string
}

export interface Feedback {
  quote: string
  source: string
  sentiment: 'positive' | 'neutral' | 'negative'
}

export interface Operate {
  uptime: number
  p95Ms: number
  errorRate: number
  activeUsers: number
  nps: number
  vitals: { lcp: number; inp: number; cls: number }
  /** Daily active users, last 14 days. */
  usage: number[]
  incidents: Incident[]
  feedback: Feedback[]
}

// Project -------------------------------------------------------------------------
export interface Activity {
  ago: string
  who: string
  text: string
  phase: PhaseId
}

export interface Project {
  id: string
  name: string
  code: string
  description: string
  domain: string
  owner: string
  team: TeamMember[]
  health: Health
  /** Index into PHASES of the phase the project is in (from the seed; overridden by gate approvals). */
  phaseIndex: number
  startDate: string
  targetDate: string
  /** Seeded gate approvals for phases already closed. */
  approvals: Partial<Record<PhaseId, { by: string; on: string }>>
  discover: Discover
  define: Define
  design: Design
  build: Build
  test: Test
  deploy: Deploy
  operate: Operate
  activity: Activity[]
  /** Created by the user in this browser (not seed data). */
  custom?: boolean
}

/** What the user changed on top of a project's seed data (persisted). */
export interface ProjectProgress {
  phaseIndex?: number
  /** Gate checklist ticks, keyed `${phase}:${index}`. */
  checks?: Record<string, boolean>
  approvals?: Partial<Record<PhaseId, { by: string; on: string; note?: string }>>
  /** Version promoted per environment. */
  promoted?: Partial<Record<EnvName, string>>
  /** Screens added in the Design phase on top of the seed. */
  extraScreens?: DesignScreen[]
  /** Screen status changes (e.g. built in the Studio, signed off). */
  screenStatus?: Record<string, DesignScreenStatus>
  /** Activity logged by this browser (Studio runs, approvals…), newest first. */
  activity?: (Activity & { at: number })[]
  /** Phase artefacts written by the phase agents (replace the seed's, per key). */
  overrides?: Partial<PhaseArtifacts>
  /** What each phase's last apply replaced, for Undo. */
  undo?: Partial<Record<PhaseId, { keys: (keyof PhaseArtifacts)[]; prev: Partial<PhaseArtifacts>; checks: Record<string, boolean | null> }>>
  /** Conversation with each phase's agents. */
  phaseChats?: Partial<Record<PhaseId, PhaseChatMessage[]>>
}

/** Everything a phase produces. */
export interface PhaseArtifacts {
  discover: Discover
  define: Define
  design: Design
  build: Build
  test: Test
  deploy: Deploy
  operate: Operate
}

export interface PhaseChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  at: number
  /** Agent tool calls shown above the answer. */
  tools?: { agent: string; name: string; result: string }[]
  /** What the answer wrote into the project. */
  applied?: { summary: string[]; undone?: boolean }
  /** Who answered, e.g. "Copilot · gpt-5" (absent for the built-in agents). */
  by?: string
  /** Why the built-in agents answered instead of the model. */
  note?: string
  error?: boolean
}
