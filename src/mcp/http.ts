/**
 * Hosted remote MCP endpoint (v0.6.0) — Streamable HTTP, stateless.
 *
 * This is the server side of "connect Reflow to Claude like Slack":
 * Claude (or any MCP client) POSTs JSON-RPC to /api/mcp with the
 * user's Supabase token as `Authorization: Bearer <token>`. The
 * handler verifies the token on EVERY call, snapshots that user's
 * maps + proposals into the synchronous in-memory stores the MCP
 * server already uses, runs the call, then flushes any writes back
 * to Supabase. No token → 401. A token for user A can never read
 * user B's private maps — the stores are built from that user's rows
 * only, and Row Level Security enforces it in Postgres too.
 *
 * Updates are easy by design: the tools run on the server, so a
 * `git push` → Vercel deploy updates every connected user at once.
 * Nobody reinstalls anything and nobody pulls the repo. Tool changes
 * take effect on the user's next Claude session; only the directory
 * listing metadata (name, description, icon) needs the portal.
 *
 * The local stdio server (src/mcp/stdio.ts) is untouched and keeps
 * working exactly as before.
 */
import { createClient } from '@supabase/supabase-js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createMemoryWritableStore } from './fileStore'
import { authenticateMcpRequest } from './httpAuth'
import { createMcpServer, MCP_SERVER_VERSION } from './server'
import {
  createSupabaseDb,
  listVisibleMaps,
  listVisibleProposals,
  processToRow,
  type SupabaseMapsDb,
} from './supabaseStore'
import type { Proposal, ProposalStatus, ProposalStore } from './proposals'
import type { Process } from '../model/types'

export interface McpHttpDeps {
  supabaseUrl?: string
  supabaseAnonKey?: string
  /** Injected for tests: build a db from the user's token. */
  createDb?: (token: string) => SupabaseMapsDb
  /** Injected for tests: token → user id (null = invalid). */
  validateToken?: (token: string) => Promise<string | null>
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** A ProposalStore seeded from a snapshot, recording every create and
 *  update so the handler can flush them to Supabase after the call. */
function createTrackingProposalStore(seed: Proposal[]): {
  store: ProposalStore
  created: Proposal[]
  updated: Proposal[]
} {
  let proposals: Proposal[] = seed.map((p) => clone(p))
  const created: Proposal[] = []
  const updated: Proposal[] = []
  const store: ProposalStore = {
    create: (p) => {
      proposals.push(clone(p))
      created.push(clone(p))
      return clone(p)
    },
    list: (status?: ProposalStatus) =>
      proposals.filter((p) => !status || p.status === status).map((p) => clone(p)),
    get: (id) => {
      const found = proposals.find((p) => p.id === id)
      if (!found) throw new Error(`Unknown proposal "${id}".`)
      return clone(found)
    },
    update: (p) => {
      const index = proposals.findIndex((x) => x.id === p.id)
      if (index === -1) throw new Error(`Unknown proposal "${p.id}".`)
      proposals[index] = clone(p)
      updated.push(clone(p))
    },
  }
  return { store, created, updated }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const existing = (req as unknown as { body?: unknown }).body
  if (existing !== undefined) return existing
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return undefined
  return JSON.parse(text)
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  })
  res.end(body)
}

export function createMcpHttpHandler(deps: McpHttpDeps) {
  const configured = Boolean(
    deps.createDb || (deps.supabaseUrl && deps.supabaseAnonKey),
  )

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      if (req.method === 'GET') {
        sendJson(res, 200, {
          server: 'reflow',
          version: MCP_SERVER_VERSION,
          transport: 'Streamable HTTP (stateless)',
          auth: 'Authorization: Bearer <your Reflow (Supabase) access token>',
          tools: 'POST a JSON-RPC MCP request to this endpoint.',
          configured,
        })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed — POST MCP JSON-RPC to /api/mcp.' })
        return
      }
      if (!configured) {
        sendJson(res, 503, {
          error:
            'Hosted MCP is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel (see docs/hosted-accounts.md).',
        })
        return
      }

      const validateToken =
        deps.validateToken ??
        (async (token: string): Promise<string | null> => {
          const supabase = createClient(deps.supabaseUrl!, deps.supabaseAnonKey!)
          const { data, error } = await supabase.auth.getUser(token)
          if (error || !data.user) return null
          return data.user.id
        })

      const auth = await authenticateMcpRequest(req.headers.authorization, validateToken)
      if ('error' in auth) {
        res.writeHead(auth.status, {
          'WWW-Authenticate': 'Bearer realm="reflow"',
          'Content-Type': 'application/json',
        })
        res.end(JSON.stringify({ error: auth.error }))
        return
      }
      const { userId } = auth
      const token = (req.headers.authorization as string).replace(/^Bearer\s+/i, '')

      const db: SupabaseMapsDb =
        deps.createDb?.(token) ??
        createSupabaseDb(
          createClient(deps.supabaseUrl!, deps.supabaseAnonKey!, {
            global: { headers: { Authorization: `Bearer ${token}` } },
          }),
        )

      // Snapshot this user's data, run the call against memory stores,
      // then flush any writes back to Supabase.
      const maps = await listVisibleMaps(db, userId)
      const proposals = await listVisibleProposals(db, userId)

      const mapStore = createMemoryWritableStore(maps)
      const savedMaps: Process[] = []
      const originalSave = mapStore.save.bind(mapStore)
      mapStore.save = (process: Process) => {
        savedMaps.push(clone(process))
        return originalSave(process)
      }

      const tracking = createTrackingProposalStore(proposals)
      const server = createMcpServer(mapStore, tracking.store)

      const body = await readJsonBody(req)
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      })
      await server.connect(transport)
      await transport.handleRequest(req, res, body)

      // Flush after the response is written. If a flush fails the
      // change is not persisted — log loudly so it is never silent.
      try {
        for (const process of savedMaps) {
          await db.upsertRow(processToRow(userId, process, false))
        }
        for (const p of tracking.created) {
          await db.insertProposalRow({ ...clone(p), owner_id: userId })
        }
        for (const p of tracking.updated) {
          await db.updateProposalRow({ ...clone(p), owner_id: userId })
        }
      } catch (err) {
        console.error('[reflow] hosted MCP flush to Supabase failed:', err)
      }
    } catch (err) {
      console.error('[reflow] hosted MCP error:', err)
      if (!res.headersSent) {
        sendJson(res, 500, { error: (err as Error).message ?? 'Internal error.' })
      }
    }
  }
}
