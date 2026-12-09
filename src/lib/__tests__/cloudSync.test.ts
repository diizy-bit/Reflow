/**
 * Tests for cloud sync (src/lib/cloudSync.ts).
 *
 * The rules under test: import is explicit, never overwrites a cloud
 * map, and loading cloud maps only adds maps the browser doesn't have.
 */
import { describe, expect, it } from 'vitest'
import { cloudMapsNotLocal, importLocalMaps, type CloudDb } from '../cloudSync'
import type { Process } from '../../model/types'

function map(id: string, name: string): Process {
  return {
    id,
    name,
    description: '',
    steps: [
      { id: `${id}-1`, title: 'Do the thing', owner: 'Me', system: 'Manual', type: 'task', durationMinutes: 30, inputs: [], outputs: [] },
    ],
  }
}

function fakeDb(initial: Process[] = []): { db: CloudDb; saved: Process[] } {
  let rows = initial.map((m) => JSON.parse(JSON.stringify(m)) as Process)
  const saved: Process[] = []
  return {
    saved,
    db: {
      listMaps: async () => rows.map((m) => JSON.parse(JSON.stringify(m)) as Process),
      saveMap: async (p) => {
        saved.push(p)
        rows = rows.filter((m) => m.id !== p.id)
        rows.push(JSON.parse(JSON.stringify(p)) as Process)
      },
    },
  }
}

describe('importLocalMaps', () => {
  it('uploads local maps that are not in the cloud yet', async () => {
    const { db, saved } = fakeDb()
    const result = await importLocalMaps(db, [map('a', 'Alpha'), map('b', 'Beta')])
    expect(result.uploaded).toEqual(['Alpha', 'Beta'])
    expect(result.skippedExisting).toEqual([])
    expect(saved.map((m) => m.id)).toEqual(['a', 'b'])
  })

  it('skips ids already in the cloud and never overwrites them', async () => {
    const { db, saved } = fakeDb([map('a', 'Alpha (cloud version)')])
    const result = await importLocalMaps(db, [map('a', 'Alpha (local version)'), map('b', 'Beta')])
    expect(result.uploaded).toEqual(['Beta'])
    expect(result.skippedExisting).toEqual(['Alpha (local version)'])
    expect(saved.map((m) => m.id)).toEqual(['b'])
  })

  it('importing twice is a no-op the second time', async () => {
    const { db } = fakeDb()
    await importLocalMaps(db, [map('a', 'Alpha')])
    const second = await importLocalMaps(db, [map('a', 'Alpha')])
    expect(second.uploaded).toEqual([])
    expect(second.skippedExisting).toEqual(['Alpha'])
  })
})

describe('cloudMapsNotLocal', () => {
  it('returns only cloud maps the browser does not have', async () => {
    const { db } = fakeDb([map('a', 'Alpha'), map('b', 'Beta')])
    const missing = await cloudMapsNotLocal(db, [map('a', 'Alpha')])
    expect(missing.map((m) => m.id)).toEqual(['b'])
  })
})
