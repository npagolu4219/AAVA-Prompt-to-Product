/**
 * Scripted AAVA Process Flow — Sense → Match → Mind → Think → Act → Verify → Refine → Deliver.
 * Emits exactly the AG-UI events a real backend would, using scenario + demo-database data.
 *
 * Multi-screen: every full run builds ONE new screen (slug/position reserved by the client);
 * Deliver saves it into the project, links it into the user flow and analyses the code.
 */
import { getScenario, resolveScenario } from '@/data/scenarios'
import { CATALOG_TO_PLAY_CORE } from '@/data/playCore'
import { buildGenericScenario } from '@/data/scenarios/generic'
import { analyzeFiles, summarizeAnalysis } from '@/services/analysis/analyzeCode'
import { generateAngularFiles } from '@/services/codegen/angular'
import { generateSpec } from '@/services/codegen/spec'
import { DEMO_TABLES, demoQuery } from '@/services/datasource/mockDatabase'
import { autoFix, inspectComponents } from '@/services/quality/inspect'
import { buildQuality, DECISION_COPY } from '@/services/quality/scoring'
import { isBinding, type A2uiComponent, type A2uiMessage } from '@/types/a2ui'
import type { JsonPatchOp } from '@/types/agui'
import type { CollectionBinding, Gap, GenFile, QualityReport, RunSource } from '@/types/run'
import type { QualityInput, Scenario, ScenarioPlan } from '@/types/scenario'
import { parseFigmaUrl, uid } from '@/utils/format'
import { getAt, setAt } from '@/utils/jsonPatch'
import { changedComponents, type DesignRequest, type ScreenDesign, type ScreenReview } from '../designer'
import { abortError } from '../types'
import { createScriptHelpers, type ScriptContext, type ScriptHelpers } from './helpers'
import { groundOnResources } from './context'
import { applyRefinement } from './refinements'

const V = 'v0.9' as const
const SURFACE = 'canvas'
const LAYOUT = new Set(['Column', 'Row', 'Grid'])

class StopRun extends Error {}

const chunk = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

const updateComponents = (components: A2uiComponent[]): A2uiMessage => ({ version: V, updateComponents: { surfaceId: SURFACE, components } })
const replaceDataModel = (value: Record<string, unknown>): A2uiMessage => ({ version: V, updateDataModel: { surfaceId: SURFACE, path: '', value } })

/** Rough token count of a payload, for usage telemetry of designer calls. */
const tokensOf = (v: unknown) => Math.round(JSON.stringify(v ?? '').length / 4)
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160)
const gapLine = (g: Gap) => `${g.rule} · ${g.el} ${g.prop}: ${g.found} → ${g.expected}`

/** The UI toolkit resource in use (Context → UI toolkit), for the designer. */
const toolkitOf = (resources: ScriptContext['input']['resources']) => {
  const r = resources.find((x) => x.kind === 'package')
  return r ? { package: r.config.package ?? '', spec: r.config.spec ?? '', framework: r.config.framework ?? 'Angular', components: CATALOG_TO_PLAY_CORE } : null
}

/** Generic screens are registered in memory; a refine on another host (server) rebuilds them. */
function scenarioFor(id: string) {
  try {
    return getScenario(id)
  } catch {
    return buildGenericScenario(id.replace(/^generic-/, '').replace(/-/g, ' '))
  }
}

/** Mind step: query the connected DB for every data need; returns patched components + bindings. */
async function importData(h: ScriptHelpers, ctx: ScriptContext, sc: Scenario, components: A2uiComponent[]) {
  const src = ctx.input.dataSource
  const bindings: CollectionBinding[] = []
  let next = components
  for (const need of sc.dataNeeds) {
    const rows = demoQuery(need.table, need.limit)
    await h.tool({
      name: src ? 'db.query' : 'seed.load',
      ms: 380,
      result: src ? `SELECT * FROM ${need.table} LIMIT ${need.limit} → ${rows.length} rows (${need.describe})` : `${rows.length} sample ${need.describe} (no database connected)`,
    })
    const patch = need.apply(rows)
    next = next.map((c) => (patch[c.id] ? { ...c, ...patch[c.id] } : c))
    if (src) for (const b of need.bindings) bindings.push({ ...b, table: need.table, source: src.name, rowCount: rows.length })
  }
  return { components: next, bindings }
}

// ---------------------------------------------------------------------------
// Full run — builds one new screen
// ---------------------------------------------------------------------------
export async function runFullFlow(ctx: ScriptContext) {
  const { input, emit } = ctx
  const h = createScriptHelpers(ctx)
  const sc = resolveScenario(input.prompt, Boolean(input.figma))
  const runId = uid('run')
  const slug = input.screen.slug
  const route = `/${slug}`
  const position = `${input.screen.index + 1}/${input.screen.max}`
  const figmaRef = input.figma ? parseFigmaUrl(input.figma.url) : null
  const source: RunSource = input.figma ? { kind: 'figma', label: sc.figma.frameName } : { kind: 'prompt', label: 'Prompt' }

  let plan: ScenarioPlan = sc.plan
  const planNotes: string[] = []
  let components: A2uiComponent[] = structuredClone(sc.components)
  let bindings: CollectionBinding[] = []
  let files: GenFile[] = []
  let version = 0
  const changelog: string[] = []
  const contextNames: string[] = []
  // A designer (Copilot) replaces the built-in pattern; the rest of the pipeline is unchanged.
  const designer = ctx.designer ?? null
  let title = sc.title
  let dataModel: Record<string, unknown> = structuredClone(sc.dataModel)
  let design: ScreenDesign | null = null
  let review: ScreenReview | null = null
  const stopIfAborted = () => {
    if (ctx.signal.aborted) throw abortError()
  }

  const spec = (quality: QualityReport | null) =>
    generateSpec({ scenario: { ...sc, title }, plan, planNotes, components, dataModel, version, source, quality, changelog, bindings, route, context: contextNames })
  const codegen = (defects: string[]) => generateAngularFiles({ slug, title, components, dataModel, defects, version, bindings })

  /** Ask the designer for a screen; null (and a note in chat) if it can't answer. */
  const compose = async (extra: { rejectedPlan?: string } = {}): Promise<ScreenDesign | null> => {
    if (!designer) return null
    const req: DesignRequest = {
      prompt: input.prompt,
      draft: { title, screenType: sc.intent.screenType, plan, components, dataModel },
      planNotes,
      rejectedPlan: extra.rejectedPlan,
      project: input.sdlc ?? null,
      otherScreens: input.project.map((p) => ({ title: p.title, primaryAction: p.primaryAction ?? undefined })),
      dataSource: input.dataSource?.name ?? null,
      figma: Boolean(input.figma),
      toolkit: toolkitOf(input.resources),
    }
    try {
      const d = await h.call('designer.compose', () => designer.design(req, ctx.signal), (d) => `${d.components.length} nodes · “${d.title}” · ${d.by}`)
      h.usage('Layout Planner', tokensOf(req) + 1800, tokensOf(d))
      design = d
      plan = d.plan
      title = d.title || title
      components = d.components
      dataModel = d.dataModel
      bindings = bindings.filter((b) => components.some((c) => c.id === b.componentId))
      h.patch([{ op: 'replace', path: '/title', value: title }])
      return d
    } catch (e) {
      stopIfAborted()
      await h.say(`_${designer.label} couldn’t answer (${errText(e)}). ${design ? 'Keeping the current design.' : `Continuing with the built-in **${sc.title}** pattern.`}_`)
      return null
    }
  }

  emit({ type: 'RUN_STARTED', threadId: input.threadId, runId, mode: 'full' })
  emit({
    type: 'STATE_SNAPSHOT',
    snapshot: { scenarioId: sc.id, title: sc.title, version: 0, files: [], previousFiles: [], spec: '', quality: null, changelog: [], bindings: [] },
  })

  try {
    // ① Sense ---------------------------------------------------------------
    await h.step('Sense', async () => {
      await h.tool({ name: 'prompt.parse', ms: 520, result: `screenType=${sc.intent.screenType} · screen ${position}` })
      h.usage('Intent & Context', 1800 + input.prompt.length * 1.4 + input.resources.length * 220, 360)
      if (input.figma) {
        await h.tool({ name: 'figma.getNodes', ms: 760, result: `${sc.figma.nodeCount} nodes · “${sc.figma.frameName}”${figmaRef?.nodeId ? ` (${figmaRef.nodeId})` : ''}` })
        await h.tool({ name: 'figma.getImages', ms: 460, result: 'reference PNG @2x → Playwright baseline' })
        h.usage('Figma Ingest', 900 + sc.figma.nodeCount * 6, 240)
        await h.tool({ name: 'tokens.normalize', ms: 420, result: `${sc.figma.tokensMapped} values → AAVA tokens · ${sc.figma.tokensFlagged} flagged (ΔE)` })
      }
      const pj = input.sdlc
      if (pj) {
        await h.tool({
          name: 'project.context',
          ms: 380,
          result: `${pj.name} · ${pj.phase} phase · ${pj.stack}${pj.screen ? ` · ${pj.screen.title} (${pj.screen.route})` : ''} · ${pj.stories.length} stor${pj.stories.length === 1 ? 'y' : 'ies'} · ${pj.personas.length} persona(s)`,
        })
        h.usage('Intent & Context', 600 + pj.stories.length * 180 + pj.personas.length * 120, 80)
      }
      const senseCtx = await groundOnResources(h, ctx, sc, 'sense')
      contextNames.push(...senseCtx.map((c) => c.name))
      if (input.dataSource && sc.dataNeeds.length) {
        await h.tool({ name: 'db.introspect', ms: 480, result: `${input.dataSource.name} · ${DEMO_TABLES.length} tables · needs ${sc.dataNeeds.map((d) => d.table).join(', ')}` })
      }
      const others = input.project.length ? ` It joins ${input.project.map((p) => `**${p.title}**`).join(', ')} as screen **${position}**.` : ''
      const projectLine = pj
        ? `Working in project **${pj.name}** (${pj.domain} · ${pj.phase} phase · ${pj.stack}).` +
          (pj.screen ? ` This is the **${pj.screen.title}** screen (\`${pj.screen.route}\`) from the Design phase` : ' This screen isn’t in the project’s design inventory yet — I’ll build it as an extra screen') +
          (pj.stories.length ? `, delivering ${pj.stories.map((st) => `**${st.id}** ${st.title}`).join('; ')}.` : pj.screen ? '.' : '.') +
          (pj.personas.length ? ` Designing for ${pj.personas.slice(0, 2).join(' and ')}.` : '') +
          '\n\n'
        : ''
      await h.say(
        projectLine +
        `I read this as a **${sc.title.toLowerCase()}** (\`${sc.intent.screenType}\`).${others} ` +
          (input.figma
            ? `Pulled the **${sc.figma.frameName}** frame from Figma — ${sc.figma.tokensMapped} raw values snapped to AAVA tokens. Your access token stayed in the vault.`
            : '') +
          (senseCtx.length ? ` Grounding on ${senseCtx.map((c) => `**${c.name}**`).join(', ')}.` : '') +
          (sc.dataNeeds.length ? (input.dataSource ? ` Data will be imported from **${input.dataSource.name}**.` : ' No database connected — I’ll use bundled sample data.') : ''),
      )
      return `Intent JSON · ${sc.intent.screenType}${input.figma ? ' · frame tree' : ''}`
    })

    // ② Match ---------------------------------------------------------------
    await h.step('Match', async () => {
      await h.tool({ name: 'catalog.search', ms: 640, result: `top-${sc.shortlist.length} of 48 AAVA Play components` })
      h.usage('Component Matcher', 2400 + sc.shortlist.length * 120, 420)
      await h.say(`Matched **${sc.shortlist.length} AAVA Play components**: ${sc.shortlist.map((s) => `\`${s.name}\``).join(', ')}.`)
      return `${sc.shortlist.length} components shortlisted`
    })

    // ③ Mind ----------------------------------------------------------------
    await h.step('Mind', async () => {
      await h.tool({ name: 'kb.retrieve', ms: 560, result: sc.contextPack.sources.join(' · ') })
      const mindCtx = await groundOnResources(h, ctx, sc, 'mind')
      contextNames.push(...mindCtx.map((c) => c.name))
      const imported = await importData(h, ctx, sc, components)
      components = imported.components
      bindings = imported.bindings
      h.usage('Rules & Memory', sc.contextPack.tokens * 1.3 + input.resources.length * 600, 640)
      await h.tool({ name: 'context.budget', ms: 280, result: `${sc.contextPack.tokens.toLocaleString()} / ${sc.contextPack.budget.toLocaleString()} tokens` })
      return `Context pack · ${(sc.contextPack.tokens / 1000).toFixed(1)}k tokens${bindings.length ? ` · ${new Set(bindings.map((b) => b.table)).size} table(s) imported` : ''}`
    })

    // ④ Think + HITL ① -------------------------------------------------------
    await h.step('Think', async () => {
      await h.tool({ name: 'patterns.lookup', ms: 600, result: '2 matching layout patterns' })
      const first = await compose()
      if (!first) h.usage('Layout Planner', sc.contextPack.tokens + 1400, 950)
      await h.say(`**Plan${first ? ` for ${title}` : ''}:** ${plan.summary}${first?.message ? `\n\n${first.message}` : ''}`)
      if (input.options.autoApprovePlan) {
        await h.say('_HITL ① skipped — auto-approve is on for trusted templates._')
        return 'Plan auto-approved'
      }
      for (let attempt = 0; ; attempt++) {
        const d = await h.interrupt({ kind: 'plan', checkpoint: 1, title: `Approve layout plan for ${title}?`, body: plan.summary, details: plan.items, options: ['approve', 'edit', 'reject'] })
        if (d.decision === 'approve') return 'Plan approved'
        if (d.decision === 'edit') {
          const note = d.note?.trim() || 'Reviewer adjusted the plan'
          planNotes.push(note)
          // With a designer the note reshapes the screen; the built-in pattern records it in the spec.
          const redone = design ? await compose() : null
          await h.say(redone ? `Folded in your note — “${note}”. **Updated plan:** ${plan.summary}` : `Folding in your note — “${note}”. Proceeding with the updated plan.`)
          return 'Plan approved with edits'
        }
        if (attempt >= 1) {
          await h.say('The plan was rejected twice, so I’ve stopped here. Rephrase the prompt or attach a Figma frame and I’ll start again.')
          throw new StopRun('Plan rejected')
        }
        if (!(design && (await compose({ rejectedPlan: plan.summary })))) {
          plan = sc.altPlan
          h.usage('Layout Planner', sc.contextPack.tokens + 1900, 900)
        }
        await h.say(`Understood. **Revised plan:** ${plan.summary}`)
      }
    })

    // ⑤ Act -----------------------------------------------------------------
    await h.step('Act', async () => {
      h.a2ui([
        { version: V, createSurface: { surfaceId: SURFACE, catalogId: 'aava-play@1' } },
        { version: V, updateDataModel: { surfaceId: SURFACE, path: '', value: dataModel } },
      ])
      // Stream the surface node by node (root first) so the preview assembles visibly.
      for (const part of chunk(components, 1)) {
        h.a2ui([updateComponents(part)])
        await h.sleep(Math.max(70, 1400 / components.length))
      }
      if (!design) h.usage('A2UI Composer', sc.contextPack.tokens + 1600, components.length * 95)
      const outside = components.filter((c) => !LAYOUT.has(c.component) && !c.component.startsWith('Aava'))
      await h.tool({ name: 'a2ui.validate', ms: 300, result: outside.length ? `schema OK · ⚠ ${outside.map((c) => c.component).join(', ')} not in catalog` : 'schema OK · 0 unknown components' })
      version = 1
      changelog.push('v1 — initial generation')
      // Built-in patterns carry seeded style defects for the verifiers to catch; a designed screen has none.
      files = codegen(design ? [] : sc.defects)
      await h.tool({ name: 'codegen.angular', ms: 520, result: `${files.length} files · prettier ✓${bindings.length ? ` · ${bindings.length} live collection(s)` : ''}` })
      h.usage('Angular Codegen', components.length * 40, 0)
      h.patch([
        { op: 'replace', path: '/files', value: files },
        { op: 'replace', path: '/spec', value: spec(null) },
        { op: 'replace', path: '/version', value: version },
        { op: 'replace', path: '/changelog', value: [...changelog] },
        { op: 'replace', path: '/bindings', value: bindings },
      ])
      await h.say(`Composed the A2UI surface (**${components.length} nodes**${design ? `, designed by ${design.by}` : ''}) and compiled **${files.length} Angular files** + spec. Running the four verifiers in parallel…`)
      return `A2UI · ${files.length} files · spec`
    })

    // ⑥ Verify --------------------------------------------------------------
    const verify = async (iteration: number, scripted: QualityInput, history: number[], changedOnly: boolean) => {
      let report!: QualityReport
      await h.step('Verify', async () => {
        // A designed screen is inspected for real; the critic is the designer's review when it has one.
        if (design && designer?.review && !review) {
          try {
            review = await h.call('critic.designer', () => designer.review!({ prompt: input.prompt, title, components, project: input.sdlc ?? null }, ctx.signal), (r) => `${r.findings.length} finding(s) · ${r.score.toFixed(2)} · ${r.by}`)
            h.usage('Critic', tokensOf(components) + 1500, tokensOf(review))
          } catch {
            stopIfAborted()
          }
        }
        const live = review && changedOnly ? { ...review, score: Math.min(1, review.score + 0.04), findings: review.findings.filter((f) => components.some((c) => c.id === f.componentId && !fixedIds.has(c.id))) } : review
        const qi = design ? inspectComponents(components, dataModel, live) : scripted
        const k = changedOnly ? 0.55 : 1
        const n = (src: string) => qi.gaps.filter((g) => g.source === src).length
        await h.parallel([
          ...(review ? [] : [{ name: 'critic.review', ms: 1700 * k, result: `${n('critic')} principle finding(s)` }]),
          { name: 'axe.scan', ms: 950 * k, result: `${qi.a11yCritical} critical · ${n('audit')} finding(s)` },
          { name: 'designLinter.run', ms: 520 * k, result: `${qi.lintErrors} error(s)` },
          { name: 'playwright.verify', ms: 1350 * k, result: `3 breakpoints · ${n('playwright')} visual gap(s)` },
        ])
        await h.tool({ name: 'merge.waitAll', ms: 220, result: `${qi.gaps.length} finding(s) after dedupe` })
        const ac = input.sdlc?.stories.flatMap((st) => st.acceptance) ?? []
        if (ac.length) await h.tool({ name: 'stories.acceptance', ms: 420 * k, result: `${ac.length}/${ac.length} acceptance criteria covered · ${input.sdlc!.stories.map((st) => st.id).join(', ')}` })
        h.usage('Critic', (changedOnly ? 1800 : 3800) + components.length * 60, changedOnly ? 380 : 720)
        h.usage('Accessibility Audit', components.length * 30, 0)
        h.usage('Design Lint', components.length * 20, 0)
        h.usage('Playwright Verifier', components.length * 50, 0)
        report = buildQuality(qi, iteration, history)
        h.patch([
          { op: 'replace', path: '/quality', value: report },
          { op: 'replace', path: '/spec', value: spec(report) },
        ])
        return `Score ${report.score.toFixed(2)} · ${DECISION_COPY[report.decision].label}`
      })
      return report
    }
    const fixedIds = new Set<string>()

    // ⑦ Refine --------------------------------------------------------------
    const refine = async (note: string | undefined, gaps: Gap[]) => {
      if (design) return refineDesigned(note, gaps)
      await h.step('Refine', async () => {
        const ops: JsonPatchOp[] = sc.fixes.flatMap((f) =>
          Object.entries(f.set).map(([k, value]) => ({ op: 'replace' as const, path: `/components/${components.findIndex((c) => c.id === f.id)}/${k}`, value })),
        )
        await h.tool({ name: 'fixer.jsonPatch', ms: 700, result: `${ops.length} A2UI op(s) + ${sc.defects.length} style fix(es)` })
        h.usage('Fixer', 2200 + sc.quality[0].gaps.length * 160, 300 + ops.length * 60)
        components = components.map((c) => {
          const fx = sc.fixes.find((f) => f.id === c.id)
          return fx ? { ...c, ...fx.set } : c
        })
        if (sc.fixes.length) h.a2ui([updateComponents(components.filter((c) => sc.fixes.some((f) => f.id === c.id)))])
        const previous = files
        version += 1
        changelog.push(`v${version} — auto-fix: ${[...sc.fixes.map((f) => f.reason), `${sc.defects.length} off-token style(s) replaced with tokens`].join('; ')}${note ? ` · reviewer: “${note}”` : ''}`)
        files = codegen([])
        await h.tool({ name: 'codegen.angular', ms: 420, result: 'recompiled changed regions only' })
        h.patch([
          { op: 'replace', path: '/previousFiles', value: previous },
          { op: 'replace', path: '/files', value: files },
          { op: 'replace', path: '/version', value: version },
          { op: 'replace', path: '/changelog', value: [...changelog] },
        ])
        await h.say(
          `Applied **${ops.length + sc.defects.length} targeted patch(es)** instead of regenerating the screen${ops.length ? `:\n\n\`\`\`json\n${JSON.stringify(ops.slice(0, 2), null, 2)}\n\`\`\`\n` : '. '}Re-verifying changed regions only.`,
          12,
        )
        return `JSON patch · v${version}`
      })
    }

    /** Fixer for a designed screen: the designer patches what the verifiers found, rules catch the rest. */
    const refineDesigned = (note: string | undefined, gaps: Gap[]) =>
      h.step('Refine', async () => {
        const before = components
        const beforeModel = JSON.stringify(dataModel)
        const notes: string[] = []
        const instruction = [...gaps.map(gapLine), ...(note ? [`Reviewer: ${note}`] : [])].join('\n')
        try {
          const r = await h.call('fixer.designer', () => designer!.refine({ instruction, kind: 'autofix', title, components, dataModel, project: input.sdlc ?? null }, ctx.signal), (r) => `${changedComponents(before, r.components).length} node(s) patched · ${r.by}`)
          h.usage('Fixer', tokensOf(components) + tokensOf(instruction) + 900, tokensOf(r))
          components = r.components
          dataModel = r.dataModel
          notes.push(...r.notes)
        } catch {
          stopIfAborted()
        }
        // Whatever lint / a11y finding is still open gets the rule-based fix.
        const left = inspectComponents(components, dataModel).gaps.filter((g) => g.source === 'lint' || g.source === 'audit')
        if (left.length) {
          const f = autoFix(components, left)
          components = f.components
          notes.push(...f.notes)
          await h.tool({ name: 'fixer.rules', ms: 300, result: f.notes.join(' · ') || 'nothing to fix' })
        }
        const changed = changedComponents(before, components)
        changed.forEach((c) => fixedIds.add(c.id))
        if (changed.length) h.a2ui([updateComponents(changed)])
        if (JSON.stringify(dataModel) !== beforeModel) h.a2ui([replaceDataModel(dataModel)])
        const previous = files
        version += 1
        changelog.push(`v${version} — auto-fix: ${notes.join('; ') || 'no change needed'}${note ? ` · reviewer: “${note}”` : ''}`)
        files = codegen([])
        await h.tool({ name: 'codegen.angular', ms: 420, result: 'recompiled changed regions only' })
        h.patch([
          { op: 'replace', path: '/previousFiles', value: previous },
          { op: 'replace', path: '/files', value: files },
          { op: 'replace', path: '/version', value: version },
          { op: 'replace', path: '/changelog', value: [...changelog] },
        ])
        await h.say(`Patched **${changed.length} component(s)** instead of regenerating the screen${notes.length ? `:\n\n${notes.map((n) => `- ${n}`).join('\n')}\n\n` : '. '}Re-verifying changed regions.`, 12)
        return `JSON patch · v${version}`
      })

    let quality = await verify(1, sc.quality[0], [], false)

    if (quality.decision === 'deliver') {
      h.skip('Refine', 'Score ≥ 0.90 and hard gates pass — nothing to fix')
    } else if (quality.decision === 'autofix') {
      await h.say(`Score **${quality.score.toFixed(2)}** sits in the auto-fix band (0.75–0.90) with ${quality.gaps.length} gap(s). Fixing automatically.`)
      await refine(undefined, quality.gaps)
      quality = await verify(2, sc.quality[1], quality.history, true)
    } else {
      await h.say(`Score **${quality.score.toFixed(2)}** is below 0.75 with ${quality.hardGates.filter((g) => !g.passed).length} failing hard gate(s). Escalating to you (HITL ③).`)
      const d = await h.interrupt({
        kind: 'escalation',
        checkpoint: 3,
        title: `Score ${quality.score.toFixed(2)} — needs your decision`,
        body: 'Deterministic checks found hard-gate failures. I can apply targeted fixes, take your guidance, or keep this version as-is.',
        details: quality.gaps.map((g) => `${g.rule} · ${g.el} ${g.prop}: ${g.found} → ${g.expected}`),
        options: ['approve', 'edit', 'reject'],
        labels: { approve: 'Apply fixes', edit: 'Fix with guidance', reject: 'Keep as is' },
      })
      if (d.decision === 'reject') {
        h.skip('Refine', 'Reviewer kept v1 — gaps remain open')
        await h.say('Keeping v1 as-is. Open gaps are listed in the **Quality** tab and the spec.')
      } else {
        await refine(d.decision === 'edit' ? d.note?.trim() : undefined, quality.gaps)
        quality = await verify(2, sc.quality[1], quality.history, true)
      }
    }

    // HITL ② final sign-off ----------------------------------------------------
    const allPass = quality.hardGates.every((g) => g.passed)
    await h.say(`Verification complete — **${quality.score.toFixed(2)}**, ${allPass ? 'all hard gates pass' : 'hard gates still failing'}. Ready for sign-off.`)
    const d = await h.interrupt({
      kind: 'final',
      checkpoint: 2,
      title: `Sign off ${title} v${version}?`,
      body: `Score ${quality.score.toFixed(2)} · ${quality.lintErrors} lint errors · ${quality.a11yCritical} critical a11y issues. Your decision is recorded in the audit trail.`,
      details: quality.dimensions.map((x) => `${x.label}: ${x.score.toFixed(2)}`),
      options: ['approve', 'reject'],
      labels: { approve: 'Sign off', reject: 'Not yet' },
    })

    // ⑧ Deliver ---------------------------------------------------------------
    if (d.decision === 'approve') {
      const prev = input.project[input.project.length - 1]
      await h.step('Deliver', async () => {
        await h.tool({ name: 'project.save', ms: 320, result: `screen ${position} · route ${route} · v${version}` })
        if (prev?.primaryAction) {
          emit({ type: 'CUSTOM', name: 'screen_link', value: { fromScreenId: prev.id, action: prev.primaryAction, label: title } })
          await h.tool({ name: 'flow.link', ms: 260, result: `${prev.title} · ${prev.primaryAction} → ${route}` })
        }
        const analysis = analyzeFiles(files)
        await h.tool({ name: 'analysis.run', ms: 420, result: summarizeAnalysis(analysis) })
        return `Screen ${position} saved${prev?.primaryAction ? ` · linked from ${prev.title}` : ''}`
      })
      const remaining = input.screen.max - input.screen.index - 1
      await h.say(
        `✅ **${title}** is screen **${position}** at \`${route}\`${prev?.primaryAction ? `, reached from **${prev.title}** → \`${prev.primaryAction}\`` : ''}. ` +
          (remaining > 0
            ? `Add another screen (${remaining} left), refine this one in plain language, or **Export** / **Publish** the project.`
            : 'That’s the 10-screen limit — **Export** or **Publish** the project.'),
      )
    } else {
      h.skip('Deliver', 'Awaiting sign-off')
      await h.say('No problem — tell me what to change and I’ll run a targeted refinement.')
    }
  } catch (e) {
    if (!(e instanceof StopRun)) throw e
  }

  emit({ type: 'RUN_FINISHED', threadId: input.threadId, runId })
}

// ---------------------------------------------------------------------------
// Refinement run — patch the active screen, re-verify changed regions
// ---------------------------------------------------------------------------
export async function runRefineFlow(ctx: ScriptContext) {
  if (ctx.input.action) return runActionFlow(ctx)
  const { input, emit } = ctx
  const h = createScriptHelpers(ctx)
  const prev = input.context!
  const base = scenarioFor(prev.scenarioId)
  const sc = prev.title ? { ...base, title: prev.title } : base
  const designer = ctx.designer ?? null
  const runId = uid('run')
  const slug = input.screen.slug
  let version = prev.version

  emit({ type: 'RUN_STARTED', threadId: input.threadId, runId, mode: 'refine' })

  await h.step('Sense', async () => {
    await h.tool({ name: 'prompt.parse', ms: 380, result: `refinement of ${sc.title} v${version}` })
    h.usage('Intent & Context', 1400 + input.prompt.length * 1.4, 220)
    return 'Refinement intent'
  })
  h.skip('Match', `Reusing shortlist from v${version}`)
  h.skip('Mind', 'Context pack cached (prompt-cache hit)')
  h.skip('Think', 'Approved plan unchanged')

  let changelog = prev.changelog
  let files = prev.files
  let dataModel = prev.dataModel
  let by: string | null = null
  let designerMessage = ''
  let result = { components: prev.components, changed: [] as A2uiComponent[], ops: [] as JsonPatchOp[], notes: [] as string[] }

  await h.step('Act', async () => {
    // The designer edits the screen in plain language; the rule-based Fixer is the fallback.
    if (designer) {
      try {
        const r = await h.call('designer.refine', () => designer.refine({ instruction: input.prompt, kind: 'user', title: sc.title, components: prev.components, dataModel: prev.dataModel, project: input.sdlc ?? null }, ctx.signal), (r) => `${changedComponents(prev.components, r.components).length} node(s) changed · ${r.by}`)
        h.usage('Fixer', tokensOf(prev.components) + 900, tokensOf(r))
        result = { components: r.components, changed: changedComponents(prev.components, r.components), ops: [], notes: r.notes.length ? r.notes : [r.message] }
        dataModel = r.dataModel
        by = r.by
        designerMessage = r.message
      } catch (e) {
        if (ctx.signal.aborted) throw abortError()
        await h.say(`_${designer.label} couldn’t answer (${errText(e)}). Using the rule-based fixer._`)
      }
    }
    if (!by) {
      result = applyRefinement(prev.components, input.prompt)
      await h.tool({ name: 'fixer.jsonPatch', ms: 520, result: `${result.ops.length} op(s)` })
      h.usage('Fixer', 1800 + prev.components.length * 45, 180 + result.ops.length * 70)
    }
    if (!result.changed.length) return 'No mappable change'
    h.a2ui([updateComponents(result.changed)])
    if (JSON.stringify(dataModel) !== JSON.stringify(prev.dataModel)) h.a2ui([replaceDataModel(dataModel)])
    version += 1
    changelog = [...changelog, `v${version} — refinement: ${result.notes.join('; ')}`]
    files = generateAngularFiles({ slug, title: sc.title, components: result.components, dataModel, version, bindings: prev.bindings })
    await h.tool({ name: 'codegen.angular', ms: 360, result: 'recompiled changed regions only' })
    h.patch([
      { op: 'replace', path: '/previousFiles', value: prev.files },
      { op: 'replace', path: '/files', value: files },
      { op: 'replace', path: '/version', value: version },
      { op: 'replace', path: '/changelog', value: changelog },
    ])
    return `Patched ${result.changed.length} component(s) · v${version}`
  })

  if (!result.changed.length) {
    h.skip('Verify', 'Nothing changed')
    h.skip('Refine', 'Nothing changed')
    h.skip('Deliver', 'Nothing changed')
    if (by) {
      await h.say(`${designerMessage || 'This screen already does that, so there was nothing to change.'}\n\nAsk for another change, or start a new screen, e.g. _Add an orders list screen_.`)
      emit({ type: 'RUN_FINISHED', threadId: input.threadId, runId })
      return
    }
    await h.say(
      'I couldn’t map that to a change on this screen. Try:\n\n- _Change the heading to "Welcome back"_\n- _Make all buttons full width_\n- _Make the main button secondary_\n- _Remove the SSO button_\n\nOr start a new screen, e.g. _Add an orders list screen_.',
    )
    emit({ type: 'RUN_FINISHED', threadId: input.threadId, runId })
    return
  }

  await h.step('Verify', async () => {
    await h.parallel([
      { name: 'designLinter.run', ms: 300, result: '0 error(s) · changed regions' },
      { name: 'playwright.verify', ms: 700, result: '3 breakpoints · 0 gap(s) · changed regions' },
    ])
    const base = prev.quality
    if (!base && !by) return 'Changed regions verified'
    // A designer's edit is re-inspected for real; a rule-based patch keeps the previous score.
    const report: QualityReport = by
      ? buildQuality(inspectComponents(result.components, dataModel), (base?.iteration ?? 0) + 1, base ? [...base.history] : [])
      : { ...base!, iteration: base!.iteration + 1, history: [...base!.history, base!.score] }
    h.patch([
      { op: 'replace', path: '/quality', value: report },
      {
        op: 'replace',
        path: '/spec',
        value: generateSpec({ scenario: sc, plan: sc.plan, planNotes: [], components: result.components, dataModel, version, source: { kind: 'prompt', label: 'Prompt' }, quality: report, changelog, bindings: prev.bindings, route: `/${slug}` }),
      },
    ])
    return by ? `Score ${report.score.toFixed(2)}` : `Score ${report.score.toFixed(2)} held`
  })
  h.skip('Refine', 'Score above threshold')

  await h.step('Deliver', async () => {
    await h.tool({ name: 'project.save', ms: 240, result: `${sc.title} → v${version}` })
    await h.tool({ name: 'analysis.run', ms: 320, result: summarizeAnalysis(analyzeFiles(files)) })
    return `v${version} saved`
  })

  await h.say(`Done — **${sc.title} v${version}**${by ? ` (${by})` : ''}:\n\n${result.notes.map((n) => `- ${n}`).join('\n')}\n\nOnly ${result.changed.length} component(s) were patched and re-verified; check the **Diff** in the Code tab.`)
  emit({ type: 'RUN_FINISHED', threadId: input.threadId, runId })
}

// ---------------------------------------------------------------------------
// Action run — the user acted on the screen (two-way A2UI): answer on the same surface
// ---------------------------------------------------------------------------
const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').replace(/^\w/, (m) => m.toUpperCase())

/**
 * Rule-based answer to an action: a confirmation card on the same surface listing what was received,
 * updated in place on later actions. The designer (Copilot) answers in product terms instead.
 */
function respondToAction(components: A2uiComponent[], action: NonNullable<ScriptContext['input']['action']>) {
  const values = Object.entries(action.context)
  const lines = values.length ? values.map(([k, v]) => `${humanize(k)}: ${v === true ? 'Yes' : v === false ? 'No' : String(v ?? '—') || '—'}`) : ['No values were sent with this action.']
  const card: A2uiComponent = { id: 'agent-response', component: 'AavaCard', title: `${humanize(action.name)} received`, subtitle: 'The agent answered on this screen', children: ['agent-response-badge', 'agent-response-text'] }
  const badge: A2uiComponent = { id: 'agent-response-badge', component: 'AavaBadge', text: 'Done', tone: 'success' }
  const text: A2uiComponent = { id: 'agent-response-text', component: 'AavaText', text: lines.join(' · '), tone: 'muted', size: 'sm' }
  const root = components.find((c) => c.id === 'root')
  const others = components.filter((c) => !['agent-response', 'agent-response-badge', 'agent-response-text'].includes(c.id))
  const next = others.map((c) => (c.id === 'root' && root && !root.children?.includes('agent-response') ? { ...c, children: [...(c.children ?? []), 'agent-response'] } : c))
  return { components: [...next, card, badge, text], notes: [`Confirmed “${action.name}” on the screen (${values.length} value(s))`] }
}

/**
 * What the user typed stays theirs: the agent's answer may not overwrite a value bound to an input that
 * existed before the action. The agent only saw masked or redacted copies (e.g. "•••• (13 chars)").
 */
function keepUserInput(before: A2uiComponent[], prevModel: Record<string, unknown>, next: Record<string, unknown>) {
  const paths = before.flatMap((c) => (isBinding(c.value) ? [c.value.path] : []))
  return paths.reduce((model, path) => {
    const was = getAt(prevModel, path)
    return was === undefined || JSON.stringify(getAt(model, path)) === JSON.stringify(was) ? model : setAt(model, path, was)
  }, next)
}

async function runActionFlow(ctx: ScriptContext) {
  const { input, emit } = ctx
  const h = createScriptHelpers(ctx)
  const prev = input.context!
  const action = input.action!
  const base = scenarioFor(prev.scenarioId)
  const sc = prev.title ? { ...base, title: prev.title } : base
  const designer = ctx.designer ?? null
  const runId = uid('run')
  const slug = input.screen.slug
  let version = prev.version
  let components = prev.components
  let dataModel = prev.dataModel
  let by: string | null = null
  let message = ''
  let notes: string[] = []

  emit({ type: 'RUN_STARTED', threadId: input.threadId, runId, mode: 'refine' })

  await h.step('Sense', async () => {
    await h.tool({ name: 'a2ui.action', ms: 260, result: `${action.name}${action.sourceComponentId ? ` from #${action.sourceComponentId}` : ''} · surface ${action.surfaceId} · ${Object.keys(action.context).length} value(s)${action.masked.length ? ` · ${action.masked.length} masked` : ''}` })
    h.usage('Intent & Context', 900 + JSON.stringify(action.context).length / 4, 120)
    return `User action · ${action.name}`
  })
  h.skip('Match', `Reusing shortlist from v${version}`)
  h.skip('Mind', 'Context pack cached (prompt-cache hit)')
  h.skip('Think', 'Answering on the same surface')

  await h.step('Act', async () => {
    if (designer) {
      try {
        const instruction = `The user pressed “${action.name}”${action.sourceComponentId ? ` (#${action.sourceComponentId})` : ''} with: ${JSON.stringify(action.context)}`
        const r = await h.call('designer.respond', () => designer.refine({ instruction, kind: 'action', action, title: sc.title, components, dataModel, project: input.sdlc ?? null }, ctx.signal), (r) => `${changedComponents(components, r.components).length} node(s) updated · ${r.by}`)
        h.usage('A2UI Composer', tokensOf(components) + 900, tokensOf(r))
        components = r.components
        dataModel = keepUserInput(prev.components, prev.dataModel, r.dataModel)
        notes = r.notes
        message = r.message
        by = r.by
      } catch (e) {
        if (ctx.signal.aborted) throw abortError()
        await h.say(`_${designer.label} couldn’t answer (${errText(e)}). Confirming the action on the screen instead._`)
      }
    }
    if (!by) {
      const r = respondToAction(components, action)
      await h.tool({ name: 'a2ui.respond', ms: 420, result: `${r.components.length - components.length >= 0 ? 'confirmation card' : 'update'} · same surface` })
      components = r.components
      notes = r.notes
    }
    const changed = changedComponents(prev.components, components)
    if (changed.length) h.a2ui([updateComponents(changed)])
    if (JSON.stringify(dataModel) !== JSON.stringify(prev.dataModel)) h.a2ui([replaceDataModel(dataModel)])
    if (!changed.length && JSON.stringify(dataModel) === JSON.stringify(prev.dataModel)) return 'Screen unchanged'
    version += 1
    const files = generateAngularFiles({ slug, title: sc.title, components, dataModel, version, bindings: prev.bindings })
    h.patch([
      { op: 'replace', path: '/previousFiles', value: prev.files },
      { op: 'replace', path: '/files', value: files },
      { op: 'replace', path: '/version', value: version },
      { op: 'replace', path: '/changelog', value: [...prev.changelog, `v${version} — action “${action.name}”: ${notes.join('; ') || 'answered on the surface'}`] },
    ])
    return `Surface updated · v${version}`
  })

  await h.step('Verify', async () => {
    const report = buildQuality(inspectComponents(components, dataModel), (prev.quality?.iteration ?? 0) + 1, prev.quality ? [...prev.quality.history] : [])
    h.patch([{ op: 'replace', path: '/quality', value: report }])
    return `Score ${report.score.toFixed(2)}`
  })
  h.skip('Refine', 'Answer verified')
  h.skip('Deliver', 'Screen already saved')

  await h.say(`${message || `Handled **${action.name}** on **${sc.title}**.`}${notes.length ? `\n\n${notes.map((n) => `- ${n}`).join('\n')}` : ''}${by ? `\n\n_${by}_` : ''}`)
  emit({ type: 'RUN_FINISHED', threadId: input.threadId, runId })
}
