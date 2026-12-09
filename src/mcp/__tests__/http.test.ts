/**
 * End-to-end tests for the hosted MCP endpoint (src/mcp/http.ts).
 *
 * A real Node http server serves the handler, and a real MCP client
 * (StreamableHTTPClientTransport) talks to it — the same path Claude
 * will use. Auth is faked at the token boundary (token-a → user-a,
 * token-b → user-b); the fake db mimics RLS per requesting user.
 *
 * Proves: no token → 401, wrong user → cannot read the other's
 * private map, audit cases hold over HTTP (57 ungated / 86 gated),
 * and propose → approve actually persists to the db (flush works).
 */
import { createServer, type Server } from 'node:http'
import { describe, afterAll, beforeAll, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createMcpHttpHandler } from '../http'
import {
  processToRow,
  type MapRow,
  type ProposalRow,
  type SupabaseMapsDb,
} from '../supabaseStore'
import type { Process } from '../../model/types'
import { decodeDraftFromHash } from '../../library/draft'

function payProcess(id: string, gated: boolean): Process {
  return {
    id,
    name: gated ? 'Pay Test (gated)' : 'Pay Test',
    description: '',
    steps: gated
      ? [
          { id: 'p-0', title: 'Approve payment of $100,000', owner: 'Manager', system: 'Manual', type: 'approval', durationMinutes: 30, inputs: ['invoice'], outputs: ['payment approved'] },
          { id: 'p-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['payment approved'], outputs: ['payment sent'] },
        ]
      : [
          { id: 'p-0', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
          { id: 'p-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
        ],
  }
}

const TOKENS: Record<string, string> = { 'token-a': 'user-a', 'token-b': 'user-b' }

function fakeDbFor(userId: string, rows: MapRow[], proposals: ProposalRow[]): SupabaseMapsDb {
  // Rows and proposals are shared by reference (cloned per row on
  // access) so a flush in one request is visible to the next — the
  // same guarantee Supabase gives in production.
  const maps = rows
  const props = proposals
  return {
    listOwnRows: async (ownerId) => maps.filter((r) => r.owner_id === ownerId),
    listPublicRows: async () => maps.filter((r) => r.is_public),
    getRow: async (mapId) => {
      const row = maps.find((r) => r.id === mapId) ?? null
      if (!row) return null
      if (row.owner_id !== userId && !row.is_public) return null
      return JSON.parse(JSON.stringify(row)) as MapRow
    },
    upsertRow: async (row) => {
      const i = maps.findIndex((r) => r.id === row.id)
      if (i === -1) maps.push(JSON.parse(JSON.stringify(row)) as MapRow)
      else maps[i] = JSON.parse(JSON.stringify(row)) as MapRow
    },
    listProposalRows: async (ownerId) => props.filter((p) => p.owner_id === ownerId),
    getProposalRow: async (id) => {
      const row = props.find((p) => p.id === id) ?? null
      if (!row || row.owner_id !== userId) return null
      return JSON.parse(JSON.stringify(row)) as ProposalRow
    },
    insertProposalRow: async (row) => {
      props.push(JSON.parse(JSON.stringify(row)) as ProposalRow)
    },
    updateProposalRow: async (row) => {
      const i = props.findIndex((p) => p.id === row.id)
      if (i !== -1) props[i] = JSON.parse(JSON.stringify(row)) as ProposalRow
    },
  }
}

let server: Server
let baseUrl: string
// Shared rows so the flush test can observe what the server persisted.
// Proposals must be shared too: the hosted endpoint is stateless, so a
// proposal staged in one request is only visible in the next because
// it was flushed to the store (Supabase in production).
const sharedRows: MapRow[] = [
  processToRow('user-a', payProcess('pay-a', false)),
  processToRow('user-a', payProcess('pay-a-gated', true)),
]
const sharedProposals: ProposalRow[] = []

const handler = createMcpHttpHandler({
  validateToken: async (token) => TOKENS[token] ?? null,
  createDb: (token) => fakeDbFor(TOKENS[token] ?? '', sharedRows, sharedProposals),
})

function connect(token: string): Client {
  const client = new Client({ name: 'reflow-test', version: '0.6.0' }, { capabilities: {} })
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/api/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  })
  return client
    .connect(transport)
    .then(() => client) as unknown as Client
}

async function rawPost(
  path: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; text: string }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  return { status: res.status, text: await res.text() }
}

beforeAll(async () => {
  server = createServer((req, res) => {
    void handler(req, res)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('no address')
  baseUrl = `http://127.0.0.1:${addr.port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('hosted MCP over HTTP', () => {
  it('GET returns server info and configured=true', async () => {
    const res = await fetch(`${baseUrl}/api/mcp`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { server: string; configured: boolean }
    expect(body.server).toBe('reflow')
    expect(body.configured).toBe(true)
  })

  it('POST with no token → 401', async () => {
    const { status, text } = await rawPost('/api/mcp', {}, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } },
    })
    expect(status).toBe(401)
    expect(text).toContain('Authorization')
  })

  it('POST with a bad token → 401', async () => {
    const { status } = await rawPost(
      '/api/mcp',
      { Authorization: 'Bearer nope' },
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    )
    expect(status).toBe(401)
  })

  it('lists all 13 tools over the real transport', async () => {
    const client = await connect('token-a')
    try {
      const tools = await client.listTools()
      expect(tools.tools.map((t) => t.name)).toContain('reflow.audit_map')
      expect(tools.tools.map((t) => t.name)).toContain('reflow.propose_create_map')
      expect(tools.tools).toHaveLength(13)
      // Annotations survive the hosted path (directory requirement).
      const audit = tools.tools.find((t) => t.name === 'reflow.audit_map')
      expect(audit?.annotations?.readOnlyHint).toBe(true)
      const approve = tools.tools.find((t) => t.name === 'reflow.approve_proposal')
      expect(approve?.annotations?.destructiveHint).toBe(true)
    } finally {
      await client.close()
    }
  })

  it('audit over HTTP: ungated pay = 57, gated pay = 86', async () => {
    const client = await connect('token-a')
    try {
      const ungated = (await client.callTool({
        name: 'reflow.audit_map',
        arguments: { mapId: 'pay-a' },
      })) as { content: { type: string; text: string }[] }
      expect(JSON.parse(ungated.content[0].text).health).toBe(57)
      const gated = (await client.callTool({
        name: 'reflow.audit_map',
        arguments: { mapId: 'pay-a-gated' },
      })) as { content: { type: string; text: string }[] }
      expect(JSON.parse(gated.content[0].text).health).toBe(86)
    } finally {
      await client.close()
    }
  })

  it("user B cannot read user A's private map", async () => {
    const client = await connect('token-b')
    try {
      const result = (await client.callTool({
        name: 'reflow.get_map',
        arguments: { mapId: 'pay-a' },
      })) as { isError?: boolean; content: { type: string; text: string }[] }
      expect(result.isError).toBe(true)
      expect(result.content[0].text).toContain('Unknown map')
    } finally {
      await client.close()
    }
  })

  it('propose_create_map over HTTP: stages a draft, approves it into user A\'s space, user B cannot see it', async () => {
    const client = await connect('token-a')
    let proposalId: string
    try {
      const proposed = (await client.callTool({
        name: 'reflow.propose_create_map',
        arguments: {
          name: 'Vendor Payout',
          description: 'Paying a vendor after sign-off',
          source: 'SOP pasted by the user',
          steps: [
            { title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
            { title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
          ],
        },
      })) as { content: { type: string; text: string }[] }
      const staged = JSON.parse(proposed.content[0].text) as {
        proposal: { id: string }
        applied: boolean
        before: null
        previewHash: string
        after: { health: number; errors: number }
      }
      expect(staged.applied).toBe(false)
      expect(staged.before).toBeNull()
      expect(staged.after.health).toBe(57)
      expect(staged.after.errors).toBe(2)
      // Preview hash decodes to the draft, so the user can open it in
      // Reflow before approving.
      expect(decodeDraftFromHash(staged.previewHash)?.name).toBe('Vendor Payout')
      proposalId = staged.proposal.id
      // Not saved yet: list_maps does not show it.
      const listedBefore = (await client.callTool({ name: 'reflow.list_maps', arguments: {} })) as {
        content: { type: string; text: string }[]
      }
      expect(JSON.parse(listedBefore.content[0].text).maps.map((m: { id: string }) => m.id)).not.toContain('vendor-payout')
      const approved = (await client.callTool({
        name: 'reflow.approve_proposal',
        arguments: { proposalId },
      })) as { content: { type: string; text: string }[] }
      const applied = JSON.parse(approved.content[0].text) as { applied: boolean; before: null }
      expect(applied.applied).toBe(true)
      expect(applied.before).toBeNull()
    } finally {
      await client.close()
    }
    // Persisted in user A's space and visible to A…
    const row = sharedRows.find((r) => r.id === 'vendor-payout')
    expect(row?.owner_id).toBe('user-a')
    expect(row?.process.steps).toHaveLength(2)
    // …but not to user B.
    const clientB = await connect('token-b')
    try {
      const result = (await clientB.callTool({
        name: 'reflow.get_map',
        arguments: { mapId: 'vendor-payout' },
      })) as { isError?: boolean; content: { type: string; text: string }[] }
      expect(result.isError).toBe(true)
      expect(result.content[0].text).toContain('Unknown map')
    } finally {
      await clientB.close()
    }
  })

  it('propose → approve persists the change to the db (flush works)', async () => {
    const client = await connect('token-a')
    try {
      const proposed = (await client.callTool({
        name: 'reflow.propose_add_step',
        arguments: {
          mapId: 'pay-a',
          position: 1,
          step: {
            title: 'Approve payment of $100,000',
            owner: 'Manager',
            system: 'Manual',
            type: 'approval',
            durationMinutes: 30,
            inputs: ['invoice'],
            outputs: ['payment approved'],
          },
        },
      })) as { content: { type: string; text: string }[] }
      const proposal = JSON.parse(proposed.content[0].text) as {
        proposal: { id: string }
        applied: boolean
      }
      expect(proposal.applied).toBe(false)
      const approved = (await client.callTool({
        name: 'reflow.approve_proposal',
        arguments: { proposalId: proposal.proposal.id },
      })) as { content: { type: string; text: string }[] }
      const applied = JSON.parse(approved.content[0].text) as { applied: boolean }
      expect(applied.applied).toBe(true)
    } finally {
      await client.close()
    }
    // The flushed row now has the approval step in it.
    const row = sharedRows.find((r) => r.id === 'pay-a')
    expect(row?.process.steps.map((s) => s.title)).toContain('Approve payment of $100,000')
  })
})
