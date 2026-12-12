/**
 * Node module hooks so the server can run the app's own pipeline code (src/services/agent/…)
 * without a bundler: resolves Vite's `@/` alias and extensionless imports, turns
 * `import.meta.env` into the server's env, and stubs style imports.
 */
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SRC = new URL('../src/', import.meta.url)

type Next<T> = (specifier: string, context?: unknown) => Promise<T>
interface Resolved {
  url: string
  format?: string | null
  shortCircuit?: boolean
}

const isFile = (p: string) => existsSync(p) && statSync(p).isFile()

function withExtension(url: URL): URL | null {
  const path = fileURLToPath(url)
  if (isFile(path)) return url
  for (const candidate of [`${path}.ts`, `${path}.tsx`, `${path}/index.ts`]) if (isFile(candidate)) return pathToFileURL(candidate)
  return null
}

export async function resolve(specifier: string, context: { parentURL?: string }, next: Next<Resolved>): Promise<Resolved> {
  if (specifier.startsWith('@/')) {
    const url = withExtension(new URL(specifier.slice(2), SRC))
    if (url) return { url: url.href, shortCircuit: true }
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
    const url = withExtension(new URL(specifier, context.parentURL))
    if (url) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
}

export async function load(url: string, context: unknown, next: Next<{ format?: string | null; source?: string | Buffer }>) {
  if (/\.(s?css|svg|png)(\?.*)?$/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }
  if (url.startsWith(SRC.href) && /\.ts$/.test(url)) {
    const source = (await readFile(new URL(url), 'utf8')).replaceAll('import.meta.env', '(globalThis.__VITE_ENV__ ?? {})')
    return { format: 'module-typescript', source, shortCircuit: true }
  }
  return next(url, context)
}
