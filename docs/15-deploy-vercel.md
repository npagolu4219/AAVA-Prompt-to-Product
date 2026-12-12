# 15 · Deploy on Vercel

The app and the agent server deploy together as one Vercel project, at https://aava-prompt-to-product.vercel.app. The app calls the server on its own origin at **`/api`**, both locally and on Vercel:

| | Local (`npm run dev:all`, or `npm run server` + `npm run dev`) | Vercel |
|---|---|---|
| App | Vite dev server, http://localhost:5173 | Static files from `vite build` |
| `/api/*` | Vite proxies it to the local server (http://127.0.0.1:8787) | One Node function, `server/vercel.ts` |
| Routes | [`server/app.ts`](../server/app.ts) | the same file |
| Model | Azure OpenAI, or GitHub Copilot (`gh auth login`) | Azure OpenAI (or GitHub Models) |
| Settings | `.env.local` | Vercel project → Settings → Environment Variables |

Routes, all under `/api`: `GET /health`, `POST /sdlc`, `POST /studio/design|refine|review`, `POST /agui` and `/agui/resume`.

## Deploy

1. **Import the folder** in Vercel (New Project → your Git repo). If the app is in a subfolder of the repo, set **Root Directory** to `AAVA-Prompt-to-Product`. Leave Framework, Build and Output at their defaults: [`vercel.json`](../vercel.json) runs `npm run vercel-build`.
2. **Environment variables.** Add these in Settings → Environment Variables (Production and Preview):

   | Name | Value |
   |---|---|
   | `AZURE_OPENAI_ENDPOINT` | `https://<resource>.openai.azure.com` |
   | `AZURE_OPENAI_DEPLOYMENT` | your deployment, e.g. `gpt-4.1` |
   | `AZURE_OPENAI_API_KEY` | the resource key (Vercel can't use `az login`) |
   | `AZURE_OPENAI_API_VERSION` | optional: `[REDACTED_GENERIC_API_KEY_2]` (default) or `v1` |
   | `SDLC_TIMEOUT_MS` | optional: per model call, default `240000` |

   Keys are server-side only. Never name them `VITE_…`: those are built into the public JavaScript.
3. **Deploy.** Then check `https://aava-prompt-to-product.vercel.app/api/health` → `{"ok":true,"provider":"azure-openai","label":"Azure OpenAI",…}`. The Studio header shows **Azure OpenAI designer**.

From the CLI: `npx vercel` (preview) or `npx vercel --prod`.

## What the build does

`npm run vercel-build` = `tsc -b && vite build && node server/vercel-build.ts`, which writes [Build Output API v3](https://vercel.com/docs/build-output-api/v3):

- `.vercel/output/static/` holds the app. The build sets `VITE_SDLC_AGENT_URL=/api` and `VITE_STUDIO_DESIGNER_URL=/api` ([`vite.config.ts`](../vite.config.ts)).
- `.vercel/output/functions/api.func/index.mjs` is the agent server and the Studio pipeline it imports from `src/`, bundled into one file. It runs on Node 22 with response streaming and `maxDuration` 300 s (`SDLC_MAX_DURATION` overrides it). A Copilot design takes 10–40 s.
- `.vercel/output/config.json` sends `/api/*` to the function and everything else to the app.

Try the production build locally: `npm run build && npm run preview`, with `npm run server` running. `vite preview` proxies `/api` too.

## Limits on Vercel

- **GitHub Copilot is local only.** The Copilot SDK runs the Copilot CLI as a child process with your GitHub login, so it can't run in a function. On Vercel the server says so in `/api/health`, and the app falls back to the built-in agents with that note. Use Azure OpenAI, or `SDLC_PROVIDER=github-models` with `GITHUB_TOKEN`.
- **Studio option 2 (`VITE_AGENT_URL`, the whole pipeline on the server) is local only.** Its HITL checkpoints keep the waiting run in the server's memory, and Vercel can send `/agui/resume` to another instance. The default, option 1, keeps the pipeline in the browser and calls the function per step (design, refine, review), so it's stateless and works on Vercel.
- **Plan limits:** a function call can run up to 300 s with Fluid compute; without it, Hobby stops at 60 s. A request body is limited to 4.5 MB, which is enough for design and refine.

## Turning it off

Set `VITE_SDLC_AGENT_URL=` and `VITE_STUDIO_DESIGNER_URL=` (empty) for the build, or run with `STUDIO=mock`, to ship the app with the built-in agents only.
