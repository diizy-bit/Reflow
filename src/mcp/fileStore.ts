/**
 * File-backed shared map store — the piece read-only v0.4.0 was missing.
 *
 * User maps live as one portable-JSON file per map in `maps/` at the repo
 * root (`maps/<id>.json`, schema `reflow-process/1` — the same JSON the
 * web app exports and imports). The MCP server reads them from disk, so
 * Claude can finally see a map built in the web app, not just the three
 * bundled samples. Approved proposals write back here too.
 *
 * Layout:
 *   maps/<id>.json        one map per file, portable JSON (committed)
 *   maps/.proposals.json  staged proposals (gitignored — transient)
 *   maps/README.md        the source-of-truth doc for humans
 *
 * Rules:
 * - The three bundled samples are always listed. A file with the same id
 *   as a sample wins — that is how an approved change to a sample map is
 *   stored (the bundled sample in `src/data/samples.ts` is never edited).
 * - A file that is not valid Reflow JSON is skipped on list (and named on
 *   stderr) and throws a clear error on get. It never breaks the server.
 * - `save` writes atomically (temp file + rename) and only accepts ids
 *   safe as filenames.
 *
 * The web app is a static Vercel site with no backend, so it cannot read
 * this directory directly — the app path is Export JSON → save the file
 * into `maps/` (or Import JSON file ← `maps/<id>.json` after an approval).
 * See `maps/README.md`.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { SAMPLE_PROCESSES } from '../data/samples'
import { processFromJson, processToJson } from '../model/schema'
import type { Process } from '../model/types'
import type { MapStore } from './tools'

export interface WritableMapStore extends MapStore {
  /** Persist a map to `maps/<id>.json`. Returns the path written. */
  save(process: Process): string
}

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** Default maps directory: `maps/` at the repo root, or `REFLOW_MAPS_DIR`. */
export function defaultMapsDir(): string {
  if (process.env.REFLOW_MAPS_DIR) return path.resolve(process.env.REFLOW_MAPS_DIR)
  // This file lives in src/mcp/ (source, root is 2 up) or in
  // packages/mcp/dist/ (bundle, root is 3 up). Pick the ancestor that
  // actually looks like the Reflow repo (has package.json + src/mcp).
  const here = path.dirname(fileURLToPath(import.meta.url))
  for (const candidate of [
    path.resolve(here, '..', '..', '..'),
    path.resolve(here, '..', '..'),
    path.resolve(here, '..'),
  ]) {
    if (
      existsSync(path.join(candidate, 'package.json')) &&
      existsSync(path.join(candidate, 'src', 'mcp'))
    ) {
      return path.join(candidate, 'maps')
    }
  }
  return path.resolve(process.cwd(), 'maps')
}

export function ensureMapsDir(mapsDir: string): void {
  mkdirSync(mapsDir, { recursive: true })
}

interface ReadAll {
  processes: Process[]
  invalid: string[]
}

function readAll(mapsDir: string): ReadAll {
  const processes: Process[] = []
  const invalid: string[] = []
  if (!existsSync(mapsDir)) return { processes, invalid }
  const files = readdirSync(mapsDir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('.'))
    .sort()
  for (const file of files) {
    try {
      const process = processFromJson(readFileSync(path.join(mapsDir, file), 'utf8'))
      if (!process.id || typeof process.id !== 'string' || !Array.isArray(process.steps)) {
        throw new Error('missing id or steps array')
      }
      processes.push(process)
    } catch (err) {
      invalid.push(file)
      console.error(`[reflow] ignoring invalid map file maps/${file}: ${(err as Error).message}`)
    }
  }
  return { processes, invalid }
}

/**
 * A store backed by `maps/*.json` plus the bundled samples. Files win
 * over samples on id clash. Every call re-reads the directory, so a file
 * dropped into `maps/` is visible to the next tool call with no restart.
 */
export function createFileMapStore(mapsDir: string = defaultMapsDir()): WritableMapStore {
  ensureMapsDir(mapsDir)

  function merged(): Process[] {
    const { processes } = readAll(mapsDir)
    const byId = new Map<string, Process>()
    for (const sample of SAMPLE_PROCESSES) byId.set(sample.id, clone(sample))
    for (const process of processes) byId.set(process.id, clone(process))
    return [...byId.values()]
  }

  return {
    list: () => merged(),
    get: (mapId: string) => {
      const found = merged().find((m) => m.id === mapId)
      if (!found) {
        const known = merged().map((m) => m.id).join(', ')
        throw new Error(`Unknown map "${mapId}". Known maps: ${known}.`)
      }
      return found
    },
    save: (process: Process) => {
      if (!SAFE_ID_RE.test(process.id)) {
        throw new Error(
          `Cannot save map id "${process.id}": ids saved to maps/ must match ${SAFE_ID_RE} (letters, digits, - and _).`,
        )
      }
      const filePath = path.join(mapsDir, `${process.id}.json`)
      const tmpPath = `${filePath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      writeFileSync(tmpPath, processToJson(process), 'utf8')
      renameSync(tmpPath, filePath)
      return filePath
    },
  }
}

/** In-memory writable store (tests, and any caller that wants no disk). */
export function createMemoryWritableStore(maps: Process[] = SAMPLE_PROCESSES): WritableMapStore {
  let current = maps.map((m) => clone(m))
  return {
    list: () => current.map((m) => clone(m)),
    get: (mapId: string) => {
      const found = current.find((m) => m.id === mapId)
      if (!found) {
        throw new Error(
          `Unknown map "${mapId}". Known maps: ${current.map((m) => m.id).join(', ')}.`,
        )
      }
      return clone(found)
    },
    save: (process: Process) => {
      const copy = clone(process)
      const index = current.findIndex((m) => m.id === copy.id)
      if (index === -1) current.push(copy)
      else current[index] = copy
      return `memory:${copy.id}`
    },
  }
}
