/** The request the browser sends to POST /sdlc (see src/services/sdlc/phaseAgent.ts). */
import type { PhaseChatMessage, PhaseId, Project } from '../src/types/sdlc.ts'

export interface ToolStep {
  agent: string
  name: string
  result: string
}

export interface PhaseResult {
  message: string
  tools: ToolStep[]
  patch: Record<string, unknown>
  ticks: number[]
  summary: string[]
  action?: { type: 'build'; screenId: string }
}

export interface SdlcRequest {
  project: Project
  phase: PhaseId
  prompt: string
  history: PhaseChatMessage[]
  /** The phase's label, question, agents and gate criteria. */
  meta?: { label: string; question: string; agents: string[]; gate: string[] }
  /** The rule-based agents' answer: the shape to return, and the fallback. */
  draft: PhaseResult
}

/** What the model returns before it is conformed to the draft. */
export interface ModelAnswer {
  message: string
  summary: string[]
  tools: ToolStep[]
  patch: Record<string, unknown>
}

export interface Provider {
  /** copilot | github-models | azure-openai */
  readonly name: string
  /** Who answered, for people: "GitHub Copilot", "Azure OpenAI"… */
  readonly label: string
  readonly model: string
  /** The model's raw answer; JSON in `schema` when one is given (strict structured output). */
  complete(system: string, prompt: string, schema: Record<string, unknown> | null, signal: AbortSignal): Promise<string>
  close?(): Promise<void>
}
