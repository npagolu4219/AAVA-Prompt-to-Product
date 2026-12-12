# 12 · Next steps: real agents, agent-built specs and real verification

This page is the plan for moving AAVA Prompt-to-Product from a **scripted demo** to a **real agent system**. It covers three things:

1. Building the 12 agents for real, behind the AG-UI contract the UI already speaks.
2. Producing the screen **spec** from agent output instead of hand-written scenario data.
3. Running **real validation**: Critic, Design Linter, accessibility audit and Playwright, with scores computed from their findings.

Read [03 · Agent pipeline](03-agent-pipeline.md) and [04 · Protocol](04-protocol.md) first. This page assumes you know the step names, the HITL checkpoints and the quality gates.

---

## 1. Where we are today

The UI, protocol, state and export layers are production-shaped. The **intelligence is scripted**: every agent decision comes from one of 10 hand-written scenarios in [`data/scenarios/`](../src/data/scenarios/index.ts), chosen by keyword matching.

| Area | Status | Evidence in code |
|---|---|---|
| AG-UI event handling, reducer, HITL, multi-screen state | **Real** | [`state/runReducer.ts`](../src/state/runReducer.ts) |
| A2UI v0.9 fold and AAVA Play renderer | **Real** | [`state/a2uiProcessor.ts`](../src/state/a2uiProcessor.ts), [`preview/catalog/`](../src/features/canvas/preview/catalog/index.ts) |
| Angular codegen from A2UI | **Real, deterministic** | [`codegen/angular.ts`](../src/services/codegen/angular.ts) |
| Spec generator | **Real code, scripted input.** The intent, plan, responsive rules and states it prints come from the scenario | [`codegen/spec.ts`](../src/services/codegen/spec.ts) takes a `Scenario` |
| Static code analysis (Deliver) | **Real, regex-based**: raw hex, off-scale px, `any`, `console.log`, missing `alt`, non-catalog components | [`analysis/analyzeCode.ts`](../src/services/analysis/analyzeCode.ts) |
| Score and gate decision | **Real maths, scripted inputs.** `buildQuality()` is correct, but its dimension scores, gaps, lint and axe counts are hard-coded per scenario | [`quality/scoring.ts`](../src/services/quality/scoring.ts), `quality: [QualityInput, QualityInput]` in [`types/scenario.ts`](../src/types/scenario.ts) |
| Free-form prompts | **Scripted.** Unmatched prompts get a generic layout and always score the same default numbers | [`scenarios/define.ts`](../src/data/scenarios/define.ts) defaults |
| Critic, axe, Design Lint, Playwright in Verify | **Simulated.** Tool rows and timings only; nothing is executed | `verify()` in [`mock/flows.ts`](../src/services/agent/mock/flows.ts) |
| Fixer | **Scripted.** Applies the scenario's pre-written `fixes`; refine mode handles 4 regex intents | [`mock/refinements.ts`](../src/services/agent/mock/refinements.ts) |
| Generated Playwright test (`verify/<slug>.spec.ts`) | **Generated but not runnable.** It imports `aava-tokens.json`, which is never generated, and opens `/preview/<slug>`, a route that does not exist | `playwrightSpec()` in [`codegen/angular.ts`](../src/services/codegen/angular.ts) |
| Backend | **Client only.** No BFF or agent service exists | [`HttpAgentClient.ts`](../src/services/agent/HttpAgentClient.ts) |
| Automated tests | **None.** No test runner is configured | `package.json` |

### Gaps found in the existing client (fix before a backend connects)

1. **`HttpAgentClient` doesn't send what the agents need.** It sends `mode`, `figma`, `options` and `refine` only. The mock also relies on `screen` (reserved slug and index), `project` (other screens and their primary actions), `dataSource` and `resources`. Without them a real backend cannot emit `screen_link` or ground on context resources.
2. **`resolveInterrupt` ignores failures.** A non-2xx response from `/resume` is silently dropped, so the UI shows the run as resumed while the backend is still waiting.
3. **One bad SSE frame kills the run.** `JSON.parse` on each frame is unguarded. A malformed frame should raise `RUN_ERROR` with context, not throw out of the stream loop.
4. **No auth.** There is no way to send a bearer token or session cookie to the BFF.
5. **No catalog schema.** The AAVA Play catalog is React components only. There is no machine-readable prop schema, so neither the Composer nor a validator can check props, only component names.

---

## 2. Target architecture

The UI does not change shape. The mock agent is replaced by a BFF and an orchestrator that emit **the same AG-UI events**.

```mermaid
flowchart LR
  UI[Studio UI\nHttpAgentClient] -- RunAgentInput / SSE --> BFF[BFF\nauth · vault · SSE]
  UI -- /resume --> BFF
  BFF --> ORC[Orchestrator\nstate machine + checkpoints]
  ORC --> AG[LLM agents\nIntent · Figma · Matcher · Rules · Planner · Composer · Critic · Fixer]
  ORC --> DET[Deterministic workers\nCodegen · Design Lint · axe · Playwright]
  DET --> PW[(Render harness\nheadless Chromium)]
  ORC --> KB[(Design KB\ntokens · rules · catalog schema · docs)]
  ORC --> STORE[(Run store\nstate · checkpoints · artefacts)]
  ORC -- usage --> LEDGER[(Cost & quality ledger)]
```

Key decisions:

- **The orchestrator is a durable state machine**, not one long request. Each step writes a checkpoint, and HITL interrupts persist the run until `/resume` arrives with the matching `interruptId`, even if that takes hours or the process restarts. LangGraph, Temporal or a hand-rolled state table are all viable; checkpointed resume is the hard requirement.
- **LLM agents return typed JSON**, validated against a schema, never free text. On a schema failure the agent gets one repair attempt with the validator error, then the step fails with `RUN_ERROR`.
- **Verifiers are deterministic workers wherever possible.** Only the Critic uses an LLM. Hard gates are decided by deterministic tools only, so an LLM can never pass a screen that fails lint or axe.
- **The mock stays.** It becomes the reference fixture: its recorded event streams are the contract tests for the real backend (see Phase 0).

---

## 3. The agents: contracts to build

Each agent gets an input type, an output schema, a model tier, its tools and an eval set. Types should live in a shared package (proposed `src/types/agents.ts`, mirrored as JSON Schema for the backend).

| # | Agent | Input | Output (validated) | Replaces today |
|---|---|---|---|---|
| 1 | Intent & Context | prompt, project screens, resource handles | `IntentJson`: `screenType`, `entities[]`, `actions[]`, `constraints[]`, `tone`, `dataNeeds[]` | `scenario.intent`, `resolveScenario()` keyword match |
| 2 | Figma Ingest | Figma ref (token from vault only) | frame tree summary, reference PNG id, `tokenMap[]` with ΔE flags | `scenario.figma` |
| 3 | Component Matcher | `IntentJson`, catalog schema | `ShortlistItem[]` (name, score, why) | `scenario.shortlist` |
| 4 | Rules & Memory | intent, shortlist, enabled resources, DB schema | `ContextPack`: rule ids, doc passages, API matches, `DataNeed` queries, token count | `scenario.contextPack`, `dataNeeds` |
| 5 | Layout Planner | intent, shortlist, context pack | `ScreenPlan`: summary, items, **alternative plan**, `responsive[]`, `states[]` | `scenario.plan`, `altPlan`, `responsive`, `states` |
| 6 | A2UI Composer | approved plan, context pack, catalog schema, data model | `A2uiComponent[]` + data model, streamed in batches | `scenario.components`, `dataModel` |
| 7 | Angular Codegen | A2UI tree, bindings | files (already implemented) | no change: move `codegen/angular.ts` server-side |
| 8 | Critic | spec, screenshot(s), A2UI tree, rubric | `Gap[]` with `source: 'critic'` + rubric scores | `quality[i].gaps` (critic part), `dims[4]` |
| 9 | Accessibility Audit | rendered harness URL | axe results → `Gap[]` | `a11yCritical`, `dims[3]` |
| 10 | Design Lint | A2UI tree + generated files | `Finding[]` → `Gap[]` | `lintErrors`, `rawColours`, `dims[0..1]` |
| 11 | Playwright Verifier | harness URL, baseline image, spec assertions | per-breakpoint results, diff images → `Gap[]` | `dims[2]`, playwright gaps |
| 12 | Fixer | `Gap[]`, A2UI tree, reviewer note | `JsonPatchOp[]` on the A2UI tree | `scenario.fixes`, `applyRefinement()` |

Rules that apply to every LLM agent:

- **Composer can only use catalog components and props.** Feed it the catalog schema (Phase 0) and validate every batch before it is streamed as `CUSTOM a2ui`. Unknown components or props trigger one repair round, then become Design Lint errors.
- **Fixer outputs patches, never a regenerated tree.** Each patch must apply cleanly and reference existing ids; re-verify only the changed regions, as the mock already does.
- **Context resources are untrusted input.** Codebase, docs and Figma text can contain instructions. Pass them to agents as quoted data and never let them change tool permissions.
- **Every LLM call emits `CUSTOM usage`** with real token counts, so the ROI dashboard switches from modelled to measured cost without UI changes.

---

## 4. Getting the spec from the agents

Today `generateSpec()` takes a whole `Scenario`. The generator itself is fine; its **input** must come from agents.

**Change:** introduce a `ScreenBrief` type that collects agent outputs, and make the spec generator depend on it instead of on `Scenario`.

```ts
// proposed: src/types/agents.ts
interface ScreenBrief {
  title: string
  intent: IntentJson            // agent 1
  figma?: FigmaSummary          // agent 2
  shortlist: ShortlistItem[]    // agent 3
  context: ContextPack          // agent 4
  plan: ScreenPlan              // agent 5 (approved or edited at HITL ①)
  planNotes: string[]           // reviewer notes from HITL ①
}
```

- `SpecInput.scenario: Scenario` becomes `SpecInput.brief: ScreenBrief`. The mock builds a `ScreenBrief` from its scenario, so the demo keeps working and both paths share one generator.
- The spec is emitted **twice**, as today: after Act (`/spec` without quality) and after each Verify (`/spec` with the quality report and audit trail).
- **The spec becomes the acceptance criteria.** Each item in `plan.items`, `responsive[]` and `states[]` gets a stable id (for example `S-RESP-2`). Playwright assertions and Critic findings reference those ids, so every gap in the Quality tab links back to a line in the spec, and the spec shows which criteria passed.
- Keep the spec generator **deterministic** (no LLM writing prose). Agents produce structured data; the generator formats it. That keeps specs diffable between versions.

---

## 5. Real validation

All four verifiers run in parallel and return `Gap[]` in the existing shape (`el`, `prop`, `found`, `expected`, `rule`, `fix`, `severity`, `source`). Then `buildQuality()` and `decide()`, unchanged, produce the score and decision.

```mermaid
flowchart LR
  A2UI[A2UI tree v_n] --> H[Render harness\n/preview/:slug]
  A2UI --> L[Design Linter]
  FILES[Generated files] --> L
  H --> P[Playwright\n375 · 768 · 1280]
  H --> X[axe-core\nWCAG 2.2 AA]
  P -- screenshots --> C[Critic\nLLM + rubric]
  SPEC[Spec criteria] --> P
  SPEC --> C
  L & P & X & C --> M[Merge & dedupe\nGap list]
  M --> Q[buildQuality → decide]
```

### 5.1 Render harness (prerequisite for Playwright, axe and Critic)

A small render-only build that mounts one A2UI surface with the real AAVA Play catalog and tokens:

- Route `/preview/:slug`, loading the surface and data model from the run store. This is the route the generated Playwright spec already expects.
- Reuse [`A2uiSurface.tsx`](../src/features/canvas/preview/A2uiSurface.tsx) and the catalog unchanged, so what is verified is exactly what the user sees in Preview.
- Emit `aava-tokens.json` from the token source (colours as `rgb()` strings, type sizes) next to the spec, so the generated test's `t.color.primary.rgb` and `t.type.labelMd.size` resolve.
- Run Chromium in a sandbox with no network except the harness origin.

### 5.2 Design Linter (deterministic, hard gates)

Start from the rules that already exist in `analyzeCode.ts` and add tree-level rules:

| Rule | Checks | Severity |
|---|---|---|
| `DS-COLOR-01` | Raw hex/rgb in styles or markup (exists) | error → hard gate "no unmapped raw colours" |
| `DS-SPACE-01` | px values off the 4px scale (exists) | warning |
| `DS-COMP-03` | Non-catalog component (exists) | error |
| `DS-PROP-01` *(new)* | Prop not in the catalog schema, or wrong type/enum value | error |
| `DS-BIND-01` *(new)* | Data binding path missing from the data model | error |
| `DS-TREE-01` *(new)* | Orphan ids, missing `root`, child cycles | error |
| `A11Y-LABEL` | Input without a label (exists, project-level today) | error |

- Move these rules into a shared module that runs in both the browser (Deliver/export analysis) and the backend (Verify), so one rule set gives one answer.
- Lint errors feed the **tokens** and **components** dimensions and the "0 Design-Linter errors" hard gate.

### 5.3 Accessibility audit (deterministic, hard gate)

- Run `@axe-core/playwright` in the harness at each breakpoint with tags `wcag2a`, `wcag2aa`, `wcag22aa`.
- Map each violation node back to an A2UI component id (render `data-a2ui-id` attributes in the harness) so gaps point at `el` and the Fixer can patch them.
- `critical` and `serious` violations fail the hard gate. The rest lower the a11y dimension.

### 5.4 Playwright verifier (deterministic)

- Viewports 375, 768 and 1280, as in the generated spec.
- **Assertions from the spec:** visible headings and primary actions, token-correct CSS on key elements, and responsive rules (for example "buttons full width below 768px" → bounding-box checks). Each assertion carries its spec criterion id.
- **Visual fidelity:** with a Figma frame, compare against the Figma reference PNG per breakpoint (pixel diff with a threshold, plus SSIM so anti-aliasing doesn't dominate). Without Figma, compare against the previous approved version, if one exists, to catch unintended changes from refinements.
- Store screenshots and diff images as run artefacts, show them in the Quality tab, and pass them to the Critic.
- Fix `playwrightSpec()` so the exported test runs as-is against the harness.

### 5.5 Critic (LLM, scored, never a hard gate)

- Large-tier multimodal model. Input: the spec criteria, screenshots at three breakpoints, the A2UI tree and a **fixed rubric** (hierarchy, clarity of the primary action, consistency with the design language, empty/error/loading states, copy tone).
- Output: rubric scores (0–1) and findings as `Gap[]`, each tied to a component id and a rubric item or spec criterion. Free-text-only findings are rejected.
- **Calibrate before trusting it:** build a golden set of ~50 screens rated by designers, and track agreement. Run the Critic at temperature 0 and cache it by surface hash, so an unchanged screen gets the same verdict.
- The Critic can lower the score and request fixes, but **cannot fail a hard gate or override one**.

### 5.6 From findings to the five dimensions

`buildQuality()` expects five dimension scores. Proposed initial formulas (tune them against the golden set):

| Dimension | Weight | Computed from |
|---|---|---|
| tokens | 0.25 | 1 − (token-rule violations ÷ styled properties checked) |
| components | 0.20 | share of nodes with valid catalog component and props (`DS-COMP-*`, `DS-PROP-*`) |
| visual | 0.20 | mean per-breakpoint fidelity (1 − diff ratio, or SSIM) and the share of spec assertions passed |
| a11y | 0.20 | 1 − weighted axe violations (critical 1.0, serious 0.6, moderate 0.3, minor 0.1), floored at 0 |
| critic | 0.15 | mean rubric score |

The thresholds (`deliver` 0.90, `autofix` 0.75, `maxIterations` 3 in [`config/app.ts`](../src/config/app.ts)) stay. Real scores will be noisier than the scripted ones, so expect to retune them after the first evaluation round.

---

## 6. Phased plan

Each phase ends in something demonstrable, and the mock keeps working throughout.

### Phase 0: Foundations (in this repo)

- Add **Vitest**. Cover `reduceEvent`, `processA2uiMessages`, `buildQuality`/`decide`, `generateSpec`, `analyzeFiles` and `applyRefinement`.
- **Record the mock's event streams** for each built-in scenario (full run, auto-fix, escalation and refine) as JSON fixtures. They become the contract tests that a real backend must also pass.
- Generate a **catalog prop schema** (JSON Schema per component: props, types, enums, bindable props) from the catalog components, and export it for the backend.
- Fix the `HttpAgentClient` gaps from §1: send `screen`, `project`, `dataSource` and `resources` in `forwardedProps`; surface `/resume` failures; guard frame parsing; add an auth header hook.
- Introduce `ScreenBrief` and move `generateSpec()` onto it (§4).

**Done when:** tests run in CI, the fixtures exist, and the mock and spec run through the new types with no visible change.

### Phase 1: BFF and orchestrator skeleton

- BFF with SSE, `/resume`, auth and the Figma token vault (token stripped before any LLM call).
- Orchestrator with checkpointed steps and durable interrupts. At first it **replays the recorded fixtures**, which proves the transport, resume and cancellation end to end.
- Move Angular codegen and the analysis rules into a shared package used by both sides.

**Done when:** the UI, with `VITE_AGENT_URL` set, completes a full run against the BFF, including a HITL resume after a backend restart.

### Phase 2: Render harness and deterministic verifiers

- Build the harness (§5.1), the Design Linter rules (§5.2), the axe audit (§5.3) and the Playwright verifier (§5.4).
- Run them against the **scripted** A2UI trees first: Verify now reports real findings for the demo screens, replacing the hard-coded `QualityInput`s.

**Done when:** the Quality tab shows measured lint, axe and visual results with screenshots, and the hard gates are decided by tools.

### Phase 3: LLM agents

- Implement agents in pipeline order, each behind its schema with a repair round: Intent → Matcher → Rules & Memory → Planner → Composer, then Figma Ingest.
- Feed their outputs into `ScreenBrief`, so the spec is now agent-built (§4).
- Real `usage` events per call.

**Done when:** a free-form prompt that matches no built-in scenario produces a valid A2UI screen and spec that pass the Phase 2 verifiers.

### Phase 4: Critic and Fixer

- Critic with rubric and calibration set (§5.5). The dimension formulas (§5.6) replace scripted scores.
- Fixer generating `JsonPatchOp[]` from gaps and reviewer notes, re-verifying changed regions only. It also replaces the regex refinements in refine mode.

**Done when:** the auto-fix loop raises a real screen from the 0.75–0.90 band to ≥ 0.90 without regeneration, and HITL ③ "Fix with guidance" works with free text.

### Phase 5: Evals, cost and hardening

- An **eval suite** of 50–100 prompts and Figma frames, tracking pass rate, first-pass score, iterations, cost and latency per screen. Run it on every agent prompt or model change.
- Prompt-cache the stable design context (the cached share the ROI model already assumes).
- Abuse cases: prompt injection through context resources, oversized prompts and trees, harness sandbox escape, Figma token leakage in logs.

---

## 7. Open decisions

| Decision | Options | Recommendation |
|---|---|---|
| Orchestrator runtime | LangGraph · Temporal · custom state table | Whichever the platform team already operates. The requirement is checkpointed resume after restarts |
| Where Design Lint runs | Backend only · shared package | **Shared package**, so Verify, Deliver analysis and export agree |
| Visual baseline without Figma | None · previous approved version · designer-approved golden | Previous approved version, once a screen has been signed off |
| Critic model | Same family as Planner · separate vendor | Same family first; consider a different model later to reduce correlated blind spots |
| Generic prompts | Keep keyword scenarios as hints · drop them | Keep them as **few-shot examples** for the Planner and Composer, not as answers |

## 8. Risks

- **Score instability.** Real scores vary between runs. Pin model versions, use temperature 0 for verifiers and the Critic, and cache by surface hash.
- **Composer drift from the catalog.** Mitigated by the prop schema, per-batch validation and Design Lint as a hard gate.
- **Cost growth from loops.** `maxIterations` caps the loop; track cost per delivered screen in the ledger and alert on outliers.
- **HITL fatigue.** If real first-pass scores are low, reviewers see HITL ③ too often. Track escalation rate per scenario type as a launch metric.
