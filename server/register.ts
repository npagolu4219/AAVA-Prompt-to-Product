/** Loaded with `node --import ./server/register.ts`: installs the hooks in loader.ts. */
import { register } from 'node:module'

register('./loader.ts', import.meta.url)
