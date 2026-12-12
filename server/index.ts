/**
 * Local agent server: `npm run server` → http://localhost:8787 (routes in server/app.ts).
 * The app reaches it through Vite's `/api` proxy, exactly as it reaches the Vercel function in
 * production (server/vercel.ts). Reads .env.local / .env first.
 */
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'

for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file)

// After the env is loaded: app.ts creates the model provider when it loads.
const { handler, log, provider, providerError } = await import('./app.ts')

const PORT = Number(process.env.SDLC_PORT) || 8787
const HOST = process.env.SDLC_HOST || '127.0.0.1'

const server = createServer((req, res) => void handler(req, res))

server.listen(PORT, HOST, () => {
  log(`AAVA agent server on http://${HOST}:${PORT} · provider ${provider ? `${provider.name} (${provider.model})` : `mock${providerError ? ` – ${providerError}` : ''}`}`)
})

const shutdown = async () => {
  server.close()
  await provider?.close?.()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
