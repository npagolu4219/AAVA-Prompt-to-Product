import type { IconName } from '@/components/ui/Icon'
import type { PhaseId } from '@/types/sdlc'

export interface PhaseMeta {
  id: PhaseId
  label: string
  icon: IconName
  /** The question this phase answers. */
  question: string
  /** AAVA agents / modules that do the work in this phase. */
  agents: string[]
  /** Exit criteria checked at the phase gate (human approval moves the project on). */
  gate: string[]
}

/** The 7 SDLC phases every project moves through, in order. */
export const PHASES: PhaseMeta[] = [
  {
    id: 'discover',
    label: 'Discover',
    icon: 'search',
    question: 'Is this a problem worth solving, and for whom?',
    agents: ['Market Research', 'Competitive Analysis', 'Persona Manager'],
    gate: ['Problem statement agreed with sponsor', 'Market sized and trends captured', 'Top competitors analysed', 'Primary personas validated with 5+ interviews'],
  },
  {
    id: 'define',
    label: 'Define',
    icon: 'fileText',
    question: 'What exactly are we building, and how will we measure it?',
    agents: ['Scope Definition', 'Goal & Metric Planner', 'PRD Generator', 'Epic & Story Generator'],
    gate: ['Vision and scope (in / out) signed off', 'OKRs with baseline and target KPIs', 'Epics and stories with acceptance criteria', 'Risks logged with owners and mitigations'],
  },
  {
    id: 'design',
    label: 'Design',
    icon: 'palette',
    question: 'How will it work and look — and can we build it?',
    agents: ['Journey Mapper', 'Feasibility Analyser', 'Layout Planner'],
    gate: ['Journey map reviewed with personas', 'Every story mapped to a screen', 'Wireframes use AAVA Play components only', 'Feasibility and effort estimate approved'],
  },
  {
    id: 'build',
    label: 'Build',
    icon: 'code',
    question: 'Generate verified, on-brand screens and code.',
    agents: ['Intent & Context', 'Component Matcher', 'A2UI Composer', 'Angular Codegen'],
    gate: ['All planned screens generated', 'Every screen signed off at HITL ②', 'Flow links between screens complete', 'Code exported to the repository'],
  },
  {
    id: 'test',
    label: 'Test',
    icon: 'shieldCheck',
    question: 'Does it work, for everyone, every time?',
    agents: ['Critic', 'Accessibility Audit', 'Design Lint', 'Playwright Verifier'],
    gate: ['Quality score ≥ 0.85 on every screen', 'Zero critical accessibility violations', 'E2E suite green on the release candidate', 'No open high or critical defects'],
  },
  {
    id: 'deploy',
    label: 'Deploy',
    icon: 'rocket',
    question: 'Ship it safely through every environment.',
    agents: ['Publish', 'Deploy Config', 'Release Notes'],
    gate: ['Pipeline green from build to staging', 'UAT sign-off in staging', 'Rollback plan rehearsed', 'Production deploy approved by release owner'],
  },
  {
    id: 'operate',
    label: 'Operate',
    icon: 'activity',
    question: 'Is it healthy, used and delivering value?',
    agents: ['Monitoring', 'Feedback Analyst', 'ROI Engine'],
    gate: ['SLOs met for 30 days', 'Incidents reviewed (post-mortems done)', 'Adoption and KPIs reported to sponsor', 'Next iteration backlog prioritised'],
  },
]

export const PHASE_IDS = PHASES.map((p) => p.id)
export const phaseMeta = (id: PhaseId) => PHASES.find((p) => p.id === id)!
export const phaseIndex = (id: PhaseId) => PHASE_IDS.indexOf(id)
