import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

const stylesDir = fileURLToPath(new URL('./src/styles', import.meta.url))

/** The local agent server (`npm run server`). */
const agentServer = `http://127.0.0.1:${process.env.SDLC_PORT || '8787'}`

/**
 * The app calls the agent server on its own origin, at `/api`, everywhere:
 *  - `npm run dev` / `npm run preview`: Vite proxies /api to the local server (below)
 *  - Vercel: /api is the agent server's function (server/vercel-build.ts)
 * so the SDLC phase agents and the Studio designer use the model the server is configured with.
 * Set a variable in .env.local or the shell to override it, to an empty value to turn it off,
 * or run with STUDIO=mock for the built-in mock.
 */
function agentDefaults(mode: string) {
  if ((process.env.STUDIO || '').toLowerCase() === 'mock') return
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  if (env.VITE_SDLC_AGENT_URL === undefined) process.env.VITE_SDLC_AGENT_URL = '/api'
  if (env.VITE_STUDIO_DESIGNER_URL === undefined && !env.VITE_AGENT_URL) process.env.VITE_STUDIO_DESIGNER_URL = '/api'
}

// The local server answers under /api too; SSE (AG-UI) streams through the proxy.
const proxy = { '/api': { target: agentServer, changeOrigin: true } }

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  agentDefaults(mode)
  return {
    server: { proxy },
    preview: { proxy },
    plugins: [react()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    css: {
      preprocessorOptions: {
        scss: {
          // Every SCSS file (global + CSS modules) gets breakpoints, mixins and functions.
          loadPaths: [stylesDir],
          additionalData: `@use "abstracts" as *;\n`,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/react-markdown') || id.includes('node_modules/remark') || id.includes('node_modules/micromark') || id.includes('node_modules/mdast')) return 'markdown'
            if (id.includes('node_modules/jszip') || id.includes('node_modules/file-saver')) return 'export'
            if (id.includes('node_modules/react')) return 'react'
          },
        },
      },
    },
  }
})
