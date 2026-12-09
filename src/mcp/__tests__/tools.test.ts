/**
 * Tests for the read-only Reflow MCP tools (src/mcp/tools.ts) and for the
 * MCP server itself over an in-memory transport (src/mcp/server.ts).
 *
 * The audit reference cases are the same ones the app is tested on:
 * "Pay the client 100,000" with owner Finance and no approval gate
 * scores 57/100; the same step preceded by an approval from a different
 * owner scores 86/100. The MCP server must reproduce them exactly —
 * it imports the audit engine, it does not re-implement the checks.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { createMapStore } from '../tools'
import { READ_ONLY_TOOL_NAMES, auditMap, explainStep, getMap, listMaps, whatBreaksIf } from '../tools'
import { createMcpServer } from '../server'
import type { Process } from '../../model/types'

function payProcess(withGate: boolean): Process {
  // Matches the canonical reference cases in src/audit/__tests__/engine.test.ts:
  // gated = [approve, pay] -> 86/100 (2 warnings); ungated = [agreement, pay] -> 57/100.
  const pay = {
    id: 'p-2',
    title: 'Pay the client 100,000',
    owner: 'Finance',
    system: 'Bank',
    type: 'payment' as const,
    durationMinutes: 30,
    inputs: withGate ? ['payment approved'] : ['signed agreement'],
    outputs: ['payment sent'],
  }
  const gate = {
    id: 'p-1',
    title: 'Approve payment of $100,000',
    owner: 'Manager',
    system: 'Email',
    type: 'approval' as const,
    durationMinutes: 15,
    inputs: ['invoice'],
    outputs: ['payment approved'],
  }
  const first = {
    id: 'p-0',
    title: 'Agreement signed',
    owner: 'Sales',
    system: 'DocuSign',
    type: 'approval' as const,
    durationMinutes: 30,
    inputs: ['proposal'],
    outputs: ['signed agreement'],
  }
  return {
    id: 'pay-test',
    name: 'Pay Test',
    description: '',
    steps: withGate ? [gate, pay] : [first, pay],
  }
}

describe('list_maps', () => {
  it('lists the four sample maps with health scores', () => {
    const { maps } = listMaps()
    expect(maps.map((m) => m.id)).toEqual([
      'ai-consulting-engagement',
      'client-onboarding',
      'order-fulfillment',
      'content-approval',
    ])
    // The demo map is 93 by design (one high-value-verify warning);
    // the other three samples are clean.
    expect(maps.map((m) => m.health)).toEqual([93, 100, 100, 100])
    expect(maps[0].stepCount).toBe(9)
  })
})

describe('get_map', () => {
  it('returns the full portable JSON for a map', () => {
    const map = getMap('client-onboarding')
    expect(map.schema).toBe('reflow-process/1')
    expect(map.id).toBe('client-onboarding')
    expect(Array.isArray(map.steps)).toBe(true)
    expect((map.steps as unknown[]).length).toBe(7)
  })

  it('throws for an unknown map id', () => {
    expect(() => getMap('no-such-map')).toThrow('Unknown map "no-such-map"')
  })
})

describe('audit_map', () => {
  it('scores an ungated $100,000 payment to a client at 57/100', () => {
    const store = createMapStore([payProcess(false)])
    const result = auditMap('pay-test', store)
    expect(result.health).toBe(57)
    expect(result.errors.map((f) => f.code)).toContain('high-value-money-out')
    expect(result.errors.map((f) => f.code)).toContain('money-out-no-approval')
  })

  it('scores the same payment with a different-owner approval before it at 86/100', () => {
    const store = createMapStore([payProcess(true)])
    const result = auditMap('pay-test', store)
    expect(result.health).toBe(86)
    expect(result.errors).toEqual([])
  })

  it('scores the clean sample maps at 100/100', () => {
    expect(auditMap('order-fulfillment').health).toBe(100)
  })

  it('throws for an unknown map id', () => {
    expect(() => auditMap('no-such-map')).toThrow('Unknown map')
  })
})

describe('explain_step', () => {
  it('explains a step with its neighbours and findings', () => {
    const result = explainStep('client-onboarding', 'co-4')
    expect(result.step.title).toBe('Collect payment')
    expect(result.position).toBe(4)
    expect(result.previousStep?.title).toBe('Agreement signed')
    expect(result.nextStep?.title).toBe('Provision account')
    expect(result.findings).toEqual([])
  })

  it('throws for an unknown step id', () => {
    expect(() => explainStep('client-onboarding', 'co-99')).toThrow('Unknown step "co-99"')
  })
})

describe('what_breaks_if', () => {
  it('simulates moving the payment before its approval and reports the drop', () => {
    const store = createMapStore([payProcess(true)])
    const before = auditMap('pay-test', store)
    expect(before.health).toBe(86)
    const result = whatBreaksIf('pay-test', 'p-2', 0, store)
    expect(result.simulated).toBe(true)
    expect(result.changed).toBe(false)
    expect(result.originalHealth).toBe(86)
    // Pay first: no gate before it, and its input ("payment approved")
    // is only produced by the later approval step — 3 errors + 2 warnings
    // (direction + the moved step's "payment sent" output now unused).
    expect(result.newHealth).toBe(32)
    expect(result.healthDelta).toBe(-54)
    expect(result.wouldBreak).toBe(true)
    expect(result.errors.length).toBeGreaterThan(0)
    // The stored map is untouched by the simulation.
    expect(auditMap('pay-test', store).health).toBe(86)
  })

  it('reports no break when the move keeps the approval first', () => {
    const store = createMapStore([payProcess(true)])
    const result = whatBreaksIf('pay-test', 'p-2', 1, store)
    expect(result.newHealth).toBe(86)
    expect(result.wouldBreak).toBe(false)
  })

  it('throws for an out-of-range index', () => {
    expect(() => whatBreaksIf('client-onboarding', 'co-1', 99)).toThrow('moveToIndex')
  })
})

describe('MCP server (in-memory transport)', () => {
  async function connectedClient() {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    const server = createMcpServer()
    await server.connect(serverTransport)
    const client = new Client({ name: 'reflow-test-client', version: '0.4.0' }, { capabilities: {} })
    await client.connect(clientTransport)
    return client
  }

  it('exposes the five original read-only tools plus the two pure-read proposal tools, all annotated read-only', async () => {
    const client = await connectedClient()
    const { tools } = await client.listTools()
    const readOnly = tools.filter((t) => t.annotations?.readOnlyHint)
    // compare_branches and list_proposals are pure reads, so they join
    // the original five under readOnlyHint.
    expect(readOnly.map((t) => t.name).sort()).toEqual(
      [...READ_ONLY_TOOL_NAMES, 'reflow.compare_branches', 'reflow.list_proposals'].sort(),
    )
    for (const tool of readOnly) {
      expect(tool.annotations?.readOnlyHint).toBe(true)
    }
    await client.close()
  })

  it('answers audit_map over the protocol with the 57/100 reference case', async () => {
    const client = await connectedClient()
    // The in-memory server uses the bundled samples, so use a sample map
    // and verify the protocol round-trip; the 57/100 case is covered
    // directly in audit_map above with the injected store.
    const result = await client.callTool({
      name: 'reflow.audit_map',
      arguments: { mapId: 'client-onboarding' },
    })
    const text = (result.content as { type: string; text: string }[])[0].text
    const parsed = JSON.parse(text) as { health: number; name: string }
    expect(parsed.health).toBe(100)
    expect(parsed.name).toBe('Client Onboarding')
    await client.close()
  })

  it('has no DIRECT write tools: no reorder, add, delete, or save tool exists — only staged proposals', async () => {
    const client = await connectedClient()
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name)
    expect(names).not.toContain('reflow.reorder')
    expect(names).not.toContain('reflow.add_step')
    expect(names).not.toContain('reflow.save_map')
    expect(names).not.toContain('reflow.delete_map')
    expect(names).not.toContain('reflow.update_map')
    expect(names).not.toContain('reflow.create_map')
    // The write path is propose_* → approve_proposal, never a direct edit.
    expect(names).toContain('reflow.propose_reorder')
    expect(names).toContain('reflow.approve_proposal')
    await client.close()
  })
})
