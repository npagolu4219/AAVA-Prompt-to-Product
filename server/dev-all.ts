/**
 * npm run dev:all — the agent server and Vite together, with the app pointed at it.
 *
 *   npm run dev:all                    SDLC agents + Studio designer on Copilot (pipeline in the browser)
 *   STUDIO=server npm run dev:all      SDLC agents + the whole Studio pipeline on the server (AG-UI)
 *   STUDIO=mock npm run dev:all        SDLC agents on Copilot, Studio on the built-in mock
 */
import { spawn } from 'node:child_process'

const port = process.env.SDLC_PORT || '8787'
const studio = (process.env.STUDIO || 'designer').toLowerCase()
// The app reaches the server through Vite's /api proxy (vite.config.ts), as it does on Vercel.
const env: NodeJS.ProcessEnv = { ...process.env, SDLC_PORT: port, VITE_SDLC_AGENT_URL: process.env.VITE_SDLC_AGENT_URL || '/api' }
if (studio === 'server') {
  env.VITE_AGENT_URL = process.env.VITE_AGENT_URL || '/api/agui'
  env.VITE_STUDIO_DESIGNER_URL ??= ''
} else if (studio !== 'mock') env.VITE_STUDIO_DESIGNER_URL = process.env.VITE_STUDIO_DESIGNER_URL || '/api'
console.log(`Studio: ${studio === 'server' ? 'whole pipeline on the server (AG-UI)' : studio === 'mock' ? 'built-in mock' : 'pipeline in the browser, Copilot designer'}`)
const procs = [spawn(process.execPath, ['--import', './server/register.ts', 'server/index.ts'], { stdio: 'inherit', env }), spawn('npx', ['vite'], { stdio: 'inherit', env, shell: process.platform === 'win32' })]
const stop = () => procs.forEach((p) => p.kill('SIGTERM'))
procs.forEach((p) => p.on('exit', (code) => (stop(), process.exit(code ?? 0))))
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
