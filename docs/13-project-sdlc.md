# 13 · Project SDLC

Projects give the Studio a lifecycle around it. Each project moves through seven phases. After each phase there is a gate that a person must approve. The Build phase runs the existing Prompt-to-Product pipeline, one screen at a time.

```mermaid
flowchart LR
  D[Discover] --> DF[Define] --> DS[Design] --> B[Build] --> T[Test] --> DP[Deploy] --> O[Operate]
  B -. each screen .-> S[(Studio: Sense → Deliver)]
```

| Phase | Answers | AAVA agents | What the page shows |
|---|---|---|---|
| Discover | Is this worth solving, and for whom? | Market Research, Competitive Analysis, Persona Manager | Problem, market size and trends, competitor table, personas |
| Define | What are we building, and how will we measure it? | Scope Definition, Goal & Metric Planner, PRD Generator, Epic & Story Generator | Vision, OKRs/KPIs, scope in/out, epics and stories with acceptance criteria, risks |
| Design | How will it work and look, and can we build it? | Journey Mapper, Feasibility Analyser, Layout Planner | Journey emotion map, screen inventory with live A2UI wireframes, feasibility, decisions |
| Build | Generate verified, on-brand screens and code | Intent & Context, Component Matcher, A2UI Composer, Codegen | Build board (Build / Refine / Sign off per screen), repo and commits, linked Studio chats |
| Test | Does it work, for everyone, every time? | Critic, Accessibility Audit, Design Lint, Playwright Verifier | Coverage, suites, quality score per screen, defects |
| Deploy | Ship it safely through every environment | Publish, Deploy Config, Release Notes | Dev → QA → Staging → Production with **Promote**, pipeline stages, releases |
| Operate | Is it healthy, used and delivering value? | Monitoring, Feedback Analyst, ROI Engine | Uptime, p95, error rate, NPS, Core Web Vitals, usage trend, incidents, feedback, link to ROI |

## Gates

Each phase has four exit criteria (`src/config/sdlc.ts`). Only the current phase's gate can be edited. When every item is ticked, **Approve & move to …** records who approved it, the date and an optional note, then moves the project to the next phase. The most recently approved phase can be **reopened**.

## Phase conversations

Every project page has a **{Phase} with AAVA** conversation above the phase's artefacts. Prompts there go to that phase's agents, not to the screen pipeline. Answers are an analysis written for that phase. What the agents produce fills in the phase page and ticks the gate criteria it satisfies. The human criteria stay for people to tick. **Undo** restores the page as it was before.

| Phase | Give it | The agents answer with, and fill in | Reads from |
|---|---|---|---|
| Discover | A problem statement | Problem framing (who, pain, impact, why now), market and trends, competitor table, personas, open questions. Follow-ups such as “add competitor X” or “focus on …” revise it. | Your brief |
| Define | Direction (MVP, timeline, must-haves) | Vision, OKRs and KPIs, scope in/out (MVP cut), epics and stories with acceptance criteria, risks (including timeline risk) | Discover: problem, personas |
| Design | Design guidance | Journey with emotion, one screen per pattern with every story mapped, feasibility estimate, decisions | Define: stories |
| Build | “Show the build plan” / “build the X screen” | A build plan and repo setup. “Build X” hands the screen to the **Studio**, which is the only place screens are generated. | Design: screens |
| Test | “Run the tests” / “re-run” | Test strategy from acceptance criteria, suite results, coverage, defects, quality per built screen | Design + Studio results |
| Deploy | Target (“deploy to Vercel”) | Environments, pipeline, release notes from epics, rollback plan | Define epics, Test |
| Operate | “How is it doing?” | Health, vitals, adoption, KPIs against targets, feedback themes, next-iteration backlog | Define goals, Discover personas |

Each phase's agents receive the whole project as earlier phases left it. Questions about existing artefacts are answered without changing anything.

**Where prompts go.** A new project's description is sent to the Discover agents as the first brief. On Home, when the selected project is outside Build, a switch under **Work in** chooses between **{Phase} agents** (the prompt goes to that phase's conversation) and **Studio · build screens** (a Studio chat grounded on the project). It follows the prompt as you type: screen and UI requests such as "Login screen with SSO" pick the Studio, everything else picks the phase. Click either side to override it. A Figma link, a project in Build and re-runs from History always go to the Studio.

**Agent backend.** The mock (`services/sdlc/phaseAgent.ts` + `knowledge.ts`) picks the closest domain pack (healthcare, finance, retail, logistics, education, HR, field service or generic) and adapts it to the user's words: who the users are, what they manage, what hurts. With `VITE_SDLC_AGENT_URL` set, the `PhaseAgentInput` and the mock's draft are POSTed to `{url}/sdlc`, which returns a `PhaseAgentResult` (`message`, `tools`, `patch`, `ticks`, `summary`, optional `action`). The bundled server in `server/` answers it with GitHub Copilot: see [14 · SDLC agents on Copilot](14-copilot-agents.md).

Agent artefacts are stored as per-phase overrides in `ProjectProgress.overrides` and merged over the seed, so every page, gate and later phase sees them.

## Project-specific conversations

A conversation belongs to a project, or to none (a standalone chat). The **run** records the link when it starts (`RunProvider.start(…, { projectId, screenId })`), so the link cannot be missed or attached to the wrong chat.

| Where you start | Project it belongs to |
|---|---|
| Project page → **Conversations** box (any phase) | That project. Always a new chat. |
| Build board / Design screen → **Build** or **Refine** | That project and that screen. Added to the project's open chat if there is one. |
| Home | The project picked in **Work in**. It defaults to the current project, the one you last opened. Pick *No project* for a standalone chat. |
| Studio composer (follow-ups, new screens, refines) | The chat's project. An empty chat uses the current project. |
| History or recent chats → open | The chat's own project, which also becomes the current project. |

Each run of a project chat sends `RunInput.sdlc` (`ProjectRunContext`) to the agents. The HTTP client forwards it as `forwardedProps.project`. It contains:
- the project name, domain, current phase and target stack;
- personas and KPIs;
- the design screen being built. This is either given explicitly or matched from the prompt's screen pattern; for example, "notifications inbox" matches the project's *Delivery updates* screen.
- that screen's stories, with their acceptance criteria.

The mock agent uses this context in three places. Sense calls `project.context` and opens with *Working in project …*, naming the screen, the story ids and the personas. Verify calls `stories.acceptance`.

When a project run ends:
- **Screen status:** the screen becomes *Built*, or *Signed off* if it was approved at sign-off. Draft or failed runs leave it unchanged.
- **Activity:** an *AAVA Studio built …* entry is added to the project's activity feed.
- **ROI:** the run is booked in the ledger under the project name, so ROI → project filter shows real runs.

The project also appears in these places:
- the Studio header chip, which links back to the Build phase;
- the nav's recent chats;
- History, with a project badge on each chat and a project filter;
- the project's *Conversations* and *Studio sessions* lists. These include the open chat before it is saved to History, which happens when the run settles.

- **Open ROI** on Operate opens the ROI dashboard filtered to the project.

## Data

| File | Contents |
|---|---|
| `src/types/sdlc.ts` | Phase, project and per-phase artefact types |
| `src/config/sdlc.ts` | `PHASES`: order, icon, question, agents and gate criteria |
| `src/data/projects.ts` | Five dummy projects, one per lifecycle stage (Define, Build, Test, Deploy, Operate), plus `blankProject()` |
| `src/app/providers/ProjectsProvider.tsx` | Seed projects plus user changes in `localStorage` key `aava-p2p.projects.v1` |
| `src/features/projects/` | Portfolio page, project page, phase views |

The seed data never changes. What the user does is stored on top of it as `ProjectProgress`: gate ticks, approvals, current phase, promotions, added screens, screen status, chat links and projects the user created. To reset to the seed data, clear that key.

To connect a real backend, replace `SEED_PROJECTS` with an API call. Have the phase agents write the same `Discover`, `Define`, … shapes.
