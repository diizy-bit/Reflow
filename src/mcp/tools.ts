/**
 * Reflow MCP tools — READ-ONLY handlers (no MCP SDK imports here).
 *
 * These are the pure functions behind the MCP server in `server.ts`.
 * They read maps and run the audit engine; they never create, edit,
 * delete, reorder, or save anything. `what_breaks_if` simulates a move
 * on a copy and reports the new audit — the original map is untouched.
 *
 * Map source: the sample maps bundled in `src/data/samples.ts`.
 * User maps live in the browser's localStorage, which a local server
 * process cannot read — that is a deliberate, documented limit of
 * read-only v0.4.0, not a bug. A custom map set can be injected via
 * `createMapStore(maps)` (used by tests); the stdio server uses the
 * bundled samples.
 */
import { runAudit, type AuditResult } from '../audit/engine'
import { SAMPLE_PROCESSES } from '../data/samples'
import { processToJson } from '../model/schema'
import { totalDurationMinutes, handoffCount, type Process, type ProcessStep } from '../model/types'

export const READ_ONLY_TOOL_NAMES = [
  'reflow.list_maps',
  'reflow.get_map',
  'reflow.audit_map',
  'reflow.explain_step',
  'reflow.what_breaks_if',
] as const

export interface MapSummary {
  id: string
  name: string
  description: string
  stepCount: number
  health: number
  totalDurationMinutes: number
  handoffCount: number
}

export interface MapStore {
  list(): Process[]
  get(mapId: string): Process
}

export function createMapStore(maps: Process[] = SAMPLE_PROCESSES): MapStore {
  return {
    list: () => maps.map((m) => ({ ...m, steps: m.steps.map((s) => ({ ...s })) })),
    get: (mapId: string) => {
      const found = maps.find((m) => m.id === mapId)
      if (!found) {
        throw new Error(
          `Unknown map "${mapId}". Known maps: ${maps.map((m) => m.id).join(', ')}.`,
        )
      }
      return { ...found, steps: found.steps.map((s) => ({ ...s })) }
    },
  }
}

const defaultStore = createMapStore()

export function listMaps(store: MapStore = defaultStore): { maps: MapSummary[] } {
  return {
    maps: store.list().map((process) => {
      const audit = runAudit(process)
      return {
        id: process.id,
        name: process.name,
        description: process.description,
        stepCount: process.steps.length,
        health: audit.health,
        totalDurationMinutes: audit.totalDurationMinutes,
        handoffCount: audit.handoffCount,
      }
    }),
  }
}

export function getMap(mapId: string, store: MapStore = defaultStore): Record<string, unknown> {
  const process = store.get(mapId)
  return JSON.parse(processToJson(process)) as Record<string, unknown>
}

export function auditMap(
  mapId: string,
  store: MapStore = defaultStore,
): AuditResult & { mapId: string; name: string } {
  const process = store.get(mapId)
  const audit = runAudit(process)
  return { mapId: process.id, name: process.name, ...audit }
}

export interface StepExplanation {
  mapId: string
  mapName: string
  step: ProcessStep
  position: number
  stepCount: number
  previousStep: ProcessStep | null
  nextStep: ProcessStep | null
  findings: AuditResult['findings']
  health: number
}

export function explainStep(
  mapId: string,
  stepId: string,
  store: MapStore = defaultStore,
): StepExplanation {
  const process = store.get(mapId)
  const index = process.steps.findIndex((s) => s.id === stepId)
  if (index === -1) {
    throw new Error(
      `Unknown step "${stepId}" in map "${mapId}". Steps: ${process.steps.map((s) => s.id).join(', ')}.`,
    )
  }
  const audit = runAudit(process)
  return {
    mapId: process.id,
    mapName: process.name,
    step: process.steps[index],
    position: index + 1,
    stepCount: process.steps.length,
    previousStep: index > 0 ? process.steps[index - 1] : null,
    nextStep: index < process.steps.length - 1 ? process.steps[index + 1] : null,
    findings: audit.findings.filter((f) => f.stepId === stepId),
    health: audit.health,
  }
}

export interface WhatBreaksIfResult {
  mapId: string
  mapName: string
  stepId: string
  stepTitle: string
  fromPosition: number
  toPosition: number
  simulated: true
  changed: false
  originalHealth: number
  newHealth: number
  healthDelta: number
  wouldBreak: boolean
  errors: AuditResult['findings']
  warnings: AuditResult['findings']
  findings: AuditResult['findings']
}

export function whatBreaksIf(
  mapId: string,
  stepId: string,
  moveToIndex: number,
  store: MapStore = defaultStore,
): WhatBreaksIfResult {
  const process = store.get(mapId)
  const fromIndex = process.steps.findIndex((s) => s.id === stepId)
  if (fromIndex === -1) {
    throw new Error(
      `Unknown step "${stepId}" in map "${mapId}". Steps: ${process.steps.map((s) => s.id).join(', ')}.`,
    )
  }
  if (!Number.isInteger(moveToIndex) || moveToIndex < 0 || moveToIndex >= process.steps.length) {
    throw new Error(
      `moveToIndex must be an integer from 0 to ${process.steps.length - 1} (the map has ${process.steps.length} steps).`,
    )
  }
  // Simulate on a copy — the stored map is never modified.
  const steps = process.steps.map((s) => ({ ...s }))
  const [moved] = steps.splice(fromIndex, 1)
  steps.splice(moveToIndex, 0, moved)
  const simulated: Process = { ...process, steps }
  const original = runAudit(process)
  const after = runAudit(simulated)
  return {
    mapId: process.id,
    mapName: process.name,
    stepId,
    stepTitle: moved.title,
    fromPosition: fromIndex + 1,
    toPosition: moveToIndex + 1,
    simulated: true,
    changed: false,
    originalHealth: original.health,
    newHealth: after.health,
    healthDelta: after.health - original.health,
    wouldBreak: after.health < original.health,
    errors: after.errors,
    warnings: after.warnings,
    findings: after.findings,
  }
}

export { totalDurationMinutes, handoffCount }
