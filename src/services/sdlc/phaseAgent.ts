/**
 * SDLC phase agents: one conversation per phase. Each phase reads what earlier phases produced
 * (Discover → Define → Design → Build → Test → Deploy → Operate), answers with an analysis and
 * writes its artefacts into the project. The mock reasons from domain packs (knowledge.ts) adapted
 * to the user's words. Set VITE_SDLC_AGENT_URL to run them on Copilot (server/, `npm run server`): the
 * browser sends the rule-based draft as the shape to fill, and falls back to it if the server is down.
 */
import { SDLC_AGENT_URL } from '@/config/app'
import { PHASES } from '@/config/sdlc'
import { getTemplates } from '@/features/landing/templates'
import type { Defect, DesignScreen, Discover, Epic, PhaseArtifacts, PhaseChatMessage, PhaseId, Project, Story, TestSuite } from '@/types/sdlc'
import { notAgentServer } from '@/services/agent/types'
import { pickPack, type Ctx, type DomainPack } from './knowledge'

export interface PhaseAgentInput {
  project: Project
  phase: PhaseId
  prompt: string
  /** Earlier messages of this phase's conversation. */
  history: PhaseChatMessage[]
}

export interface PhaseAgentResult {
  message: string
  tools: { agent: string; name: string; result: string }[]
  /** Artefacts to write into the project (replace per key). */
  patch: Partial<PhaseArtifacts>
  /** Gate criteria (indexes) the new artefacts satisfy. */
  ticks: number[]
  /** One line per artefact written, shown under the answer. */
  summary: string[]
  /** Hand-off the UI performs, e.g. build a screen in the Studio. */
  action?: { type: 'build'; screenId: string }
  /** Who answered: the rule-based agents, or the model behind the server. */
  source?: 'mock' | 'copilot' | 'github-models' | 'azure-openai'
  model?: string
  /** Why the server answered with the rule-based draft instead. */
  note?: string
}

export type PhaseAgentEvent = { type: 'tool'; agent: string; name: string; result: string } | { type: 'text'; delta: string }

export interface PhaseAgentClient {
  readonly kind: 'mock' | 'http'
  run(input: PhaseAgentInput, onEvent: (e: PhaseAgentEvent) => void, signal: AbortSignal): Promise<PhaseAgentResult>
}

// Text helpers ------------------------------------------------------------------------
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const STOP = new Set(['this', 'these', 'things', 'it', 'its', 'us', 'them', 'they', 'is', 'was', 'has', 'needs', 'does', 'process', 'access', 'business'])
const plural = (w: string) => /[a-z]{3,}s$/.test(w) && !/(ss|us|is)$/.test(w)
const clean = (phrase: string | undefined) => {
  if (!phrase) return null
  const words = phrase.toLowerCase().replace(/^(the|our|their|all|many|most|small|a|an)\s+/, '').trim().split(/\s+/)
  const last = words.at(-1) ?? ''
  if (!plural(last) || words.some((w) => STOP.has(w))) return null
  return words.join(' ')
}

const PAIN = /\b(can't|cannot|can not|struggle|manual(ly)?|slow|spend|waste|lose|losing|miss|missed|hard to|difficult|no way|don't know|chase|chasing|delay|late|errors?|paper|spreadsheets?|phone)\b/i

function readCtx(text: string, pack: DomainPack, product: string): Ctx & { userPain: string | null } {
  const t = text.replace(/\s+/g, ' ')
  const audience =
    clean(t.match(/\b(?:for|helps?|lets?|allows?|enables?|where|so that)\s+((?:[a-zA-Z-]+\s){0,2}[a-zA-Z-]+)\b/)?.[1]) ??
    clean(t.match(/\b((?:[a-zA-Z-]+\s){0,2}[a-zA-Z-]+)\s+(?:struggle|can't|cannot|spend|waste|have to|need to|lose|wait|don't|are unable)/)?.[1]) ??
    pack.audience
  const object = clean(t.match(/\b(?:manage|track|book|submit|approve|schedule|process|handle|create|find|order|pay|raise|log|review)\s+((?:[a-zA-Z-]+\s)?[a-zA-Z-]+)\b/)?.[1]) ?? pack.object
  const userPain = t.split(/(?<=[.!?])\s+/).find((s) => PAIN.test(s) && s.length > 20) ?? null
  return { audience, object, product, userPain: userPain ? userPain.replace(/[.!?]+$/, '') : null }
}

const briefOf = (input: PhaseAgentInput) => [...input.history.filter((m) => m.role === 'user').map((m) => m.content), input.prompt].join('\n')
/** All the project's knowledge in text, for picking the domain. */
const projectText = (p: Project, extra = '') => [p.name, p.domain, p.description, p.discover.problem, ...p.discover.personas.map((x) => x.role), extra].join(' ')

const isQuestion = (s: string) => /\?\s*$/.test(s.trim()) || /^(what|why|how|which|who|when|where|is|are|can|should|do|does)\b/i.test(s.trim())

const table = (head: string[], rows: string[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

// Discover ----------------------------------------------------------------------------
function discover(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  const cur = p.discover
  const tools: PhaseAgentResult['tools'] = []

  // Targeted edits keep the rest of the analysis.
  const addComp = input.prompt.match(/\badd (?:a )?competitor:?\s+(.+)/i)?.[1]?.trim()
  if (addComp && cur.competitors.length) {
    const next: Discover = { ...cur, competitors: [...cur.competitors, { name: addComp, positioning: 'Added by the team; positioning to be confirmed', strengths: ['Known to our users'], gaps: ['Needs a feature-by-feature review'], threat: 3 }] }
    tools.push({ agent: 'Competitive Analysis', name: 'competitors.add', result: addComp })
    return { message: `Added **${addComp}** to the competitive landscape. I’ll treat it as a medium threat until we compare features.\n\n${renderCompetitors(next)}`, tools, patch: { discover: next }, ticks: [2], summary: [`Competitor added: ${addComp}`] }
  }

  if (isQuestion(input.prompt) && cur.competitors.length) return answer(input, 'discover', renderDiscover(cur, p))

  const brief = briefOf(input)
  const pack = pickPack(`${p.domain} ${p.description} ${brief}`)
  const ctx = readCtx(brief, pack, p.name)
  const outcome = pack.outcome(ctx)
  const painLine = ctx.userPain ? cap(ctx.userPain) : cap(pack.pain(ctx))
  const problem = `${painLine}. ${pack.impact}. ${p.name} should let ${ctx.audience} ${outcome}.`
  const personas = pack.personas(ctx)
  const next: Discover = { problem, marketSize: pack.marketSize, growth: pack.growth, trends: pack.trends, competitors: pack.competitors, personas }

  tools.push(
    { agent: 'Market Research', name: 'problem.frame', result: `${pack.label} · audience “${ctx.audience}” · object “${ctx.object}”` },
    { agent: 'Market Research', name: 'market.size', result: `${pack.marketSize} · ${pack.growth}` },
    { agent: 'Competitive Analysis', name: 'competitors.scan', result: `${pack.competitors.length} competitors incl. status quo` },
    { agent: 'Persona Manager', name: 'personas.draft', result: personas.map((x) => x.name).join(' · ') },
  )

  const message = [
    `### Problem framing`,
    `- **Who:** ${ctx.audience}${personas[1] ? `, plus ${personas[1].role.toLowerCase()}s who feel the knock-on effect` : ''}`,
    `- **Pain:** ${painLine.charAt(0).toLowerCase() + painLine.slice(1)}`,
    `- **Impact:** ${pack.impact}`,
    `- **Why now:** ${pack.trends[0]}; ${pack.trends[1]!.charAt(0).toLowerCase() + pack.trends[1]!.slice(1)}`,
    `- **Opportunity:** let ${ctx.audience} ${outcome}`,
    '',
    `### Market`,
    `${pack.label}: **${pack.marketSize}**, growing **${pack.growth}**.`,
    ...pack.trends.map((t) => `- ${t}`),
    '',
    `### Competitive landscape`,
    renderCompetitors(next),
    '',
    `**Where ${p.name} can win:** ${pack.competitors.map((c) => `${c.name.replace(/ \(status quo\)/, '')}: ${c.gaps[0]}`).join(' · ')}.`,
    '',
    `### Personas`,
    ...personas.map((x) => `- **${x.name}**, ${x.role}. Goal: ${x.goals[0]}. Today: ${x.pains[0]}. _“${x.quote}”_`),
    '',
    `### Open questions to validate`,
    `1. How many ${ctx.audience} have this problem, and how often (per week)?`,
    `2. What does the current workaround cost: hours, errors, lost revenue?`,
    `3. Who owns the budget: ${personas[1]?.role.toLowerCase() ?? 'the sponsor'}?`,
    '',
    `I filled in the **Discover** page. Interview 5+ ${ctx.audience} to validate the personas (the last gate criterion), then approve the gate to move to **Define**.`,
  ].join('\n')

  return {
    message,
    tools,
    patch: { discover: next },
    ticks: [0, 1, 2],
    summary: ['Problem statement', `Market: ${pack.marketSize}, ${pack.trends.length} trends`, `${next.competitors.length} competitors`, `${personas.length} personas`],
  }
}

const renderCompetitors = (d: Discover) =>
  table(
    ['Competitor', 'Positioning', 'Gap we can win on', 'Threat'],
    d.competitors.map((c) => [`**${c.name}**`, c.positioning, c.gaps.join('; '), `${c.threat}/5`]),
  )

const renderDiscover = (d: Discover, p: Project) =>
  [`**Problem:** ${d.problem}`, '', `**Market:** ${d.marketSize} (${d.growth})`, '', renderCompetitors(d), '', `**Personas:** ${d.personas.map((x) => `${x.name} (${x.role})`).join(', ')}`, '', `Ask me to change anything, e.g. “focus on ${p.discover.personas[0]?.role.toLowerCase() ?? 'small teams'}” or “add competitor Acme”.`].join('\n')

// Define ------------------------------------------------------------------------------
function define(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  if (isQuestion(input.prompt) && p.define.epics.length) return answer(input, 'define', renderDefine(p.define.epics))
  if (!p.discover.problem || !p.discover.personas.length) return needs('Discover', 'a problem statement and personas', 'define')

  const brief = briefOf(input)
  const pack = pickPack(projectText(p, brief))
  const ctx = readCtx(`${p.discover.problem} ${p.description} ${brief}`, pack, p.name)
  const mvp = /\b(mvp|phase 1|first release|v1)\b/i.test(brief)
  const weeks = (() => {
    const m = brief.match(/(\d+)\s*(weeks?|months?)/i)
    return m ? Number(m[1]) * (m[2]!.toLowerCase().startsWith('month') ? 4 : 1) : null
  })()

  const caps = pack.capabilities(ctx).filter((c) => !(mvp && c.priority === 'could'))
  const later = mvp ? pack.capabilities(ctx).filter((c) => c.priority === 'could').map((c) => `${c.epic} (later release)`) : []
  const epics: Epic[] = caps.map((c, i) => ({
    id: `${p.code}-E${i + 1}`,
    title: c.epic,
    priority: c.priority,
    stories: c.stories.map(
      (s, j): Story => ({
        id: `${p.code}-${(i + 1) * 100 + j + 1}`,
        title: s.title,
        points: s.points,
        status: 'todo',
        acceptance: s.acceptance,
        design: { pattern: s.pattern, screen: s.screen, route: s.route, brief: s.brief },
      }),
    ),
  }))
  const stories = epics.flatMap((e) => e.stories)
  const points = stories.reduce((n, s) => n + s.points, 0)
  const persona = p.discover.personas[0]
  const vision = `${persona ? persona.name.split(',')[0] : cap(ctx.audience)} and every one of the ${ctx.audience} can ${pack.outcome(ctx)}, without workarounds.`
  const goals = pack.goals(ctx)
  const risks = [...pack.risks]
  if (weeks && weeks < points / 4) risks.unshift({ title: `${weeks}-week timeline is tight for ${points} story points`, severity: 'high', mitigation: 'Ship must-have epics first; move “could” items to release 2' })
  const next = { vision, goals, scopeIn: [...caps.map((c) => c.epic), 'Responsive web (mobile first)', 'WCAG 2.2 AA'], scopeOut: [...later, ...pack.scopeOut], epics, risks }

  const tools = [
    { agent: 'Scope Definition', name: 'scope.derive', result: `${next.scopeIn.length} in · ${next.scopeOut.length} out${mvp ? ' · MVP cut' : ''}` },
    { agent: 'Goal & Metric Planner', name: 'okrs.draft', result: `${goals.length} objectives · ${goals.flatMap((g) => g.kpis).length} KPIs` },
    { agent: 'PRD Generator', name: 'prd.compose', result: `vision + ${risks.length} risks` },
    { agent: 'Epic & Story Generator', name: 'stories.generate', result: `${epics.length} epics · ${stories.length} stories · ${points} pts` },
  ]

  const message = [
    `Built on Discover: **${p.discover.personas.map((x) => x.name.split(',')[0]).join(', ')}** and the problem “${p.discover.problem.split('.')[0]}”.`,
    '',
    `### Vision`,
    `> ${vision}`,
    '',
    `### Goals & KPIs`,
    table(['Objective', 'KPI', 'Baseline → target'], goals.flatMap((g) => g.kpis.map((k, i) => [i ? '' : g.objective, k.name, `${k.baseline} → **${k.target}**`]))),
    '',
    `### Scope`,
    `**In:** ${next.scopeIn.join(', ')}`,
    '',
    `**Out:** ${next.scopeOut.join(', ')}`,
    '',
    renderDefine(epics),
    '',
    `### Risks`,
    ...risks.map((r) => `- **${r.severity.toUpperCase()}** · ${r.title}: ${r.mitigation}`),
    '',
    `I filled in the **Define** page: ${epics.length} epics, ${stories.length} stories (${points} points) with acceptance criteria${weeks ? `, checked against your ${weeks}-week timeline` : ''}. Sign off vision and scope with the sponsor, then approve the gate. **Design** will turn these stories into screens.`,
  ].join('\n')

  return { message, tools, patch: { define: next }, ticks: [1, 2, 3], summary: ['Vision & scope', `${goals.length} objectives with KPIs`, `${epics.length} epics · ${stories.length} stories`, `${risks.length} risks`] }
}

const renderDefine = (epics: Epic[]) =>
  [`### Epics & stories`, ...epics.flatMap((e) => ['', `**${e.id} · ${e.title}** _(${e.priority})_`, '', ...e.stories.map((s) => `- \`${s.id}\` ${s.title} · ${s.points} pt: ${s.acceptance[0]}`)])].join('\n').trim()

// Design ------------------------------------------------------------------------------
function design(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  if (isQuestion(input.prompt) && p.design.screens.length) return answer(input, 'design', renderScreens(p.design.screens, p.define.epics))
  const stories = p.define.epics.flatMap((e) => e.stories)
  if (!stories.length) return needs('Define', 'epics and stories', 'design')

  const brief = briefOf(input)
  const pack = pickPack(projectText(p, brief))
  const ctx = readCtx(`${p.discover.problem} ${p.description}`, pack, p.name)
  const tpl = new Map(getTemplates().map((t) => [t.id, t]))

  // One screen per pattern; stories without a hint get a screen from their title.
  const screens: DesignScreen[] = []
  const screenOf = new Map<string, string>()
  for (const s of stories) {
    const hint = s.design ?? { pattern: 'dashboard', screen: s.title, route: `/${s.id.toLowerCase()}`, brief: s.title }
    const key = hint.pattern
    if (!screenOf.has(key)) {
      const id = `${p.code.toLowerCase()}-${key}`
      const existing = p.design.screens.find((x) => x.id === id)
      screens.push({ id, title: hint.screen, route: hint.route, scenarioId: tpl.has(key) ? key : 'dashboard', status: existing?.status ?? 'designed', prompt: hint.brief })
      screenOf.set(key, id)
    }
  }
  const epics = p.define.epics.map((e) => ({ ...e, stories: e.stories.map((s) => ({ ...s, screenId: screenOf.get(s.design?.pattern ?? 'dashboard') })) }))
  const mobile = /mobile|phone|app/i.test(brief + p.description)
  const effortWeeks = Math.max(2, Math.round(screens.length * 1.2 + stories.length * 0.3))
  const journey = pack.journey(ctx)
  const next = {
    journey,
    screens,
    feasibility: {
      effortWeeks,
      confidence: (screens.length <= 6 ? 'high' : 'medium') as 'high' | 'medium',
      notes: [`All ${screens.length} screens map to AAVA Play patterns, so no custom components are needed`, `${p.define.risks[0]?.title ?? 'Integrations'}: ${p.define.risks[0]?.mitigation ?? 'stub APIs first'}`, `Code generated for ${p.build.stack} per screen in the Studio`],
    },
    decisions: [
      'Every screen is composed from AAVA Play components (catalog aava-play@1); unknown components are blocked',
      mobile ? 'Mobile-first: layouts designed at 390 px and verified at 3 breakpoints' : 'Responsive: verified at desktop, tablet and phone breakpoints',
      `Target stack ${p.build.stack}; each screen exported from the Studio with its spec`,
      `Accessibility target WCAG 2.2 AA (contrast, focus order, 200% zoom)`,
    ],
  }

  const tools = [
    { agent: 'Journey Mapper', name: 'journey.map', result: `${journey.length} stages · low point “${journey.reduce((a, b) => (b.emotion < a.emotion ? b : a)).stage}”` },
    { agent: 'Layout Planner', name: 'screens.plan', result: `${stories.length} stories → ${screens.length} screens` },
    { agent: 'Feasibility Analyser', name: 'effort.estimate', result: `${effortWeeks} weeks · ${next.feasibility.confidence} confidence` },
  ]

  const message = [
    `Built on Define: ${stories.length} stories across ${p.define.epics.length} epics.`,
    '',
    `### Journey`,
    table(['Stage', `What ${ctx.audience} do`, 'Feeling'], journey.map((j) => [j.stage, j.action + (j.pain ? ` _(pain: ${j.pain})_` : ''), ['😣', '🙁', '😐', '🙂', '😀'][j.emotion - 1]!])),
    '',
    renderScreens(screens, epics),
    '',
    `### Feasibility`,
    `About **${effortWeeks} weeks**, ${next.feasibility.confidence} confidence. ${next.feasibility.notes[0]}.`,
    '',
    `### Decisions`,
    ...next.decisions.map((d) => `- ${d}`),
    '',
    `I filled in the **Design** page and mapped every story to a screen. The wireframes on the page are live AAVA Play previews. Review the journey with the personas, approve the estimate, then approve the gate: **Build** generates each screen in the Studio.`,
  ].join('\n')

  return { message, tools, patch: { design: next, define: { ...p.define, epics } }, ticks: [1, 2], summary: [`Journey: ${journey.length} stages`, `${screens.length} screens, every story mapped`, `Feasibility: ${effortWeeks} weeks`, `${next.decisions.length} decisions`] }
}

const renderScreens = (screens: DesignScreen[], epics: Epic[]) => {
  const stories = epics.flatMap((e) => e.stories)
  return [
    `### Screens`,
    table(
      ['Screen', 'Route', 'Stories', 'Pattern'],
      screens.map((s) => [`**${s.title}**`, `\`${s.route}\``, stories.filter((x) => x.screenId === s.id).map((x) => x.id).join(', ') || '—', getTemplates().find((t) => t.id === s.scenarioId)?.title ?? s.scenarioId]),
    ),
  ].join('\n')
}

// Build -------------------------------------------------------------------------------
function build(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  const screens = p.design.screens
  if (!screens.length) return needs('Design', 'screens', 'build')
  const t = input.prompt.toLowerCase()
  // "build the sign in screen" → hand off to the Studio.
  const target = screens.find((s) => t.includes(s.title.toLowerCase()) || t.includes(s.route.replace('/', '')) || t.includes(s.scenarioId.replace('-', ' ')))
  if (target && /\b(build|generate|create|make|redo|rebuild|refine)\b/.test(t)) {
    return { message: `Opening the **Studio** to build **${target.title}** (\`${target.route}\`) with its stories and acceptance criteria. The agents run Sense → Deliver and pause for your plan approval and sign-off.`, tools: [{ agent: 'Intent & Context', name: 'handoff.studio', result: target.title }], patch: {}, ticks: [], summary: [], action: { type: 'build', screenId: target.id } }
  }
  const todo = screens.filter((s) => s.status === 'planned' || s.status === 'designed')
  const repo = p.build.repo.startsWith('your-org/') || !p.build.commits.length ? `aava-labs/${p.id.replace(/-[a-z0-9]+$/, '')}` : p.build.repo
  const next = { ...p.build, repo, branch: p.build.commits.length ? p.build.branch : 'feature/mvp', commits: p.build.commits.length ? p.build.commits : [{ sha: Math.random().toString(16).slice(2, 9), message: `chore: scaffold ${p.build.stack} app with AAVA Play tokens`, author: 'AAVA Codegen', ago: 'just now' }] }
  const message = [
    `### Build plan`,
    table(['#', 'Screen', 'Status', 'Stories'], screens.map((s, i) => [String(i + 1), s.title, s.status, String(p.define.epics.flatMap((e) => e.stories).filter((x) => x.screenId === s.id).length)])),
    '',
    todo.length ? `**${todo.length} screen${todo.length === 1 ? '' : 's'} to build.** Say “build ${todo[0]!.title.toLowerCase()}” or press **Build** on the board below. Each run is grounded on this project's personas, stories and stack, and pauses for your approval.` : 'All screens are built. Sign each one off, link the flow in the Studio, then approve the gate.',
    '',
    `Repository \`${repo}\`, branch \`${next.branch}\`, stack **${p.build.stack}**.`,
  ].join('\n')
  return { message, tools: [{ agent: 'Intent & Context', name: 'plan.build', result: `${screens.length} screens · ${todo.length} to build` }], patch: { build: next }, ticks: [], summary: [`Repo ${repo} · ${next.branch}`] }
}

// Test --------------------------------------------------------------------------------
function test(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  if (!p.design.screens.length) return needs('Design', 'screens to test', 'test')
  const built = p.design.screens.filter((s) => s.status === 'built' || s.status === 'signed-off')
  const stories = p.define.epics.flatMap((e) => e.stories)
  const rerun = /\b(re-?run|again|fixed|fix)\b/i.test(input.prompt) && p.test.suites.some((s) => s.passed)
  const ran = built.length > 0
  const n = built.length
  const suites: TestSuite[] = [
    { name: 'Component unit tests', kind: 'unit', passed: ran ? n * 24 + stories.length * 3 : 0, failed: 0, skipped: ran ? 2 : 0, durationS: ran ? 20 + n * 6 : 0 },
    { name: 'User flows (Playwright)', kind: 'e2e', passed: ran ? stories.length - (rerun ? 0 : 1) : 0, failed: ran && !rerun ? 1 : 0, skipped: 0, durationS: ran ? 40 + stories.length * 9 : 0 },
    { name: 'Accessibility (axe-core)', kind: 'a11y', passed: ran ? n * 3 : 0, failed: 0, skipped: 0, durationS: ran ? 8 + n * 4 : 0 },
    { name: 'Visual regression', kind: 'visual', passed: ran ? n * 3 : 0, failed: 0, skipped: 0, durationS: ran ? 12 + n * 7 : 0 },
    { name: 'AAVA Design Lint', kind: 'lint', passed: ran ? n : 0, failed: 0, skipped: 0, durationS: ran ? 4 + n : 0 },
  ]
  const flaky = built.find((s) => s.scenarioId === 'checkout' || s.scenarioId === 'orders') ?? built[0]
  const defects: Defect[] = ran
    ? [
        { id: `${p.code}-D1`, title: `E2E: ${flaky?.title ?? 'flow'} loses form state after validation error`, severity: 'medium', status: rerun ? 'resolved' : 'open', screen: flaky?.title ?? '—' },
        { id: `${p.code}-D2`, title: 'Secondary text contrast 4.3:1 on dark surface (needs 4.5:1)', severity: 'low', status: rerun ? 'resolved' : 'fixing', screen: built.at(-1)?.title ?? '—' },
      ]
    : []
  const quality = Object.fromEntries(built.map((s, i) => [s.id, [0.93, 0.9, 0.88, 0.94, 0.91, 0.87][i % 6]!]))
  const next = { coverage: ran ? 0.83 : 0, suites, defects, quality }
  const failed = suites.reduce((a, s) => a + s.failed, 0)
  const total = suites.reduce((a, s) => a + s.passed + s.failed + s.skipped, 0)
  const ticks = ran ? [0, 1, ...(failed ? [] : [2]), 3] : []

  const message = [
    `### Test strategy`,
    `Derived from ${stories.length} stories (each acceptance criterion becomes a Playwright check) and ${p.design.screens.length} screens.`,
    table(['Suite', 'Covers', 'Result'], suites.map((s) => [s.name, s.kind === 'e2e' ? `${stories.length} user flows` : s.kind === 'unit' ? 'components & validation' : s.kind === 'a11y' ? 'WCAG 2.2 AA rules' : s.kind === 'visual' ? '3 breakpoints per screen' : 'tokens & catalog', ran ? `${s.passed} ✓ ${s.failed ? `· ${s.failed} ✗` : ''}` : 'planned'])),
    '',
    ran
      ? `### Results\n**${total - failed}/${total} passing**, coverage **83%**. Quality per screen: ${built.map((s) => `${s.title} ${quality[s.id]!.toFixed(2)}`).join(', ')}.\n\n${defects.map((d) => `- \`${d.id}\` **${d.severity}** · ${d.title} _(${d.status})_`).join('\n')}`
      : `### Nothing built yet\nNo screens are built, so this is the plan only. Build screens in the **Build** phase, then ask me to “run the tests”.`,
    '',
    ran ? (failed ? `Fix ${defects[0]!.id} (refine the screen in the Studio), then say **“re-run”**. The E2E criterion ticks once the suite is green.` : 'Everything is green. Approve the gate to move to **Deploy**.') : '',
  ].join('\n')

  return {
    message,
    tools: [
      { agent: 'Critic', name: 'testplan.derive', result: `${stories.length} flows from acceptance criteria` },
      { agent: 'Playwright Verifier', name: 'e2e.run', result: ran ? `${suites[1]!.passed} passed · ${suites[1]!.failed} failed` : 'skipped (nothing built)' },
      { agent: 'Accessibility Audit', name: 'axe.scan', result: ran ? `${n} screens · 0 critical` : 'skipped' },
      { agent: 'Design Lint', name: 'lint.run', result: ran ? '0 errors' : 'skipped' },
    ],
    patch: { test: next },
    ticks,
    summary: ran ? [`${suites.length} suites · ${total - failed}/${total} passing`, `Coverage 83%`, `${defects.filter((d) => d.status !== 'resolved').length} open defects`, `Quality for ${n} screens`] : ['Test plan (not run)'],
  }
}

// Deploy ------------------------------------------------------------------------------
function deploy(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  const t = input.prompt.toLowerCase()
  const provider = /vercel/.test(t) ? 'Vercel' : /netlify/.test(t) ? 'Netlify' : /azure/.test(t) ? 'Azure Static Web Apps' : /aws|amplify/.test(t) ? 'AWS Amplify' : /gcp|google|cloud run/.test(t) ? 'Google Cloud Run' : pickPack(projectText(p)).provider
  const host = `${p.id.replace(/-[a-z0-9]+$/, '')}.app`
  const rc = '1.0.0-rc.1'
  const envs = (['Dev', 'QA', 'Staging', 'Production'] as const).map((name, i) => ({ name, version: i < 3 ? rc : null, status: (i < 3 ? 'healthy' : 'not-deployed') as 'healthy' | 'not-deployed', url: `https://${name === 'Production' ? '' : `${name.toLowerCase()}.`}${host}`, deployedAgo: i < 3 ? `${[2, 1, 1][i]} h` : null }))
  const pipeline = ['Install', 'Lint & type-check', 'Unit tests', 'Build', 'E2E (Playwright)', 'Accessibility (axe)', 'Deploy to staging', 'Smoke tests'].map((name, i) => ({ name, status: 'passed' as const, durationS: [38, 52, 74, 96, 212, 61, 88, 34][i]! }))
  const musts = p.define.epics.filter((e) => e.priority === 'must').map((e) => e.title)
  const rest = p.define.epics.filter((e) => e.priority !== 'must').map((e) => e.title)
  const releases = [
    { version: '1.0.0', date: 'Candidate', status: 'candidate' as const, notes: musts.length ? musts.map((m) => `${m}`) : ['MVP scope'] },
    ...(rest.length ? [{ version: '1.1.0', date: 'Planned', status: 'planned' as const, notes: rest }] : []),
  ]
  const next = { provider, environments: envs, pipeline, releases }
  const message = [
    `### Deployment plan · ${provider}`,
    table(['Environment', 'Version', 'URL', 'Gate'], envs.map((e) => [e.name, e.version ?? '—', e.url.replace('https://', ''), e.name === 'Production' ? 'Release-owner approval' : e.name === 'Staging' ? 'UAT sign-off' : 'Automatic'])),
    '',
    `**Pipeline:** ${pipeline.map((s) => s.name).join(' → ')}. All green for \`${rc}\`.`,
    '',
    `### Release notes`,
    ...releases.map((r) => `- **${r.version}** _(${r.status})_: ${r.notes.join('; ')}`),
    '',
    `### Rollback`,
    `Immutable deploys on ${provider}: roll back by promoting the previous version (under 2 minutes). Feature flags guard ${musts[1] ?? musts[0] ?? 'new features'}.`,
    '',
    `I filled in the **Deploy** page and \`${rc}\` is in Staging. Run UAT, rehearse the rollback, then use **Promote to Production**.`,
  ].join('\n')
  return {
    message,
    tools: [
      { agent: 'Deploy Config', name: 'pipeline.generate', result: `${provider} · ${pipeline.length} stages` },
      { agent: 'Publish', name: 'deploy.staging', result: `${rc} → Dev, QA, Staging` },
      { agent: 'Release Notes', name: 'notes.compose', result: `${releases.length} releases from ${p.define.epics.length} epics` },
    ],
    patch: { deploy: next },
    ticks: [0],
    summary: [`${provider}: Dev, QA, Staging on ${rc}`, `Pipeline ${pipeline.length} stages green`, `${releases.length} releases with notes`],
  }
}

// Operate -----------------------------------------------------------------------------
function operate(input: PhaseAgentInput): PhaseAgentResult {
  const p = input.project
  const pack = pickPack(projectText(p))
  const screens = Math.max(1, p.design.screens.length)
  const base = 80 * screens
  const usage = Array.from({ length: 14 }, (_, i) => Math.round(base * (1 + i * 0.11) * (i % 7 === 5 || i % 7 === 6 ? 0.8 : 1)))
  const personas = p.discover.personas
  const feedback = [
    { quote: `Finally I can ${pack.outcome({ audience: pack.audience, object: pack.object, product: p.name }).split(' ').slice(0, 6).join(' ')}…`, source: `${personas[0]?.name.split(',')[0] ?? 'User'} · in-app survey`, sentiment: 'positive' as const },
    { quote: `Would love ${(p.define.scopeOut[0] ?? 'more features').toLowerCase()} next.`, source: 'Feature request', sentiment: 'neutral' as const },
    { quote: `Sign-in timed out once on mobile data.`, source: 'Support ticket', sentiment: 'negative' as const },
  ]
  const next = {
    uptime: 99.95,
    p95Ms: 520,
    errorRate: 0.18,
    activeUsers: usage.at(-1)!,
    nps: 38,
    vitals: { lcp: 2.1, inp: 160, cls: 0.04 },
    usage,
    incidents: [{ id: `${p.code}-INC1`, title: 'Slow sign-in on mobile networks', severity: 'low' as const, status: 'resolved' as const, opened: '6 d ago' }],
    feedback,
  }
  const kpis = p.define.goals.flatMap((g) => g.kpis)
  const message = [
    `### Health (first 14 days)`,
    `Uptime **99.95%**, p95 **520 ms**, errors **0.18%**, NPS **38**. Core Web Vitals are good (LCP 2.1 s, INP 160 ms, CLS 0.04).`,
    '',
    `### Adoption`,
    `Daily active users grew from **${usage[0]}** to **${usage.at(-1)}** (+${Math.round((usage.at(-1)! / usage[0]! - 1) * 100)}%), with weekend dips as expected.`,
    '',
    kpis.length ? `### KPIs vs. targets\n${table(['KPI', 'Baseline', 'Now', 'Target'], kpis.map((k) => [k.name, k.baseline, 'trending ↗', k.target]))}` : '',
    '',
    `### What users say`,
    ...feedback.map((f) => `- _“${f.quote}”_ (${f.source}, ${f.sentiment})`),
    '',
    `### Next iteration backlog`,
    ...[...p.define.scopeOut.slice(0, 2).map((s) => `Evaluate **${s}**: most requested in feedback`), 'Harden sign-in on mobile networks (INC1 follow-up)', 'Instrument KPI events to report actual values to the sponsor'].map((s, i) => `${i + 1}. ${s}`),
    '',
    `I filled in the **Operate** page. Hold the post-mortem for INC1 and share the KPI report; the 30-day SLO criterion ticks after a month in production.`,
  ].join('\n')
  return {
    message,
    tools: [
      { agent: 'Monitoring', name: 'slo.check', result: '99.95% uptime · p95 520 ms' },
      { agent: 'Feedback Analyst', name: 'feedback.cluster', result: `${feedback.length} themes` },
      { agent: 'ROI Engine', name: 'kpi.report', result: `${kpis.length} KPIs tracked` },
    ],
    patch: { operate: next },
    ticks: [1, 2, 3],
    summary: ['Health & vitals', `Usage: ${usage.at(-1)} DAU`, '1 incident · 3 feedback themes', 'Next-iteration backlog'],
  }
}

// Shared ------------------------------------------------------------------------------
function needs(prev: string, what: string, phase: PhaseId): PhaseAgentResult {
  const label = PHASES.find((x) => x.id === phase)!.label
  return { message: `**${label}** builds on **${prev}**, and ${prev} doesn’t have ${what} yet. Open the ${prev} phase and give its agents a brief first; I’ll pick up their output automatically.`, tools: [], patch: {}, ticks: [], summary: [] }
}

function answer(input: PhaseAgentInput, phase: PhaseId, body: string): PhaseAgentResult {
  const label = PHASES.find((x) => x.id === phase)!.label
  return { message: `Here’s where **${label}** stands for ${input.project.name}:\n\n${body}\n\nTell me what to change and I’ll update the page.`, tools: [], patch: {}, ticks: [], summary: [] }
}

const AGENTS: Record<PhaseId, (i: PhaseAgentInput) => PhaseAgentResult> = { discover, define, design, build, test, deploy, operate }

export function analysePhase(input: PhaseAgentInput): PhaseAgentResult {
  return AGENTS[input.phase](input)
}

// Clients -----------------------------------------------------------------------------
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(new DOMException('Aborted', 'AbortError'))), { once: true })
  })

class MockPhaseAgent implements PhaseAgentClient {
  readonly kind = 'mock' as const
  async run(input: PhaseAgentInput, onEvent: (e: PhaseAgentEvent) => void, signal: AbortSignal) {
    const result = analysePhase(input)
    for (const t of result.tools) {
      await sleep(380 + Math.random() * 320, signal)
      onEvent({ type: 'tool', ...t })
    }
    const words = result.message.split(/(?<=\s)/)
    for (let i = 0; i < words.length; i += 6) {
      await sleep(14, signal)
      onEvent({ type: 'text', delta: words.slice(i, i + 6).join('') })
    }
    return result
  }
}

/**
 * POST {url}/sdlc with the input, the phase's meta and the rule-based draft; the server returns a
 * PhaseAgentResult in the draft's shape. If the server can't be reached the draft is used.
 */
class HttpPhaseAgent implements PhaseAgentClient {
  readonly kind = 'http' as const
  private readonly url: string
  private readonly mock = new MockPhaseAgent()
  constructor(url: string) {
    this.url = url.replace(/\/$/, '')
  }
  /** No agent server answered (not running, or a host without /api): the built-in agents answer. */
  private async offline(input: PhaseAgentInput, onEvent: (e: PhaseAgentEvent) => void, signal: AbortSignal) {
    onEvent({ type: 'tool', agent: 'Agents', name: 'agents.offline', result: `No agent server at ${this.url}; using the built-in agents` })
    return { ...(await this.mock.run(input, onEvent, signal)), source: 'mock' as const, note: `Agent server not reachable at ${this.url}` }
  }
  async run(input: PhaseAgentInput, onEvent: (e: PhaseAgentEvent) => void, signal: AbortSignal) {
    const draft = analysePhase(input)
    const meta = PHASES.find((x) => x.id === input.phase)
    onEvent({ type: 'tool', agent: 'Agents', name: 'agents.connect', result: `Sending ${meta?.label ?? input.phase} to the SDLC agents` })
    let res: Response
    try {
      res = await fetch(`${this.url}/sdlc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, meta: meta && { label: meta.label, question: meta.question, agents: meta.agents, gate: meta.gate }, draft }),
        signal,
      })
    } catch (err) {
      if (signal.aborted) throw err
      return this.offline(input, onEvent, signal)
    }
    if (notAgentServer(res)) return this.offline(input, onEvent, signal)
    if (!res.ok) throw new Error(`SDLC agent responded ${res.status}: ${await res.text().catch(() => '')}`.trim())
    const result = (await res.json()) as PhaseAgentResult
    result.tools?.forEach((t) => onEvent({ type: 'tool', ...t }))
    const words = result.message.split(/(?<=\s)/)
    for (let i = 0; i < words.length; i += 8) {
      await sleep(10, signal)
      onEvent({ type: 'text', delta: words.slice(i, i + 8).join('') })
    }
    return result
  }
}

export const createPhaseAgent = (): PhaseAgentClient => (SDLC_AGENT_URL ? new HttpPhaseAgent(SDLC_AGENT_URL) : new MockPhaseAgent())
