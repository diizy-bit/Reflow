/**
 * Unsaved draft preview (v0.6.0) — see a map in Reflow before it exists.
 *
 * When Claude drafts a new map from a description, the user must see
 * it as a full Reflow timeline — cards, flow, arrows, audit score —
 * BEFORE anything is saved. The draft travels as a URL hash, not as
 * stored state:
 *
 *   https://<app>/#d=<base64url of the portable process JSON>
 *
 * Opening that link loads the draft into the canvas in preview mode.
 * Preview mode writes NOTHING: no localStorage autosave, no library
 * entry, no Supabase row. The draft only lands when the user hits
 * "Save draft" in the app (or says "save" in chat, which approves
 * the proposal). Discard — or just closing the tab — and it is gone.
 *
 * This module is pure (no localStorage, no network) so the guarantee
 * is testable: decoding a draft never saves it; only the explicit
 * `saveDraftToLibrary` call produces a library entry.
 */
import { processFromJson, processToJson } from '../model/schema'
import type { Process } from '../model/types'
import type { SavedMap } from './store'

function toBase64Url(json: string): string {
  return btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function fromBase64Url(b64: string): string {
  return decodeURIComponent(
    escape(atob(b64.replace(/-/g, '+').replace(/_/g, '/'))),
  )
}

/** The bare base64url payload for a draft process (what the MCP
 *  server puts in `previewHash`). */
export function previewHashFor(process: Process): string {
  return toBase64Url(processToJson(process))
}

/** Full hash for a draft link: `#d=<base64url JSON>`. */
export function encodeDraftHash(process: Process): string {
  return `#d=${previewHashFor(process)}`
}

/** Full shareable draft URL. */
export function encodeDraftUrl(process: Process, baseUrl: string): string {
  return `${baseUrl.split('#')[0]}${encodeDraftHash(process)}`
}

/** Decode a draft from a URL hash (`#d=…`) or a bare preview hash.
 *  Returns null for anything else — including the share hash `#m=`. */
export function decodeDraftFromHash(hash: string): Process | null {
  const bare = hash.startsWith('#d=') ? hash.slice(3) : hash.startsWith('#') ? null : hash
  if (!bare || !/^[A-Za-z0-9\-_]+$/.test(bare)) return null
  try {
    return processFromJson(fromBase64Url(bare))
  } catch {
    return null
  }
}

/**
 * The Save action, as a pure function: returns a new library with
 * the draft added (or replaced, if an entry with the same id already
 * exists). Previewing a draft never calls this — only the explicit
 * Save button in the app does.
 */
export function saveDraftToLibrary(library: SavedMap[], draft: Process): SavedMap[] {
  const entry: SavedMap = {
    id: draft.id,
    name: draft.name,
    process: JSON.parse(JSON.stringify(draft)) as Process,
    updatedAt: new Date().toISOString(),
  }
  const withoutSameId = library.filter((m) => m.id !== draft.id)
  return [entry, ...withoutSameId]
}
