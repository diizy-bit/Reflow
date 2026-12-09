/**
 * Cloud sync for Reflow accounts (v0.6.0).
 *
 * Rules, by design:
 *   - Nothing uploads automatically. Sign-in alone uploads nothing.
 *     Import only happens when the user clicks "Import my local maps"
 *     in the Account panel.
 *   - Import never deletes or overwrites a cloud map. A local map whose
 *     id already exists in the cloud is skipped and reported as such.
 *   - Loading cloud maps into the browser is also explicit ("Load my
 *     cloud maps") and only adds maps the local library doesn't have.
 *   - The cloud client is injected as a small interface so these
 *     functions are unit-testable with a fake — the real adapter is
 *     `supabaseCloudDb` below, which talks to the `reflow_maps` table
 *     (Row Level Security in supabase/migrations/001_accounts_maps.sql
 *     guarantees a user only ever sees their own rows, plus public ones).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { processFromJson, processToJson } from '../model/schema'
import type { Process } from '../model/types'

export interface CloudDb {
  listMaps(): Promise<Process[]>
  saveMap(process: Process): Promise<void>
}

export function supabaseCloudDb(
  supabase: SupabaseClient,
  userId: string,
): CloudDb {
  return {
    listMaps: async () => {
      const { data, error } = await supabase
        .from('reflow_maps')
        .select('process')
        .eq('owner_id', userId)
      if (error) throw new Error(`Could not load your cloud maps: ${error.message}`)
      return (data ?? []).map((row) => processFromJson(JSON.stringify(row.process)))
    },
    saveMap: async (process: Process) => {
      const { error } = await supabase.from('reflow_maps').upsert(
        {
          id: process.id,
          owner_id: userId,
          name: process.name,
          description: process.description,
          process: JSON.parse(processToJson(process)),
          is_public: false,
        },
        { onConflict: 'id' },
      )
      if (error) throw new Error(`Could not save "${process.name}": ${error.message}`)
    },
  }
}

export interface ImportResult {
  uploaded: string[]
  skippedExisting: string[]
}

/**
 * Upload local maps to the user's private cloud space. Skips any id
 * that already exists in the cloud — it never overwrites or deletes.
 */
export async function importLocalMaps(
  db: CloudDb,
  localMaps: Process[],
): Promise<ImportResult> {
  const existing = new Set((await db.listMaps()).map((m) => m.id))
  const uploaded: string[] = []
  const skippedExisting: string[] = []
  for (const process of localMaps) {
    if (existing.has(process.id)) {
      skippedExisting.push(process.name)
      continue
    }
    await db.saveMap(process)
    uploaded.push(process.name)
  }
  return { uploaded, skippedExisting }
}

/** Maps that exist in the cloud but not in the local library. */
export async function cloudMapsNotLocal(
  db: CloudDb,
  localMaps: Process[],
): Promise<Process[]> {
  const localIds = new Set(localMaps.map((m) => m.id))
  return (await db.listMaps()).filter((m) => !localIds.has(m.id))
}
