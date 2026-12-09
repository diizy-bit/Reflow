/**
 * Vercel Serverless Function — POST /api/mcp (hosted remote MCP).
 *
 * Thin wrapper around src/mcp/http.ts (the real handler, which is
 * typechecked and tested). Env vars, set in Vercel → Settings →
 * Environment Variables (NOT in the repo):
 *   SUPABASE_URL      — Supabase project URL
 *   SUPABASE_ANON_KEY — Supabase anon (public) key
 * Without them the endpoint answers 503 and the app still works
 * local-first; the local stdio MCP server is unaffected.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createMcpHttpHandler } from '../src/mcp/http'

const handler = createMcpHttpHandler({
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
})

export default async function mcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handler(req, res)
}
