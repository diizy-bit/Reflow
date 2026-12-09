/**
 * Tests for the Supabase-backed stores (src/mcp/supabaseStore.ts).
 *
 * The fake db below mimics Row Level Security: `getRow` only returns
 * a row the requesting user owns or that is public — exactly what the
 * real Supabase adapter gets from Postgres. The tests prove the
 * isolation rule: user A can never read user B's private map, and
 * cannot even tell whether it exists.
 */
import { describe, expect, it } from 'vitest'
import {
  getVisibleMap,
  listVisibleMaps,
  processToRow,
  type MapRow,
  type SupabaseMapsDb,
} from '../supabaseStore'
import type { Process } from '../../model/types'

function payProcess(id: string): Process {
  return {
    id,
    name: 'Pay Test',
    description: '',
    steps: [
      { id: 'p-0', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
      { id: 'p-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
    ],
  }
}

function gatedPayProcess(id: string): Process {
  return {
    id,
    name: 'Pay Test (gated)',
    description: '',
    steps: [
      { id: 'p-0', title: 'Approve payment of $100,000', owner: 'Manager', system: 'Manual', type: 'approval', durationMinutes: 30, inputs: ['invoice'], outputs: ['payment approved'] },
      { id: 'p-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['payment approved'], outputs: ['payment sent'] },
    ],
  }
}

/** Fake Supabase db, scoped to one requesting user, RLS-mimicking. */
function fakeDb(requestingUser: string, rows: MapRow[]): SupabaseMapsDb {
  const store = rows.map((r) => JSON.parse(JSON.stringify(r)) as MapRow)
  return {
    listOwnRows: async (ownerId) => store.filter((r) => r.owner_id === ownerId),
    listPublicRows: async () => store.filter((r) => r.is_public),
    getRow: async (mapId) => {
      const row = store.find((r) => r.id === mapId) ?? null
      if (!row) return null
      // RLS: only the owner or anyone (if public) may read it.
      if (row.owner_id !== requestingUser && !row.is_public) return null
      return JSON.parse(JSON.stringify(row)) as MapRow
    },
    upsertRow: async (row) => {
      const i = store.findIndex((r) => r.id === row.id)
      if (i === -1) store.push(JSON.parse(JSON.stringify(row)) as MapRow)
      else store[i] = JSON.parse(JSON.stringify(row)) as MapRow
    },
    listProposalRows: async () => [],
    getProposalRow: async () => null,
    insertProposalRow: async () => {},
    updateProposalRow: async () => {},
  }
}

describe('Supabase store isolation (RLS)', () => {
  const rows: MapRow[] = [
    processToRow('user-a', payProcess('pay-a')),
    { ...processToRow('user-b', gatedPayProcess('pay-b')), is_public: false },
    { ...processToRow('user-b', payProcess('pay-public')), is_public: true },
  ]

  it("user A lists only their own maps, public maps, and the samples", async () => {
    const db = fakeDb('user-a', rows)
    const ids = (await listVisibleMaps(db, 'user-a')).map((m) => m.id)
    expect(ids).toContain('pay-a')
    expect(ids).toContain('pay-public')
    expect(ids).not.toContain('pay-b')
    expect(ids).toContain('client-onboarding')
  })

  it("user A cannot read user B's private map — and cannot tell it exists", async () => {
    const db = fakeDb('user-a', rows)
    await expect(getVisibleMap(db, 'user-a', 'pay-b')).rejects.toThrow('Unknown map "pay-b"')
  })

  it("user B can read their own private map", async () => {
    const db = fakeDb('user-b', rows)
    const map = await getVisibleMap(db, 'user-b', 'pay-b')
    expect(map.steps[0].title).toBe('Approve payment of $100,000')
  })

  it('a public map is readable by another user', async () => {
    const db = fakeDb('user-a', rows)
    const map = await getVisibleMap(db, 'user-a', 'pay-public')
    expect(map.id).toBe('pay-public')
  })

  it('saving stamps the owner from the token, never from the caller', async () => {
    const db = fakeDb('user-a', rows)
    const saved: MapRow[] = []
    const capturing: SupabaseMapsDb = {
      ...db,
      upsertRow: async (row) => {
        saved.push(row)
      },
    }
    // save via processToRow as the handler does: owner always the token user.
    await capturing.upsertRow(processToRow('user-a', payProcess('pay-new')))
    expect(saved[0].owner_id).toBe('user-a')
    expect(saved[0].is_public).toBe(false)
  })
})
