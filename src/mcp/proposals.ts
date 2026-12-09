/**
 * Write-with-approval proposals for the Reflow MCP server (v0.5.0).
 *
 * There are NO direct mutation tools in this server — no `reorder`,
 * `add_step`, `save`, or `delete`. Claude can only *propose* a change:
 *
 *   propose_reorder / propose_add_step / propose_create_branch
 *     → stage a proposal, run the real audit on the before and after
 *       maps, and return the health change and what breaks. The stored
 *       map is NOT touched.
 *   list_proposals / approve_proposal / reject_proposal
 *     → approve applies the staged change (re-auditing first, and
 *       refusing if the map moved on since the proposal was made);
 *       reject drops it. Nothing is ever applied on creation.
 *
 * A proposal stores the full resulting process, so approval is "write
 * this exact map" — no re-deriving the change at approve time. For
 * reorder/add_step the proposal also records the map's step order at
 * proposal time (`baseFingerprint`); approve refuses with a clear error
 * if the map has changed since, instead of silently clobbering work.
 *
 * Proposals persist to `maps/.proposals.json` (file store) so they
 * survive a server restart; the in-memory store is for tests.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { runAudit, type AuditResult } from '../audit/engine'
import { compareBranches, createBranch, type Branch, type BranchComparison } from '../model/branches'
import { processToJson } from '../model/schema'
import type { Process, ProcessStep, StepType } from '../model/types'
import type { MapStore } from './tools'
import type { WritableMapStore } from './fileStore'

export const PROPOSAL_TOOL_NAMES = [
  'reflow.propose_reorder',
  'reflow.propose_add_step',
  'reflow.propose_create_branch',
  'reflow.propose_create_map',
  'reflow.compare_branches',
  'reflow.list_proposals',
  'reflow.approve_proposal',
  'reflow.reject_proposal',
] as const

export type ProposalKind = 'reorder' | 'add_step' | 'create_branch' | 'create_map'
export type ProposalStatus = 'pending' | 'approved' | 'rejected'

export interface Proposal {
  id: string
  kind: ProposalKind
  /** Map the proposal was made against (the parent, for branches). */
  mapId: string
  /** Where the result lands on approval: same id, or a new id for branches. */
  resultMapId: string
  description: string
  status: ProposalStatus
  createdAt: string
  decidedAt: string | null
  /** Step ids in order at proposal time; approve refuses if this moved. */
  baseFingerprint: string
  beforeHealth: number
  afterHealth: number
  healthDelta: number
  beforeErrors: number
  afterErrors: number
  /** The full map as it would look after approval. */
  resultProcess: Process
}

export interface ProposalStore {
  create(proposal: Proposal): Proposal
  list(status?: ProposalStatus): Proposal[]
  get(id: string): Proposal
  update(proposal: Proposal): void
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

function newProposalId(): string {
  return `prop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function fingerprint(process: Process): string {
  return process.steps.map((s) => s.id).join('|')
}

function auditSummary(audit: AuditResult): {
  health: number
  errors: number
  warnings: number
  findings: AuditResult['findings']
} {
  return {
    health: audit.health,
    errors: audit.errors.length,
    warnings: audit.warnings.length,
    findings: audit.findings,
  }
}

export function createMemoryProposalStore(): ProposalStore {
  let proposals: Proposal[] = []
  return {
    create: (p) => {
      proposals.push(clone(p))
      return clone(p)
    },
    list: (status) =>
      proposals.filter((p) => !status || p.status === status).map((p) => clone(p)),
    get: (id) => {
      const found = proposals.find((p) => p.id === id)
      if (!found) {
        throw new Error(
          `Unknown proposal "${id}". Known proposals: ${proposals.map((p) => p.id).join(', ') || '(none)'}.`,
        )
      }
      return clone(found)
    },
    update: (p) => {
      const index = proposals.findIndex((x) => x.id === p.id)
      if (index === -1) throw new Error(`Unknown proposal "${p.id}".`)
      proposals[index] = clone(p)
    },
  }
}

export const PROPOSALS_FILENAME = '.proposals.json'

/** File-backed proposal store: `maps/.proposals.json` (gitignored). */
export function createFileProposalStore(mapsDir: string): ProposalStore {
  mkdirSync(mapsDir, { recursive: true })
  const filePath = path.join(mapsDir, PROPOSALS_FILENAME)

  function read(): Proposal[] {
    if (!existsSync(filePath)) return []
    try {
      const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Proposal[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      console.error(`[reflow] proposals file ${filePath} is corrupt — starting empty`)
      return []
    }
  }

  function write(proposals: Proposal[]): void {
    const tmp = `${filePath}.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    writeFileSync(tmp, JSON.stringify(proposals, null, 2), 'utf8')
    renameSync(tmp, filePath)
  }

  return {
    create: (p) => {
      const proposals = read()
      proposals.push(clone(p))
      write(proposals)
      return clone(p)
    },
    list: (status) => read().filter((p) => !status || p.status === status),
    get: (id) => {
      const found = read().find((p) => p.id === id)
      if (!found) {
        throw new Error(
          `Unknown proposal "${id}". Known proposals: ${read().map((p) => p.id).join(', ') || '(none)'}.`,
        )
      }
      return clone(found)
    },
    update: (p) => {
      const proposals = read()
      const index = proposals.findIndex((x) => x.id === p.id)
      if (index === -1) throw new Error(`Unknown proposal "${p.id}".`)
      proposals[index] = clone(p)
      write(proposals)
    },
  }
}

/** Public summary of a proposal: everything except the full result JSON. */
export function proposalSummary(p: Proposal): Omit<Proposal, 'resultProcess'> & {
  resultStepTitles: string[]
} {
  const { resultProcess, ...rest } = p
  return { ...rest, resultStepTitles: resultProcess.steps.map((s) => s.title) }
}

export interface ProposalResult {
  proposal: Omit<Proposal, 'resultProcess'> & { resultStepTitles: string[] }
  resultProcess: Process
  applied: false
  /** null for create_map: there is no before map — the draft IS the map. */
  before: ReturnType<typeof auditSummary> | null
  after: ReturnType<typeof auditSummary>
  healthDelta: number
  wouldBreak: boolean
  /** create_map only: base64url of the draft's portable JSON. The user
   *  previews the draft in Reflow at `<app>/#d=<previewHash>` — full
   *  timeline, cards, and audit — before anything is saved. */
  previewHash?: string
}

function stageProposal(
  store: ProposalStore,
  fields: Omit<
    Proposal,
    'id' | 'status' | 'createdAt' | 'decidedAt' | 'beforeHealth' | 'afterHealth' | 'healthDelta' | 'beforeErrors' | 'afterErrors'
  >,
  before: Process | null,
): ProposalResult {
  const beforeAudit = before ? runAudit(before) : null
  const afterAudit = runAudit(fields.resultProcess)
  const proposal: Proposal = {
    ...fields,
    id: newProposalId(),
    status: 'pending',
    createdAt: new Date().toISOString(),
    decidedAt: null,
    beforeHealth: beforeAudit ? beforeAudit.health : 0,
    afterHealth: afterAudit.health,
    healthDelta: beforeAudit ? afterAudit.health - beforeAudit.health : afterAudit.health,
    beforeErrors: beforeAudit ? beforeAudit.errors.length : 0,
    afterErrors: afterAudit.errors.length,
  }
  store.create(proposal)
  return {
    proposal: proposalSummary(proposal),
    resultProcess: clone(proposal.resultProcess),
    applied: false,
    before: beforeAudit ? auditSummary(beforeAudit) : null,
    after: auditSummary(afterAudit),
    healthDelta: proposal.healthDelta,
    wouldBreak: beforeAudit ? afterAudit.health < beforeAudit.health : false,
  }
}

export interface MoveInput {
  stepId: string
  moveToIndex: number
}

export interface NewStepInput {
  title: string
  owner?: string
  system?: string
  type?: StepType
  durationMinutes?: number
  inputs?: string[]
  outputs?: string[]
}

const STEP_TYPES: StepType[] = ['task', 'approval', 'decision', 'payment', 'communication', 'automated']

function buildStep(input: NewStepInput): ProcessStep {
  if (!input.title || !input.title.trim()) {
    throw new Error('New step needs a non-empty title.')
  }
  const type = input.type ?? 'task'
  if (!STEP_TYPES.includes(type)) {
    throw new Error(`Unknown step type "${type}". Valid types: ${STEP_TYPES.join(', ')}.`)
  }
  const duration = input.durationMinutes ?? 30
  if (!Number.isFinite(duration) || duration < 0) {
    throw new Error('durationMinutes must be a number >= 0.')
  }
  return {
    id: `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    owner: input.owner ?? '',
    system: input.system ?? 'Manual',
    type,
    durationMinutes: duration,
    inputs: input.inputs ?? [],
    outputs: input.outputs ?? [],
  }
}

function applyMoves(steps: ProcessStep[], moves: MoveInput[]): ProcessStep[] {
  const result = steps.map((s) => ({ ...s }))
  for (const move of moves) {
    const from = result.findIndex((s) => s.id === move.stepId)
    if (from === -1) {
      throw new Error(
        `Unknown step "${move.stepId}". Steps: ${result.map((s) => s.id).join(', ')}.`,
      )
    }
    if (!Number.isInteger(move.moveToIndex) || move.moveToIndex < 0 || move.moveToIndex >= result.length) {
      throw new Error(
        `moveToIndex must be an integer from 0 to ${result.length - 1} (the map has ${result.length} steps).`,
      )
    }
    const [moved] = result.splice(from, 1)
    result.splice(move.moveToIndex, 0, moved)
  }
  return result
}

/**
 * Stage a reorder proposal. Returns the before/after audit and the health
 * change. The stored map is NOT changed — call approve_proposal after the
 * user says yes.
 */
export function proposeReorder(
  mapId: string,
  stepId: string,
  moveToIndex: number,
  store: MapStore,
  proposals: ProposalStore,
): ProposalResult {
  const process = store.get(mapId)
  const steps = applyMoves(process.steps, [{ stepId, moveToIndex }])
  const fromIndex = process.steps.findIndex((s) => s.id === stepId)
  const moved = process.steps[fromIndex]
  const resultProcess: Process = { ...process, steps }
  return stageProposal(
    proposals,
    {
      kind: 'reorder',
      mapId: process.id,
      resultMapId: process.id,
      description: `Move "${moved.title}" from position ${fromIndex + 1} to ${moveToIndex + 1} in "${process.name}"`,
      baseFingerprint: fingerprint(process),
      resultProcess,
    },
    process,
  )
}

/**
 * Stage a proposal to add a step. `position` is the 0-based index to
 * insert at (0 = first, steps.length = append at the end). The stored
 * map is NOT changed.
 */
export function proposeAddStep(
  mapId: string,
  step: NewStepInput,
  position: number,
  store: MapStore,
  proposals: ProposalStore,
): ProposalResult {
  const process = store.get(mapId)
  if (!Number.isInteger(position) || position < 0 || position > process.steps.length) {
    throw new Error(
      `position must be an integer from 0 to ${process.steps.length} (the map has ${process.steps.length} steps; ${process.steps.length} appends at the end).`,
    )
  }
  const newStep = buildStep(step)
  const steps = process.steps.map((s) => ({ ...s }))
  steps.splice(position, 0, newStep)
  const resultProcess: Process = { ...process, steps }
  return stageProposal(
    proposals,
    {
      kind: 'add_step',
      mapId: process.id,
      resultMapId: process.id,
      description: `Add step "${newStep.title}" at position ${position + 1} in "${process.name}"`,
      baseFingerprint: fingerprint(process),
      resultProcess,
    },
    process,
  )
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/**
 * Stage a what-if branch: a full copy of the map under a new id, with
 * optional moves / added steps applied to the copy only. The original map
 * is NOT changed, and the branch is NOT saved until approve_proposal —
 * approving it writes `maps/<new-id>.json`, which list_maps then shows.
 */
export function proposeCreateBranch(
  mapId: string,
  branchName: string,
  moves: MoveInput[],
  addSteps: { step: NewStepInput; position: number }[],
  store: MapStore,
  proposals: ProposalStore,
): ProposalResult {
  const process = store.get(mapId)
  if (!branchName || !branchName.trim()) {
    throw new Error('A branch needs a non-empty name.')
  }
  const branch: Branch = createBranch(process, branchName.trim(), process.name)
  let steps = branch.process.steps
  if (moves.length > 0) steps = applyMoves(steps, moves)
  for (const add of addSteps) {
    if (!Number.isInteger(add.position) || add.position < 0 || add.position > steps.length) {
      throw new Error(`addSteps position must be an integer from 0 to ${steps.length}.`)
    }
    steps = steps.map((s) => ({ ...s }))
    steps.splice(add.position, 0, buildStep(add.step))
  }
  const resultMapId = `${process.id}--${slugify(branchName.trim()) || 'branch'}`
  const resultProcess: Process = {
    ...branch.process,
    id: resultMapId,
    name: branchName.trim(),
    steps,
  }
  // Refuse to stage a branch whose id already exists — approval would
  // otherwise overwrite a map. That includes a branch already staged
  // (pending) but not yet saved, which the store cannot see yet.
  try {
    store.get(resultMapId)
    throw new Error(
      `A map with id "${resultMapId}" already exists. Pick a different branch name.`,
    )
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('A map with id')) throw err
    // Unknown map = free id, as expected.
  }
  if (proposals.list('pending').some((p) => p.resultMapId === resultMapId)) {
    throw new Error(
      `A branch proposal for "${resultMapId}" is already pending. Approve or reject it first, or pick a different branch name.`,
    )
  }
  return stageProposal(
    proposals,
    {
      kind: 'create_branch',
      mapId: process.id,
      resultMapId,
      description: `Branch "${process.name}" as "${branchName.trim()}"${moves.length || addSteps.length ? ' with changes' : ''} (what-if — original untouched)`,
      baseFingerprint: fingerprint(process),
      resultProcess,
    },
    process,
  )
}

export interface CreateMapInput {
  /** Clear name for the new map, e.g. "Vendor onboarding". Becomes its id (slugified). */
  name: string
  description?: string
  /** The full draft, in order. Claude drafts these from the user's plain
   *  description, doc, or pasted list of steps — owners, inputs/outputs,
   *  and durations where the user gave them. */
  steps: NewStepInput[]
  /** Where the draft came from, e.g. "SOP pasted by the user" or
   *  "user's description in chat". Recorded on the proposal only. */
  source?: string
}

/**
 * Stage a brand-new map, created from nothing — no parent map, no
 * existing file. Claude drafts the full portable-JSON process from
 * the user's description / doc / step list, the real audit runs on
 * the draft, and the draft is staged as a proposal. NOTHING is saved
 * until approve_proposal, after the user approves in chat: approving
 * writes the new map (owned by that user in the hosted store, or
 * maps/<id>.json in the shared file store). Rejecting drops the draft.
 *
 * There is no before map, so the result reports before: null and
 * healthDelta = the draft's health. A draft with an ungated
 * "Pay the client 100,000" scores 57/100 with 2 errors — the audit
 * does not silently pass a bad draft.
 */
export function proposeCreateMap(
  input: CreateMapInput,
  store: MapStore,
  proposals: ProposalStore,
): ProposalResult {
  if (!input.name || !input.name.trim()) {
    throw new Error('A new map needs a non-empty name.')
  }
  if (!Array.isArray(input.steps) || input.steps.length === 0) {
    throw new Error('A new map needs at least one step — draft the steps from the user\'s description or document first.')
  }
  const resultMapId = slugify(input.name.trim())
  if (!resultMapId) {
    throw new Error(`Could not make a map id from name "${input.name}" — use letters or numbers.`)
  }
  // Refuse to stage a map whose id already exists — approval would
  // otherwise overwrite a map. Same guard as create_branch, plus the
  // pending-proposal check (the store cannot see a staged draft yet).
  try {
    store.get(resultMapId)
    throw new Error(
      `A map with id "${resultMapId}" already exists. Pick a different name for the new map.`,
    )
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('A map with id')) throw err
    // Unknown map = free id, as expected.
  }
  if (proposals.list('pending').some((p) => p.resultMapId === resultMapId)) {
    throw new Error(
      `A create-map proposal for "${resultMapId}" is already pending. Approve or reject it first, or pick a different name.`,
    )
  }
  const resultProcess: Process = {
    id: resultMapId,
    name: input.name.trim(),
    description: input.description ?? '',
    steps: input.steps.map((s) => buildStep(s)),
  }
  const staged = stageProposal(
    proposals,
    {
      kind: 'create_map',
      mapId: resultMapId,
      resultMapId,
      description:
        `Create new map "${input.name.trim()}" from scratch (${resultProcess.steps.length} steps)` +
        (input.source ? ` — built from: ${input.source}` : ''),
      baseFingerprint: '',
      resultProcess,
    },
    null,
  )
  // Preview link payload: the draft's portable JSON as base64url, so
  // the user can see it visualized in Reflow (`<app>/#d=<hash>`)
  // before approving. Same encoding as src/library/draft.ts.
  staged.previewHash = Buffer.from(processToJson(resultProcess), 'utf8').toString('base64url')
  return staged
}

/** Compare two maps, or a map against a pending branch proposal. */
export function compareBranchesTool(
  mapIdA: string,
  mapIdB: string | null,
  proposalId: string | null,
  store: MapStore,
  proposals: ProposalStore,
): BranchComparison & { mapA: string; mapB: string } {
  const processA = store.get(mapIdA)
  let branchB: Branch
  let nameB: string
  if (proposalId) {
    const proposal = proposals.get(proposalId)
    if (proposal.kind !== 'create_branch') {
      throw new Error(`Proposal "${proposalId}" is a ${proposal.kind} proposal, not a branch.`)
    }
    branchB = {
      id: proposal.id,
      name: proposal.resultProcess.name,
      process: clone(proposal.resultProcess),
      createdAt: proposal.createdAt,
      parentName: processA.name,
    }
    nameB = proposal.resultProcess.name
  } else if (mapIdB) {
    const processB = store.get(mapIdB)
    branchB = {
      id: processB.id,
      name: processB.name,
      process: clone(processB),
      createdAt: new Date().toISOString(),
      parentName: processA.name,
    }
    nameB = processB.name
  } else {
    throw new Error('compare_branches needs mapIdB or a branch proposalId.')
  }
  const branchA: Branch = {
    id: processA.id,
    name: processA.name,
    process: clone(processA),
    createdAt: new Date().toISOString(),
    parentName: null,
  }
  return { mapA: processA.name, mapB: nameB, ...compareBranches(branchA, branchB) }
}

export function listProposals(
  status: ProposalStatus | undefined,
  proposals: ProposalStore,
): { proposals: (Omit<Proposal, 'resultProcess'> & { resultStepTitles: string[] })[] } {
  return { proposals: proposals.list(status).map(proposalSummary) }
}

export interface ApplyResult {
  applied: true
  proposalId: string
  kind: ProposalKind
  mapId: string
  resultMapId: string
  savedTo: string
  /** null for create_map: there was no before map. */
  before: ReturnType<typeof auditSummary> | null
  after: ReturnType<typeof auditSummary>
  healthDelta: number
  wouldBreak: boolean
}

/**
 * Apply a staged proposal — only after the user has explicitly approved
 * it. Re-runs the real audit on the current map and on the staged result,
 * refuses if the map moved on since the proposal was made (stale
 * fingerprint), and writes the result to the shared store.
 */
export function approveProposal(
  proposalId: string,
  store: WritableMapStore,
  proposals: ProposalStore,
): ApplyResult {
  const proposal = proposals.get(proposalId)
  if (proposal.status !== 'pending') {
    throw new Error(
      `Proposal "${proposalId}" is already ${proposal.status} (decided ${proposal.decidedAt ?? 'unknown'}). Only pending proposals can be approved.`,
    )
  }
  if (proposal.kind === 'create_branch' || proposal.kind === 'create_map') {
    try {
      store.get(proposal.resultMapId)
      throw new Error(
        `Cannot approve: a map with id "${proposal.resultMapId}" already exists. Reject this proposal and re-propose with a different ${proposal.kind === 'create_map' ? 'name' : 'branch name'}.`,
      )
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Cannot approve')) throw err
    }
    // create_branch has a parent map to audit as "before"; create_map
    // has no before map — the draft IS the map.
    const before =
      proposal.kind === 'create_branch' ? auditSummary(runAudit(store.get(proposal.mapId))) : null
    const after = runAudit(proposal.resultProcess)
    const savedTo = store.save(proposal.resultProcess)
    proposal.status = 'approved'
    proposal.decidedAt = new Date().toISOString()
    proposals.update(proposal)
    return {
      applied: true,
      proposalId: proposal.id,
      kind: proposal.kind,
      mapId: proposal.mapId,
      resultMapId: proposal.resultMapId,
      savedTo,
      before,
      after: auditSummary(after),
      healthDelta: before ? after.health - before.health : after.health,
      wouldBreak: before ? after.health < before.health : false,
    }
  }
  // reorder / add_step: the target map must still be exactly what the
  // proposal was made against — otherwise approving would clobber work.
  const current = store.get(proposal.mapId)
  if (fingerprint(current) !== proposal.baseFingerprint) {
    throw new Error(
      `Map "${proposal.mapId}" changed since proposal "${proposalId}" was created — the proposal is stale. Reject it and ask Claude to re-propose against the current map.`,
    )
  }
  const before = runAudit(current)
  const after = runAudit(proposal.resultProcess)
  const savedTo = store.save(proposal.resultProcess)
  proposal.status = 'approved'
  proposal.decidedAt = new Date().toISOString()
  proposals.update(proposal)
  return {
    applied: true,
    proposalId: proposal.id,
    kind: proposal.kind,
    mapId: proposal.mapId,
    resultMapId: proposal.resultMapId,
    savedTo,
    before: auditSummary(before),
    after: auditSummary(after),
    healthDelta: after.health - before.health,
    wouldBreak: after.health < before.health,
  }
}

/** Drop a staged proposal. The stored map is never touched. */
export function rejectProposal(
  proposalId: string,
  proposals: ProposalStore,
): { rejected: true; proposalId: string; kind: ProposalKind; description: string } {
  const proposal = proposals.get(proposalId)
  if (proposal.status !== 'pending') {
    throw new Error(
      `Proposal "${proposalId}" is already ${proposal.status}. Only pending proposals can be rejected.`,
    )
  }
  proposal.status = 'rejected'
  proposal.decidedAt = new Date().toISOString()
  proposals.update(proposal)
  return {
    rejected: true,
    proposalId: proposal.id,
    kind: proposal.kind,
    description: proposal.description,
  }
}
