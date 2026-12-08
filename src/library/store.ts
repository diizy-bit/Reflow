/**
 * Saving, sharing and the portable-JSON contract.
 *
 * Reflow has no backend in v0.2 and no account. Maps live in the browser:
 *  - the current workspace autosaves to localStorage,
 *  - named maps save to a local library (also localStorage),
 *  - Share encodes the whole process JSON in the URL hash, so opening
 *    the link loads that exact map — no server, no account, no lock-in.
 *
 * The same JSON file opens in Reflow, in Claude (via the Skill in
 * src/ai/SKILL.md) and in ChatGPT (via the Custom GPT in src/ai/CHATGPT.md).
 */
import type { Process } from '../model/types'
import { processFromJson, processToJson } from '../model/schema'

export interface SavedMap {
  id: string
  name: string
  process: Process
  updatedAt: string
}

const LIBRARY_KEY = 'reflow.maps.v1'
const WORKSPACE_KEY = 'reflow.workspace.v1'

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function loadLibrary(): SavedMap[] {
  return readJson<SavedMap[]>(LIBRARY_KEY) ?? []
}

export function saveLibrary(maps: SavedMap[]): void {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(maps))
  } catch {
    // Storage full / private mode — library just won't persist.
  }
}

export interface WorkspaceState {
  process: Process
  view: string
  savedAt: string
}

export function loadWorkspace(): WorkspaceState | null {
  return readJson<WorkspaceState>(WORKSPACE_KEY)
}

export function saveWorkspace(state: WorkspaceState): void {
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(state))
  } catch {
    // Ignore — autosave is best-effort.
  }
}

/** Encode a process into a shareable URL hash: #m=<base64url JSON>. */
export function encodeShareUrl(process: Process, baseUrl: string): string {
  const json = processToJson(process)
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  const base = baseUrl.split('#')[0]
  return `${base}#m=${b64}`
}

/** Decode a shared map from the current URL hash, or null. */
export function decodeShareFromHash(hash: string): Process | null {
  const m = hash.match(/#m=([A-Za-z0-9\-_]+)/)
  if (!m) return null
  try {
    const json = decodeURIComponent(
      escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))),
    )
    return processFromJson(json)
  } catch {
    return null
  }
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
