/**
 * Supabase-backed map + proposal stores for the hosted MCP server
 * (v0.6.0). These are the cloud equivalents of `fileStore.ts`.
 *
 * Isolation is enforced twice:
 *   1. In code here — every query is scoped to the authenticated
 *      user's id, and `save` always stamps owner_id from the token,
 *      never from the caller.
 *   2. In Postgres — Row Level Security in
 *      supabase/migrations/001_accounts_maps.sql. Even if this code had
 *      a bug, the database refuses to return another user's private row.
 *
 * The `SupabaseMapsDb` interface is the seam: the real adapter
 * (`createSupabaseDb`) talks to Supabase with the user's JWT so RLS
 * sees them as that user; tests inject a fake that mimics RLS.
 * Public maps (is_public = true, an explicit per-map choice) are the
 * only other-user rows ever visible, and only for reading.
 *
 * The hosted MCP endpoint is stateless (one HTTP request = one
 * JSON-RPC call), so the handler snapshots the user's maps and
 * proposals into the synchronous in-memory stores the MCP server
 * already uses, runs the call, then flushes any writes back to
 * Supabase (`loadUserSnapshot` / `flushUserSnapshot` in http.ts).
 * The async accessors here are what the snapshot/flush use.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { processFromJson, processToJson } from '../model/schema'
import type { Process } from '../model/types'
import { SAMPLE_PROCESSES } from '../data/samples'
import type { Proposal, ProposalStatus } from './proposals'

export interface MapRow {
  id: string
  owner_id: string
  name: string
  description: string
  process: Process
  is_public: boolean
}

export interface ProposalRow extends Proposal {
  owner_id: string
}

export interface SupabaseMapsDb {
  listOwnRows(ownerId: string): Promise<MapRow[]>
  listPublicRows(): Promise<MapRow[]>
  /** RLS-enforced in the real adapter: returns a row only if the
   *  requesting user owns it or it is public. */
  getRow(mapId: string): Promise<MapRow | null>
  upsertRow(row: MapRow): Promise<void>
  listProposalRows(ownerId: string): Promise<ProposalRow[]>
  getProposalRow(id: string): Promise<ProposalRow | null>
  insertProposalRow(row: ProposalRow): Promise<void>
  updateProposalRow(row: ProposalRow): Promise<void>
}

export function rowToProcess(row: MapRow): Process {
  return processFromJson(JSON.stringify(row.process))
}

export function processToRow(ownerId: string, process: Process, isPublic = false): MapRow {
  return {
    id: process.id,
    owner_id: ownerId,
    name: process.name,
    description: process.description,
    process: JSON.parse(processToJson(process)) as Process,
    is_public: isPublic,
  }
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** Real adapter: Supabase client created with the user's JWT, so every
 *  query runs as that user and RLS applies. */
export function createSupabaseDb(supabase: SupabaseClient): SupabaseMapsDb {
  const parseMapRow = (r: Record<string, unknown>): MapRow => ({
    ...(r as unknown as MapRow),
    process: processFromJson(JSON.stringify(r.process)),
  })
  const parseProposalRow = (r: Record<string, unknown>): ProposalRow => ({
    ...(r as unknown as ProposalRow),
    resultProcess: processFromJson(JSON.stringify(r.result_process)),
  })
  return {
    listOwnRows: async (ownerId) => {
      const { data, error } = await supabase
        .from('reflow_maps')
        .select('*')
        .eq('owner_id', ownerId)
      if (error) throw new Error(`Could not list maps: ${error.message}`)
      return (data ?? []).map(parseMapRow)
    },
    listPublicRows: async () => {
      const { data, error } = await supabase
        .from('reflow_maps')
        .select('*')
        .eq('is_public', true)
      if (error) throw new Error(`Could not list public maps: ${error.message}`)
      return (data ?? []).map(parseMapRow)
    },
    getRow: async (mapId) => {
      const { data, error } = await supabase
        .from('reflow_maps')
        .select('*')
        .eq('id', mapId)
        .maybeSingle()
      if (error) throw new Error(`Could not load map: ${error.message}`)
      if (!data) return null
      return parseMapRow(data as Record<string, unknown>)
    },
    upsertRow: async (row) => {
      const { error } = await supabase.from('reflow_maps').upsert(
        {
          id: row.id,
          owner_id: row.owner_id,
          name: row.name,
          description: row.description,
          process: JSON.parse(processToJson(row.process)),
          is_public: row.is_public,
        },
        { onConflict: 'id' },
      )
      if (error) throw new Error(`Could not save map: ${error.message}`)
    },
    listProposalRows: async (ownerId) => {
      const { data, error } = await supabase
        .from('reflow_proposals')
        .select('*')
        .eq('owner_id', ownerId)
      if (error) throw new Error(`Could not list proposals: ${error.message}`)
      return (data ?? []).map(parseProposalRow)
    },
    getProposalRow: async (id) => {
      const { data, error } = await supabase
        .from('reflow_proposals')
        .select('*')
        .eq('id', id)
        .maybeSingle()
      if (error) throw new Error(`Could not load proposal: ${error.message}`)
      if (!data) return null
      return parseProposalRow(data as Record<string, unknown>)
    },
    insertProposalRow: async (row) => {
      const { error } = await supabase.from('reflow_proposals').insert({
        id: row.id,
        owner_id: row.owner_id,
        map_id: row.mapId,
        result_map_id: row.resultMapId,
        kind: row.kind,
        status: row.status,
        description: row.description,
        result_process: JSON.parse(processToJson(row.resultProcess)),
        base_fingerprint: row.baseFingerprint,
        before_health: row.beforeHealth,
        after_health: row.afterHealth,
        created_at: row.createdAt,
        decided_at: row.decidedAt,
      })
      if (error) throw new Error(`Could not stage proposal: ${error.message}`)
    },
    updateProposalRow: async (row) => {
      const { error } = await supabase
        .from('reflow_proposals')
        .update({ status: row.status, decided_at: row.decidedAt })
        .eq('id', row.id)
        .eq('owner_id', row.owner_id)
      if (error) throw new Error(`Could not update proposal: ${error.message}`)
    },
  }
}

/**
 * The maps this user may see: their own cloud maps, public maps, and
 * the bundled samples. Cloud maps win over samples on id clash (same
 * rule as the file store). A private map owned by someone else is
 * never included.
 */
export async function listVisibleMaps(
  db: SupabaseMapsDb,
  ownerId: string,
): Promise<Process[]> {
  const byId = new Map<string, Process>()
  for (const sample of SAMPLE_PROCESSES) byId.set(sample.id, clone(sample))
  for (const row of await db.listPublicRows()) byId.set(row.id, clone(row.process))
  for (const row of await db.listOwnRows(ownerId)) byId.set(row.id, clone(row.process))
  return [...byId.values()]
}

/**
 * One map this user may read: their own, a public one, or a sample.
 * Anything else throws "unknown map" — the caller cannot tell whether
 * a private map owned by someone else exists at all.
 */
export async function getVisibleMap(
  db: SupabaseMapsDb,
  ownerId: string,
  mapId: string,
): Promise<Process> {
  const row = await db.getRow(mapId)
  if (row) {
    if (row.owner_id !== ownerId && !row.is_public) {
      throw new Error(`Unknown map "${mapId}".`)
    }
    return clone(row.process)
  }
  const sample = SAMPLE_PROCESSES.find((m) => m.id === mapId)
  if (sample) return clone(sample)
  throw new Error(`Unknown map "${mapId}".`)
}

/** The user's pending/decided proposals, own rows only. */
export async function listVisibleProposals(
  db: SupabaseMapsDb,
  ownerId: string,
  status?: ProposalStatus,
): Promise<Proposal[]> {
  const rows = await db.listProposalRows(ownerId)
  return rows
    .filter((r) => !status || r.status === status)
    .map((r) => {
      const { owner_id: _owner, ...rest } = r
      return clone(rest)
    })
}

export async function getVisibleProposal(
  db: SupabaseMapsDb,
  ownerId: string,
  id: string,
): Promise<Proposal> {
  const row = await db.getProposalRow(id)
  if (!row || row.owner_id !== ownerId) throw new Error(`Unknown proposal "${id}".`)
  const { owner_id: _owner, ...rest } = row
  return clone(rest)
}
