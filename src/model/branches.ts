/**
 * Branches — named what-if versions of a map.
 *
 * A branch is a full copy of a process. Edit it independently, compare
 * it against another branch, and promote it to Main when it wins. The
 * "Main" branch is the live map; branches never touch it until promoted.
 */
import type { Process } from './types'
import { runAudit } from '../audit/engine'

export interface Branch {
  id: string
  name: string
  process: Process
  createdAt: string
  parentName: string | null
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export function createBranch(from: Process, name: string, parentName: string): Branch {
  return {
    id: `branch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `Branch ${new Date().toLocaleTimeString()}`,
    process: clone(from),
    createdAt: new Date().toISOString(),
    parentName,
  }
}

export interface BranchComparison {
  healthA: number
  healthB: number
  healthDelta: number
  durationA: number
  durationB: number
  handoffsA: number
  handoffsB: number
  errorsA: number
  errorsB: number
  warningsA: number
  warningsB: number
  stepsA: number
  stepsB: number
  onlyInA: string[]
  onlyInB: string[]
  movedSteps: string[]
  orderChanged: boolean
}

export function compareBranches(a: Branch, b: Branch): BranchComparison {
  const auditA = runAudit(a.process)
  const auditB = runAudit(b.process)
  const titlesA = a.process.steps.map((s) => s.title)
  const titlesB = b.process.steps.map((s) => s.title)
  const setA = new Set(titlesA)
  const setB = new Set(titlesB)
  const movedSteps = titlesA.filter(
    (t) => setB.has(t) && titlesA.indexOf(t) !== titlesB.indexOf(t),
  )
  return {
    healthA: auditA.health,
    healthB: auditB.health,
    healthDelta: auditB.health - auditA.health,
    durationA: auditA.totalDurationMinutes,
    durationB: auditB.totalDurationMinutes,
    handoffsA: auditA.handoffCount,
    handoffsB: auditB.handoffCount,
    errorsA: auditA.errors.length,
    errorsB: auditB.errors.length,
    warningsA: auditA.warnings.length,
    warningsB: auditB.warnings.length,
    stepsA: titlesA.length,
    stepsB: titlesB.length,
    onlyInA: titlesA.filter((t) => !setB.has(t)),
    onlyInB: titlesB.filter((t) => !setA.has(t)),
    movedSteps,
    orderChanged: movedSteps.length > 0,
  }
}

/** Promote a branch to Main: returns the new Main process. Branches list
 *  itself is unchanged — the caller keeps the branch for the record. */
export function promoteBranch(branch: Branch): Process {
  const promoted = clone(branch.process)
  promoted.id = 'main'
  return promoted
}
