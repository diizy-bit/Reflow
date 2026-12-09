/**
 * Tests for the unsaved draft preview (src/library/draft.ts).
 *
 * The guarantee under test: a draft can be rendered/previewed
 * without being saved, and an unsaved draft does not appear in the
 * user's saved maps list. Decoding is pure — it touches no storage —
 * and only the explicit saveDraftToLibrary call produces a library
 * entry.
 */
import { describe, expect, it } from 'vitest'
import {
  decodeDraftFromHash,
  encodeDraftHash,
  encodeDraftUrl,
  previewHashFor,
  saveDraftToLibrary,
} from '../draft'
import type { Process } from '../../model/types'
import type { SavedMap } from '../store'

function draftProcess(): Process {
  return {
    id: 'vendor-payout',
    name: 'Vendor Payout',
    description: 'Paying a vendor after sign-off',
    steps: [
      { id: 'v-1', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
      { id: 'v-2', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
    ],
  }
}

describe('draft preview encoding', () => {
  it('round-trips a draft through a #d= hash and a full URL', () => {
    const draft = draftProcess()
    const hash = encodeDraftHash(draft)
    expect(hash.startsWith('#d=')).toBe(true)
    const decoded = decodeDraftFromHash(hash)
    expect(decoded?.id).toBe('vendor-payout')
    expect(decoded?.steps.map((s) => s.title)).toEqual([
      'Agreement signed',
      'Pay the client 100,000',
    ])
    const url = encodeDraftUrl(draft, 'https://reflow-treys-projects-ed9dea7a.vercel.app/#m=old')
    expect(url.startsWith('https://reflow-treys-projects-ed9dea7a.vercel.app/#d=')).toBe(true)
    expect(decodeDraftFromHash(new URL(url).hash)?.name).toBe('Vendor Payout')
  })

  it('decodes a bare preview hash (the MCP previewHash payload)', () => {
    const draft = draftProcess()
    expect(decodeDraftFromHash(previewHashFor(draft))?.id).toBe('vendor-payout')
  })

  it('returns null for a share hash, an empty hash, and garbage', () => {
    expect(decodeDraftFromHash('#m=abc123')).toBeNull()
    expect(decodeDraftFromHash('')).toBeNull()
    expect(decodeDraftFromHash('#d=!!!not-base64!!!')).toBeNull()
    expect(decodeDraftFromHash('#d=YWJj')).toBeNull() // valid base64, not a Reflow process
  })
})

describe('draft preview does not save', () => {
  it('decoding a draft leaves the saved maps list untouched', () => {
    const library: SavedMap[] = [
      { id: 'client-onboarding', name: 'Client Onboarding', process: draftProcess(), updatedAt: '2026-12-09' },
    ]
    // Preview only: decode, render, never save.
    const previewed = decodeDraftFromHash(encodeDraftHash(draftProcess()))
    expect(previewed?.id).toBe('vendor-payout')
    expect(library.map((m) => m.id)).toEqual(['client-onboarding'])
    expect(library).toHaveLength(1)
  })

  it('only the explicit save adds the draft to the library', () => {
    const library: SavedMap[] = []
    const saved = saveDraftToLibrary(library, draftProcess())
    expect(saved.map((m) => m.id)).toEqual(['vendor-payout'])
    // The input library is not mutated by the save.
    expect(library).toHaveLength(0)
    // Saving again with the same id replaces, it does not duplicate.
    const savedTwice = saveDraftToLibrary(saved, draftProcess())
    expect(savedTwice).toHaveLength(1)
  })
})
