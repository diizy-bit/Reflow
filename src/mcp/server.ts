/**
 * Reflow MCP server — READ-ONLY.
 *
 * Exposes the maps in `src/data/samples.ts` and the audit engine in
 * `src/audit/engine.ts` to any MCP client (Claude Desktop / Claude Code)
 * over stdio. It uses the user's existing Claude subscription — there is
 * no API key, no Reflow AI tier, and no billing anywhere in this file.
 *
 * Tools (all read-only, all annotated `readOnlyHint: true`):
 *   reflow.list_maps     — sample maps with health + step count
 *   reflow.get_map       — a map's full portable JSON
 *   reflow.audit_map     — health score + findings, same engine as the app
 *   reflow.explain_step  — one step in context: neighbours, inputs/outputs, findings
 *   reflow.what_breaks_if — simulate moving a step, report the new audit.
 *                            Nothing is applied; the map is never modified.
 *
 * There are deliberately NO write tools in this version. Reordering,
 * adding steps, branches, and saving come later, write-with-approval,
 * after the read-only surface has been tested (see src/ai/MCP.md).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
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
export const MCP_SERVER_VERSION = '0.4.0'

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

export function createMcpServer(store: MapStore = createMapStore()): McpServer {
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION,
  })

  server.registerTool(
    'reflow.list_maps',
    {
      title: 'List Reflow maps',
      description:
        'List the Reflow process maps this server can read (the sample maps bundled with Reflow), with each map\'s health score, step count, total time, and handoff count. Read-only.',
      annotations: readOnly,
    },
    () => textResult(listMaps(store)),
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
    ({ mapId }) => textResult(getMap(mapId, store)),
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
    ({ mapId }) => textResult(auditMap(mapId, store)),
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
    ({ mapId, stepId }) => textResult(explainStep(mapId, stepId, store)),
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
      textResult(whatBreaksIf(mapId, stepId, moveToIndex, store)),
  )

  return server
}

export { READ_ONLY_TOOL_NAMES }
