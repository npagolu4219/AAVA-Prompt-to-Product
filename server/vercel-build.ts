/**
 * `npm run vercel-build` (Vercel runs it on deploy): the app and the agent server as one deployment,
 * written in Vercel's Build Output API v3 format.
 *
 *   .vercel/output/static/              the app (vite build → dist/)
 *   .vercel/output/functions/api.func/  server/vercel.ts bundled to one file (no node_modules needed)
 *   .vercel/output/config.json          /api/* → the function, everything else → the app
 *
 * The app is built with VITE_SDLC_AGENT_URL=/api and VITE_STUDIO_DESIGNER_URL=/api (vite.config.ts),
 * so it calls the function on its own origin, just as `npm run dev` calls the local server via /api.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = `${root}.vercel/output`
const fn = `${out}/functions/api.func`

if (!existsSync(`${root}dist/index.html`)) throw new Error('Run `vite build` first: dist/ is missing')
rmSync(out, { recursive: true, force: true })
mkdirSync(fn, { recursive: true })

// 1. The app.
cpSync(`${root}dist`, `${out}/static`, { recursive: true })

// 2. The agent server, bundled (the pipeline in src/ included) into one ES module.
await build({
  configFile: false,
  root,
  logLevel: 'warn',
  resolve: { alias: { '@': `${root}src` } },
  // The pipeline code reads import.meta.env; the server has no VITE_ settings of its own.
  define: { 'import.meta.env.VITE_AGENT_URL': 'undefined', 'import.meta.env.VITE_STUDIO_DESIGNER_URL': 'undefined', 'import.meta.env.VITE_SDLC_AGENT_URL': 'undefined' },
  // GitHub Copilot needs its CLI process: not available on Vercel (createProvider explains), never bundled.
  ssr: { noExternal: true, external: ['@github/copilot-sdk'] },
  build: {
    ssr: 'server/vercel.ts',
    outDir: fn,
    emptyOutDir: false,
    target: 'node22',
    minify: false,
    copyPublicDir: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs', codeSplitting: false } },
  },
})

// 3. Function settings: Node 22, streaming (AG-UI SSE), up to 5 minutes (a design takes 10–60 s).
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: Number(process.env.SDLC_MAX_DURATION) || 300 }, null, 2),
)
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: 'module' }))

// 4. Routes: the API first, then files, then the app's index.html (the app uses hash routes).
writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api(?:/(.*))?$', dest: '/api?path=$1' },
        { src: '^/assets/(.*)$', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
)
console.log('Vercel output ready: .vercel/output (static app + /api function)')
