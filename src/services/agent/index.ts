import { AGENT_URL, STUDIO_DESIGNER_URL } from '@/config/app'
import { HttpDesigner } from './designer'
import { HttpAgentClient } from './HttpAgentClient'
import { MockAgentClient } from './mock/MockAgentClient'
import type { AgentClient } from './types'

/**
 * VITE_AGENT_URL → the whole pipeline on an AG-UI server (server/ POST /agui runs it on Copilot).
 * VITE_STUDIO_DESIGNER_URL → the pipeline in the browser, screens designed by Copilot.
 * Neither → the built-in pipeline with its patterns.
 */
export function createAgentClient(): AgentClient {
  if (AGENT_URL) return new HttpAgentClient(AGENT_URL)
  return new MockAgentClient(STUDIO_DESIGNER_URL ? new HttpDesigner(STUDIO_DESIGNER_URL) : null)
}

export { isAbortError } from './types'
export type { AgentClient } from './types'
