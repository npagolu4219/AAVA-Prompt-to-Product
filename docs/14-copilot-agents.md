# 14 · Agents on Azure OpenAI (Microsoft) or GitHub Copilot

A small Node server in [`server/`](../server) runs AAVA's agents on **GitHub Copilot**:

| What | Endpoint | Frontend setting |
|---|---|---|
| SDLC phase conversations, Discover → Operate ([13](13-project-sdlc.md)) | `POST /sdlc` | `VITE_SDLC_AGENT_URL=/api` (default) |
| **Studio, option 1:** pipeline in the browser, Copilot plans, composes and refines the screens | `POST /studio/design`, `/studio/refine`, `/studio/review` | `VITE_STUDIO_DESIGNER_URL=/api` (default) |
| **Studio, option 2:** the whole Sense → Deliver pipeline on the server as an AG-UI stream; Copilot also critiques in Verify | `POST /agui`, `POST /agui/resume` | `VITE_AGENT_URL=/api/agui` (local only) |

`VITE_AGENT_URL` wins over `VITE_STUDIO_DESIGNER_URL`. With neither, the Studio uses its built-in patterns (the header chip says **Mock agent**; otherwise **Copilot designer** or **AG-UI live**).

## Microsoft Azure OpenAI

The server can run every agent (SDLC phases, Studio designer, critic and fixer) on **Azure OpenAI** in Azure AI Foundry, Microsoft's API for the models behind Microsoft Copilot. Microsoft 365 Copilot itself has no API that takes our system prompts and returns strict JSON, so it isn't used.

1. In the Azure portal or [Azure AI Foundry](https://ai.azure.com), create an Azure OpenAI resource and deploy a model (e.g. `gpt-4.1` or `gpt-5`).
2. Put this in `.env.local` (server-side only, never `VITE_`):

   ```bash
   AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
   AZURE_OPENAI_DEPLOYMENT=gpt-4.1          # your deployment name
   AZURE_OPENAI_API_KEY=<key>               # or leave empty and run `az login` (Entra ID)
   ```

3. Run `npm run dev:all`. `curl localhost:8787/health` returns `"provider":"azure-openai","label":"Azure OpenAI"`. The header chip shows **Azure OpenAI designer**, and answers are signed **Azure OpenAI · gpt-4.1**.

Details:
- **Auth:** with an API key, the `api-key` header is sent. Without one, a Microsoft Entra ID token from the Azure CLI is used and refreshed before it expires. Your account needs the *Cognitive Services OpenAI User* role on the resource.
- **API:** the default is `…/openai/deployments/<deployment>/chat/completions?api-version=2024-10-21`. `AZURE_OPENAI_API_VERSION=v1` uses `…/openai/v1/chat/completions`.
- **Structured output:** SDLC answers use strict `json_schema`. If a deployment rejects it, the server switches to JSON mode with the schema in the prompt. Studio screens use JSON mode and are validated and sanitized as before.
- **Errors:** `429` waits for `Retry-After` up to twice. A content-filter block or a refusal fails that step, and the pipeline falls back to the built-in pattern with a note in the chat.
- **Switching providers:** to go back to GitHub Copilot, set `SDLC_PROVIDER=copilot` or remove `AZURE_OPENAI_ENDPOINT`.

## Run it

```bash
npm install
gh auth login                       # once, or set COPILOT_GITHUB_TOKEN in .env.local
npm run dev:all                     # SDLC agents + Studio option 1 (Copilot designer)
STUDIO=server npm run dev:all       # SDLC agents + Studio option 2 (pipeline on the server)
STUDIO=mock npm run dev:all         # SDLC agents only; Studio on the built-in mock
```

Or in two terminals:

```bash
npm run server      # http://127.0.0.1:8787
npm run dev         # talks to it: SDLC agents + Copilot designer
```

The app calls the server at `/api`, and Vite proxies that to `http://127.0.0.1:8787` (or `SDLC_PORT`). It works the same way on Vercel ([15 · Deploy on Vercel](15-deploy-vercel.md)). `.env.local` or the shell can override `VITE_SDLC_AGENT_URL`, `VITE_STUDIO_DESIGNER_URL` and `VITE_AGENT_URL`. Set one to an empty value, or run `STUDIO=mock npm run dev`, to use the built-in mock. If the server isn't running, each Studio run says so in the chat (“no agent server at /api…”) and uses the built-in pattern.

Restart the server after changing `server/` or the pipeline code (`npm run server:watch` restarts it for you).

Check it: `curl localhost:8787/health` → `{"ok":true,"provider":"copilot","model":"auto"}`.

Each agent answer in a phase chat shows who wrote it under the text: **GitHub Copilot · auto**, or **Built-in agents · <reason>** when the server fell back.

## How it works

```mermaid
sequenceDiagram
  participant UI as Phase chat (browser)
  participant Mock as Rule-based agents (browser)
  participant S as server/ POST /sdlc
  participant C as Copilot SDK → Copilot
  UI->>Mock: analysePhase(input)
  Mock-->>UI: draft (exact artefact shape)
  UI->>S: project, phase, meta, prompt, history, draft
  S->>C: system prompt + project context + draft, responseSchema
  C-->>S: JSON answer
  S->>S: conform to draft shape, keep ids
  S-->>UI: PhaseAgentResult (+ source, model)
  UI->>UI: write artefacts, tick gate, show answer
```

1. **The draft is the contract.** The browser runs the rule-based agents first and sends their result. The server turns `draft.patch` into a strict JSON schema (every key required, enums such as `status` / `severity` / `priority` limited to their allowed values) and passes it to Copilot as `responseSchema`.
2. **Context forward.** The prompt holds the project, the phase's question, agents and gate criteria, everything earlier phases produced, this phase's page today, the last 10 messages of the phase chat and the user's message.
3. **Conform.** The answer is fitted back onto the draft: wrong types fall back to the draft value, ids, `scenarioId`, `screenId`, `pattern` and `version` keep the draft's values so stories, screens, suites and quality scores still join up. Gate ticks and the Build hand-off (`action`) stay the rules' decision.
4. **Fallback.** If Copilot fails or times out, the server returns the draft with `source: "mock"` and a `note`. If the server is down, the browser uses the draft itself. The chat never breaks.

### Locked down

- `mode: "empty"`: no Copilot config, skills or MCP servers from the machine are loaded. Session state lives in `SDLC_COPILOT_HOME` (default `$TMPDIR/aava-sdlc-copilot`) and the runtime works in an empty folder there.
- `availableTools: []` and every permission request is rejected: the agents only reason over the JSON they are given. They cannot run commands, read files or browse.
- `systemMessage` mode `replace`: the SDLC analyst prompt in [`server/prompt.ts`](../server/prompt.ts) is the whole system prompt.
- The GitHub token is read on the server only. Never put it in a `VITE_` variable: those are bundled into the browser.
- The server listens on `127.0.0.1` and allows CORS only from `SDLC_ALLOWED_ORIGINS`.

## Configuration

Put these in `.env.local` (git-ignored; see [`.env.example`](../.env.example)). The server loads `.env.local` and `.env`.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SDLC_AGENT_URL` | (empty: in-browser agents) | Frontend: where the phase chats POST `/sdlc` |
| `SDLC_PROVIDER` | `copilot` | `copilot` (Copilot SDK), `github-models` (GitHub Models API) or `mock` |
| `SDLC_MODEL` | `auto` | Copilot model id (`auto`, `gpt-5`, `claude-sonnet-4.5`…) or GitHub Models id (`openai/gpt-4.1`). A Copilot model your plan lacks falls back to `auto`. |
| `COPILOT_GITHUB_TOKEN` / `GITHUB_TOKEN` / `GH_TOKEN` | `gh auth token` | GitHub token. Copilot accepts OAuth (`gho_`) tokens and fine-grained PATs with *Copilot Requests*; classic `ghp_` PATs are not supported. GitHub Models needs *models: read*. |
| `USE_GH_CLI_TOKEN` | `true` | Set `false` to stop the server reading the GitHub CLI's token |
| `SDLC_PORT` / `SDLC_HOST` | `8787` / `127.0.0.1` | Where the server listens |
| `SDLC_ALLOWED_ORIGINS` | any `http://localhost:<port>` | CORS allow-list, comma separated (`*` for any) |
| `SDLC_TIMEOUT_MS` | `240000` | Per-answer timeout. Design and Test answers are the largest. |
| `SDLC_COPILOT_HOME` | `$TMPDIR/aava-sdlc-copilot` | Copilot runtime state for this server |

## Studio on Copilot

The Studio pipeline is one piece of code, [`services/agent/mock/flows.ts`](../src/services/agent/mock/flows.ts). It runs in the browser (option 1) or on the server (option 2, loaded through [`server/loader.ts`](../server/loader.ts), which resolves the `@/` alias for Node). A **screen designer** ([`services/agent/designer.ts`](../src/services/agent/designer.ts)) plugs into it:

| Step | Without a designer | With Copilot |
|---|---|---|
| Sense · Match · Mind | Intent, shortlist, context, DB rows | Same. The rule-picked pattern, with your DB rows, becomes the **draft** |
| Think + HITL ① | Pattern's plan | `designer.compose`: Copilot writes the title, plan and full A2UI screen from the brief, the draft, the project's personas, stories and acceptance criteria, and the other screens in the flow. **Edit** re-designs with your note; **Reject** asks for a clearly different layout |
| Act | Streams the pattern | Streams Copilot's components (cleaned: unique ids, a root, valid children, bindings present in the data model, max 80 nodes) and compiles them to Angular |
| Verify | Scripted findings | **Real checks** ([`services/quality/inspect.ts`](../src/services/quality/inspect.ts)): catalog (DS-COMP-03), props and tokens (DS-PROP-01, DS-COLOR-01), tree, labels and accessible names (A11Y-LABEL-01, A11Y-NAME-01), heading order, bindings and empty collections. Option 2 adds `critic.designer`: Copilot reviews hierarchy, copy and acceptance-criteria coverage |
| Refine | Pattern's fixes | `fixer.designer`: Copilot patches the findings, then `fixer.rules` closes any lint / a11y finding left |
| Follow-up prompts | Rule-based fixer (a few phrasings) | `designer.refine`: any plain-language change; only changed components are re-sent and re-verified |
| A button pressed on the screen | An "*Action* received" card with the values | `designer.refine` with `kind: "action"`: Copilot answers on the same screen using the values; passwords and card numbers arrive masked ([two-way actions](04-protocol.md#two-way-actions)) |
| Deliver | Save, flow link, code analysis | Same |

If Copilot fails or times out, the step says so in the chat and the pipeline continues with the built-in pattern (or the rule-based fixer). Components outside the AAVA Play catalog are never rendered: they show as blocked and fail Design Lint.

Typical timings on Copilot `auto`: design 12–20 s, critic 7–10 s, refine 7–12 s. A full option 2 run is about 25–50 s plus the time you take at the two HITL checkpoints (a run waits up to 30 minutes for a decision).

## Cost and plans

Every phase message is one Copilot request, a Studio screen is 1–3 (design, critic in option 2, fix when needed) and a follow-up change is 1. Each is, billed to the signed-in account's Copilot plan (premium requests count against its allowance). On **Copilot Free** only `auto` is available, so leave `SDLC_MODEL=auto`. Typical latency: 8–30 s per answer, so a phase shows its agent steps once the answer arrives.

## API

`POST /sdlc`

```jsonc
{
  "project": { /* Project, with earlier phases' artefacts */ },
  "phase": "define",
  "prompt": "Define the MVP for a 3-month launch",
  "history": [ /* PhaseChatMessage[] of this phase */ ],
  "meta": { "label": "Define", "question": "…", "agents": ["…"], "gate": ["…"] },
  "draft": { "message": "…", "tools": [], "patch": { "define": { } }, "ticks": [0, 1], "summary": [] }
}
```

Returns a `PhaseAgentResult` plus `source` (`copilot`, `github-models` or `mock`), `model` and, on fallback, `note`. `GET /health` reports the provider.

## Files

| File | Role |
|---|---|
| `server/index.ts` | HTTP server: routes, CORS, validation, fallback |
| `server/providers.ts` | Copilot SDK and GitHub Models providers, token lookup, JSON parsing |
| `server/prompt.ts`, `server/shape.ts` | SDLC prompt; draft → JSON schema; conform the answer; keep ids |
| `server/studio.ts` | Studio designer: catalog reference, compose / refine / critic prompts |
| `server/agui.ts` | Option 2: runs the pipeline, streams SSE, holds HITL interrupts until `/agui/resume` |
| `server/loader.ts`, `server/register.ts` | Lets Node load `src/` (the `@/` alias, extensionless imports, `import.meta.env`) |
| `server/dev-all.ts` | `npm run dev:all` |
| `src/services/sdlc/phaseAgent.ts` | `HttpPhaseAgent`: sends the draft, falls back to it offline |
| `src/services/agent/designer.ts` | `ScreenDesigner` contract, `HttpDesigner` (option 1), `sanitizeDesign` |
| `src/services/quality/inspect.ts` | Deterministic verifiers and rule-based fixes for designed screens |

The server runs on Node ≥ 22.18 with built-in TypeScript type stripping (no build step); `npm run build` type-checks it through `tsconfig.server.json`.

## Limits

- Design screens are previewed with the app's built-in scenarios (`scenarioId`). Copilot can rename a screen and rewrite its brief, but its wireframe and Studio run still start from the scenario the rules picked.
- Answers are not streamed token by token: structured output arrives as one JSON document.
- Copilot designs only with the 19 AAVA Play components and their props; it can't add new component types or styles.
- Option 2 keeps HITL waits in server memory: restarting the server ends runs that are waiting for a decision.
- Copilot sees the screen as JSON, not pixels: "visual fidelity" stays a rule-based check.
