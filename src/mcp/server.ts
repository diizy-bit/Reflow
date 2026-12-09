/**
 * Reflow MCP server — read-only tools + write-with-approval (v0.5.0).
 *
 * Exposes the maps in the shared store (`maps/*.json` plus the bundled
 * samples — see `src/mcp/fileStore.ts`) and the audit engine in
 * `src/audit/engine.ts` to any MCP client (Claude Desktop / Claude Code)
 * over stdio. It uses the user's existing Claude subscription — there is
 * no API key, no Reflow AI tier, and no billing anywhere in this file.
 *
 * Tools:
 *   Read-only (annotated `readOnlyHint: true`):
 *     reflow.list_maps      — maps with health + step count
 *     reflow.get_map        — a map's full portable JSON
 *     reflow.audit_map      — health score + findings, same engine as the app
 *     reflow.explain_step   — one step in context
 *     reflow.what_breaks_if — simulate moving a step, report the new audit.
 *                              Nothing is applied.
 *   Proposals — stage a change, NEVER apply it (annotated readOnlyHint:
 *   false, destructiveHint: false — they write only to the proposals
 *   file, never to a map):
 *     reflow.propose_reorder       — stage moving a step
 *     reflow.propose_add_step      — stage adding a step
 *     reflow.propose_create_branch — stage a what-if branch copy
 *     reflow.propose_create_map    — stage a brand-new map, drafted
 *                                     from a description / doc (no
 *                                     parent map; before: null)
 *     reflow.compare_branches      — compare two maps, or a map vs a
 *                                     staged branch proposal
 *     reflow.list_proposals        — staged proposals and their status
 *   Approval — the ONLY tools that change a map (annotated
 *   destructiveHint: true). Call only after the user explicitly approves:
 *     reflow.approve_proposal — apply a staged proposal: re-audits, then
 *                                writes maps/<id>.json
 *     reflow.reject_proposal  — drop a staged proposal, map untouched
 *
 * There are deliberately NO direct mutation tools: no `reorder`,
 * `add_step`, `save_map`, or `delete_map`. A test asserts none exists.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { createFileMapStore, createMemoryWritableStore, defaultMapsDir, type WritableMapStore } from './fileStore'
import {
  PROPOSAL_TOOL_NAMES,
  approveProposal,
  compareBranchesTool,
  createFileProposalStore,
  createMemoryProposalStore,
  listProposals,
  proposeAddStep,
  proposeCreateBranch,
  proposeCreateMap,
  proposeReorder,
  rejectProposal,
  type ProposalStatus,
  type ProposalStore,
} from './proposals'
import {
  READ_ONLY_TOOL_NAMES,
  auditMap,
  createMapStore,
  explainStep,
  getMap,
  listMaps,
  whatBreaksIf,
  type MapStore,
} from './tools'

export const MCP_SERVER_NAME = 'reflow'
export const MCP_SERVER_VERSION = '0.6.0'

export const TOOL_NAMES = [...READ_ONLY_TOOL_NAMES, ...PROPOSAL_TOOL_NAMES] as const

function textResult(value: unknown): {
  content: { type: 'text'; text: string }[]
} {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] }
}

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/** Stages a proposal: changes staged state, never a map. */
const proposes = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

/** Applies a staged proposal to a map file. Only call after user approval. */
const applies = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const

const stepInputSchema = {
  title: z.string().describe('Step title in plain language, e.g. "Approve payment of $100,000".'),
  owner: z.string().optional().describe('Person or team accountable (empty = unowned).'),
  system: z.string().optional().describe('System that performs it, e.g. "Stripe", "Email", "Manual".'),
  type: z
    .enum(['task', 'approval', 'decision', 'payment', 'communication', 'automated'])
    .optional()
    .describe('Step type; defaults to "task".'),
  durationMinutes: z.number().int().min(0).optional().describe('Duration in minutes; defaults to 30.'),
  inputs: z.array(z.string()).optional().describe('Named inputs this step needs.'),
  outputs: z.array(z.string()).optional().describe('Named outputs this step produces.'),
}

export interface McpServerStores {
  store: WritableMapStore
  proposals: ProposalStore
}

/** Default stores for the real server: files under `maps/`. Tests pass their own. */
export function defaultStores(): McpServerStores {
  const mapsDir = defaultMapsDir()
  return {
    store: createFileMapStore(mapsDir),
    proposals: createFileProposalStore(mapsDir),
  }
}

export function createMcpServer(
  store: MapStore & Partial<WritableMapStore> = createMapStore(),
  proposals: ProposalStore = createMemoryProposalStore(),
): McpServer {
  // Approval needs a store that can save. The read-only in-memory store
  // cannot — so normalize it once into a memory writable store seeded
  // from it, and use that single store for every tool (read and write).
  const writable: WritableMapStore =
    'save' in store && typeof store.save === 'function'
      ? (store as WritableMapStore)
      : createMemoryWritableStore(store.list())
  const effectiveStore: MapStore = writable
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  })

  server.registerTool(
    'reflow.list_maps',
    {
      title: 'List Reflow maps',
      description:
        'List the Reflow process maps this server can read (your maps from maps/*.json plus the bundled samples), with each map\'s health score, step count, total time, and handoff count. Read-only.',
      annotations: readOnly,
    },
    () => textResult(listMaps(effectiveStore)),
  )

  server.registerTool(
    'reflow.get_map',
    {
      title: 'Get a Reflow map',
      description:
        'Return one Reflow map as its full portable JSON (schema reflow-process/1): id, name, description, and the ordered steps with owner, system, type, duration, inputs, and outputs. Order is meaning — step 1 runs before step 2. Read-only.',
      inputSchema: { mapId: z.string().describe('The map id, e.g. "client-onboarding".') },
      annotations: readOnly,
    },
    ({ mapId }) => textResult(getMap(mapId, effectiveStore)),
  )

  server.registerTool(
    'reflow.audit_map',
    {
      title: 'Audit a Reflow map',
      description:
        'Run Reflow\'s audit engine on a map and return its health score (0–100), errors, warnings, and info findings. The audit reads what steps mean, not just whether fields are filled in: a "Pay the client 100,000" step with an owner still flags as high-value money-out with no approval gate (57/100); the same step preceded by an approval from a different owner scores 86/100. Read-only.',
      inputSchema: { mapId: z.string().describe('The map id, e.g. "client-onboarding".') },
      annotations: readOnly,
    },
    ({ mapId }) => textResult(auditMap(mapId, effectiveStore)),
  )

  server.registerTool(
    'reflow.explain_step',
    {
      title: 'Explain one step',
      description:
        'Explain one step in context: the step itself, its position in the map, the steps before and after it, what it needs and produces, and any audit findings attached to it. Read-only.',
      inputSchema: {
        mapId: z.string().describe('The map id, e.g. "client-onboarding".'),
        stepId: z.string().describe('The step id, e.g. "co-4".'),
      },
      annotations: readOnly,
    },
    ({ mapId, stepId }) => textResult(explainStep(mapId, stepId, effectiveStore)),
  )

  server.registerTool(
    'reflow.what_breaks_if',
    {
      title: 'Simulate moving a step',
      description:
        'Simulate moving a step to a new position and report what would break, without changing anything. Returns the original health, the simulated health, the delta, and the simulated audit findings. Use this before proposing a reorder — the map itself is never modified by this tool. Read-only.',
      inputSchema: {
        mapId: z.string().describe('The map id, e.g. "client-onboarding".'),
        stepId: z.string().describe('The step id to move, e.g. "co-4".'),
        moveToIndex: z
          .number()
          .int()
          .describe('0-based position the step would move to in the reordered list.'),
      },
      annotations: readOnly,
    },
    ({ mapId, stepId, moveToIndex }) =>
      textResult(whatBreaksIf(mapId, stepId, moveToIndex, effectiveStore)),
  )

  server.registerTool(
    'reflow.propose_reorder',
    {
      title: 'Propose moving a step',
      description:
        'STAGE a proposal to move a step to a new position — it does NOT change the map. Returns the proposal id, the before/after audit (health, errors, warnings, findings), and the health change, so the user can approve or reject it. Only reflow.approve_proposal, called after the user explicitly approves, applies it. Use reflow.what_breaks_if first when you only want to explore.',
      inputSchema: {
        mapId: z.string().describe('The map id, e.g. "client-onboarding".'),
        stepId: z.string().describe('The step id to move, e.g. "co-4".'),
        moveToIndex: z
          .number()
          .int()
          .describe('0-based position the step would move to in the reordered list.'),
      },
      annotations: proposes,
    },
    ({ mapId, stepId, moveToIndex }) =>
      textResult(proposeReorder(mapId, stepId, moveToIndex, effectiveStore, proposals)),
  )

  server.registerTool(
    'reflow.propose_add_step',
    {
      title: 'Propose adding a step',
      description:
        'STAGE a proposal to add a step at a position — it does NOT change the map. Returns the proposal id, the before/after audit, and the health change, so the user can approve or reject it. Only reflow.approve_proposal, called after the user explicitly approves, applies it.',
      inputSchema: {
        mapId: z.string().describe('The map id, e.g. "client-onboarding".'),
        step: z.object(stepInputSchema).describe('The step to add.'),
        position: z
          .number()
          .int()
          .describe('0-based index to insert at (0 = first; steps.length = append at the end).'),
      },
      annotations: proposes,
    },
    ({ mapId, step, position }) =>
      textResult(proposeAddStep(mapId, step, position, effectiveStore, proposals)),
  )

  server.registerTool(
    'reflow.propose_create_branch',
    {
      title: 'Propose a what-if branch',
      description:
        'STAGE a what-if branch: a full copy of a map under a new id, with optional moves and/or added steps applied to the COPY only. The original map is NOT changed, and the branch is NOT saved until reflow.approve_proposal is called after the user explicitly approves — approving writes maps/<new-id>.json. Compare it first with reflow.compare_branches (pass the proposal id).',
      inputSchema: {
        mapId: z.string().describe('The map id to branch, e.g. "client-onboarding".'),
        branchName: z.string().describe('Name for the branch, e.g. "Payment first". Becomes part of the new map id.'),
        moves: z
          .array(
            z.object({
              stepId: z.string(),
              moveToIndex: z.number().int(),
            }),
          )
          .optional()
          .describe('Optional reorders to apply to the branch copy only.'),
        addSteps: z
          .array(
            z.object({
              step: z.object(stepInputSchema),
              position: z.number().int(),
            }),
          )
          .optional()
          .describe('Optional steps to add to the branch copy only.'),
      },
      annotations: proposes,
    },
    ({ mapId, branchName, moves, addSteps }) =>
      textResult(
        proposeCreateBranch(mapId, branchName, moves ?? [], addSteps ?? [], effectiveStore, proposals),
      ),
  )

  server.registerTool(
    'reflow.propose_create_map',
    {
      title: 'Propose a brand-new map',
      description:
        'STAGE a brand-new process map, created from nothing — it does NOT save anything. Draft the full map from the user\'s plain description, document, or pasted list of steps: a clear name, and every step in order with owner, system, type, duration, inputs, and outputs where the user gave them. Returns the proposal id plus the real audit of the draft (health, errors, warnings) — there is no before map, so before is null. It also returns previewHash: give the user the preview link <app origin> + "/#d=" + previewHash so they can see the draft as a full timeline in Reflow — cards, flow, arrows, and audit score — BEFORE approving. Only reflow.approve_proposal, called after the user explicitly approves, saves it as a new map owned by that user. If the draft has an ungated high-value payment it will score low and flag it — check the audit before asking the user to approve.',
      inputSchema: {
        name: z.string().describe('Clear name for the new map, e.g. "Vendor onboarding". Becomes the map id (slugified).'),
        description: z.string().optional().describe('One-line description of the process.'),
        steps: z
          .array(z.object(stepInputSchema))
          .min(1)
          .describe('The full draft, in order. Draft these from the user\'s description, document, or pasted steps — do not invent steps the user did not describe.'),
        source: z
          .string()
          .optional()
          .describe('Where the draft came from, e.g. "SOP pasted by the user" or "user\'s description in chat". Recorded on the proposal only.'),
      },
      annotations: proposes,
    },
    ({ name, description, steps, source }) =>
      textResult(
        proposeCreateMap(
          { name, description, steps, source },
          effectiveStore,
          proposals,
        ),
      ),
  )

  server.registerTool(
    'reflow.compare_branches',
    {
      title: 'Compare two maps or branches',
      description:
        'Compare two maps (or a map against a staged branch proposal) without changing anything: health, cycle time, handoffs, error/warning counts, and which steps were added, removed, or moved. Pass mapIdA + mapIdB, or mapIdA + proposalId for a staged branch proposal.',
      inputSchema: {
        mapIdA: z.string().describe('First map id (the baseline), e.g. "client-onboarding".'),
        mapIdB: z.string().optional().describe('Second map id to compare against.'),
        proposalId: z
          .string()
          .optional()
          .describe('Id of a staged create_branch proposal to compare as the second side.'),
      },
      annotations: readOnly,
    },
    ({ mapIdA, mapIdB, proposalId }) =>
      textResult(
        compareBranchesTool(mapIdA, mapIdB ?? null, proposalId ?? null, effectiveStore, proposals),
      ),
  )

  server.registerTool(
    'reflow.list_proposals',
    {
      title: 'List staged proposals',
      description:
        'List staged change proposals and their status (pending / approved / rejected), with the before/after health for each. Pending proposals change nothing until approved. Filter by status, or omit it for all proposals.',
      inputSchema: {
        status: z
          .enum(['pending', 'approved', 'rejected'])
          .optional()
          .describe('Filter by status; omit for all proposals.'),
      },
      annotations: readOnly,
    },
    ({ status }) =>
      textResult(listProposals(status as ProposalStatus | undefined, proposals)),
  )

  server.registerTool(
    'reflow.approve_proposal',
    {
      title: 'Approve and apply a proposal',
      description:
        'APPLY a staged proposal to the shared map store — this is the ONLY tool that changes a map. Call it ONLY after the user has explicitly approved this exact proposal (show them the before/after health first). It re-runs the real audit on the current map and the staged result, refuses if the map changed since the proposal was made, then writes maps/<id>.json and reports the before/after health.',
      inputSchema: {
        proposalId: z.string().describe('The proposal id from propose_* or list_proposals, e.g. "prop-...".'),
      },
      annotations: applies,
    },
    ({ proposalId }) => textResult(approveProposal(proposalId, writable, proposals)),
  )

  server.registerTool(
    'reflow.reject_proposal',
    {
      title: 'Reject a staged proposal',
      description:
        'Drop a staged proposal without applying it. The stored map is never touched. Use this when the user says no, or when a proposal went stale because the map changed.',
      inputSchema: {
        proposalId: z.string().describe('The proposal id from propose_* or list_proposals.'),
      },
      annotations: proposes,
    },
    ({ proposalId }) => textResult(rejectProposal(proposalId, proposals)),
  )

  return server
}

export { PROPOSAL_TOOL_NAMES, READ_ONLY_TOOL_NAMES }
