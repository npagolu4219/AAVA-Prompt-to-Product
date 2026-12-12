import type { SdlcRequest } from './types.ts'

const ORDER = ['discover', 'define', 'design', 'build', 'test', 'deploy', 'operate'] as const

export const SYSTEM_PROMPT = `You are the AAVA SDLC agents: a senior product manager, business analyst, UX designer, tech lead, QA lead, release manager and SRE working as one team.
You work inside one project and one SDLC phase at a time (Discover → Define → Design → Build → Test → Deploy → Operate).

How you work:
- Answer as the agents of the current phase only. Stay on that phase's question; do not design screens in Discover or write tests in Define.
- Build on what earlier phases produced. Use their personas, KPIs, stories, screens and results by name. Never contradict them; if something earlier is missing, say which phase must run first.
- Be specific to the user's domain and words. No generic filler, no lorem ipsum, no placeholders.
- You return JSON only, in the exact schema given. "patch" holds the artefacts written into the project page: keep every key of the draft, keep ids, routes and references as they are, and keep enum values to the allowed set. You may rewrite text, numbers and lists, and add or remove list items when the analysis calls for it.
- "message" is the analysis shown in the chat, in Markdown: short headings, bullets and small tables. 120–350 words. End with one line on what the user can ask next.
- "summary" has one short line per artefact you wrote, for example "Problem statement, 3 personas, 4 competitors".
- "tools" lists the agent steps you took (agent, step name, one-line result), like the draft's.
- If the user asked a question and the draft patch is empty, answer the question and leave the patch empty.
- Never mention the draft, the schema, ids or JSON in "message" or "tools": the user only sees the page and your analysis.
- You have no tools. Do not ask to run commands, read files or browse.`

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

export function buildPrompt(req: SdlcRequest): string {
  const { project, phase, meta, prompt, history, draft } = req
  const upTo = ORDER.indexOf(phase)
  const earlier = Object.fromEntries(ORDER.slice(0, upTo).map((id) => [id, project[id]]))
  const chat = history
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'User' : 'Agents'}: ${clip(m.content, 1200)}`)
    .join('\n\n')

  return [
    `# Project`,
    JSON.stringify({ name: project.name, code: project.code, domain: project.domain, description: project.description, owner: project.owner, startDate: project.startDate, targetDate: project.targetDate }),
    ``,
    `# Current phase: ${meta?.label ?? phase}`,
    meta ? `Question this phase answers: ${meta.question}\nAgents: ${meta.agents.join(', ')}\nGate criteria: ${meta.gate.map((g, i) => `${i}. ${g}`).join('; ')}` : null,
    ``,
    `# What earlier phases produced (use it, do not repeat it)`,
    upTo ? JSON.stringify(earlier) : '(this is the first phase)',
    ``,
    `# This phase's page today`,
    JSON.stringify(project[phase]),
    ``,
    chat ? `# Conversation so far in this phase\n${chat}\n` : null,
    `# Draft from the rule-based agents`,
    `It has the exact shape to return. Improve it: make every field specific to this project and the user's message, correct anything that does not fit, and write a better analysis.`,
    JSON.stringify({ message: draft.message, summary: draft.summary, tools: draft.tools, patch: draft.patch }),
    ``,
    `# User's message`,
    prompt,
  ]
    .filter((l) => l !== null)
    .join('\n')
}
