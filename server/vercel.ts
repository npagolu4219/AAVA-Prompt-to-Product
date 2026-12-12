/**
 * The agent server as a Vercel function: every `/api/*` request lands here (see server/vercel-build.ts).
 * Same routes as `npm run server`. Configure the model in the Vercel project's environment variables
 * (AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_DEPLOYMENT, AZURE_OPENAI_API_KEY…), never in VITE_ variables.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handler } from './app.ts'

export default function vercelHandler(req: IncomingMessage, res: ServerResponse) {
  return handler(req, res)
}
