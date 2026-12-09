/**
 * Tests for write-with-approval (src/mcp/proposals.ts) and the MCP server
 * surface for it (src/mcp/server.ts).
 *
 * The core guarantee, tested here: propose_* NEVER changes the stored map
 * (or the file on disk); approve_* DOES, and only after an explicit call;
 * reject_* does not. The audit before/after comes from the real engine —
 * the canonical reference cases are the same as the app's:
 *   "Pay the client 100,000" ungated → 57/100
 *   same step preceded by "Approve payment of $100,000" (different owner) → 86/100
 *   moving the payment before its gate → 32/100
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { createFileMapStore, createMemoryWritableStore } from '../fileStore'
import {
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
} from '../proposals'
import { createMcpServer, TOOL_NAMES } from '../server'
import { auditMap } from '../tools'
import { decodeDraftFromHash } from '../../library/draft'
import type { Process } from '../../model/types'

function payProcess(withGate: boolean): Process {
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

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'reflow-proposals-'))
}

describe('propose_reorder', () => {
  it('stages a reorder with the real before/after audit and does NOT change the map', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const result = proposeReorder('pay-test', 'p-2', 0, store, proposals)
    expect(result.applied).toBe(false)
    expect(result.before!.health).toBe(86)
    expect(result.after.health).toBe(32)
    expect(result.healthDelta).toBe(-54)
    expect(result.wouldBreak).toBe(true)
    expect(result.proposal.status).toBe('pending')
    // Stored map untouched.
    expect(auditMap('pay-test', store).health).toBe(86)
    expect(store.get('pay-test').steps[0].id).toBe('p-1')
  })

  it('reports no break when the move keeps the approval first', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const result = proposeReorder('pay-test', 'p-2', 1, store, proposals)
    expect(result.after.health).toBe(86)
    expect(result.wouldBreak).toBe(false)
  })
})

describe('propose_add_step', () => {
  it('staging an approval gate before the payment clears the errors (57 → 79) and does NOT change the map', () => {
    const store = createMemoryWritableStore([payProcess(false)])
    const proposals = createMemoryProposalStore()
    expect(auditMap('pay-test', store).health).toBe(57)
    const result = proposeAddStep(
      'pay-test',
      {
        title: 'Approve payment of $100,000',
        owner: 'Manager',
        system: 'Email',
        type: 'approval',
        durationMinutes: 15,
        inputs: ['invoice'],
        outputs: ['payment approved'],
      },
      1,
      store,
      proposals,
    )
    expect(result.applied).toBe(false)
    expect(result.before!.health).toBe(57)
    // Errors (high-value money-out + money-out with no gate) are gone.
    // Health is 79, not the canonical 86: the pay step still lists
    // 'signed agreement' as its input, so the new gate's 'payment
    // approved' output is unused — one extra warning. (The canonical
    // 86/100 case has the pay step consuming 'payment approved'.)
    expect(result.after.health).toBe(79)
    expect(result.healthDelta).toBe(22)
    expect(result.after.errors).toBe(0)
    expect(result.proposal.status).toBe('pending')
    // Stored map still ungated.
    expect(auditMap('pay-test', store).health).toBe(57)
    expect(store.get('pay-test').steps).toHaveLength(2)
  })

  it('throws for an out-of-range position and an empty title', () => {
    const store = createMemoryWritableStore([payProcess(false)])
    const proposals = createMemoryProposalStore()
    expect(() => proposeAddStep('pay-test', { title: 'X' }, 99, store, proposals)).toThrow('position')
    expect(() => proposeAddStep('pay-test', { title: '  ' }, 0, store, proposals)).toThrow('title')
  })
})

describe('approve_proposal', () => {
  it('applies a staged reorder: the stored map changes and the audit re-runs', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const staged = proposeReorder('pay-test', 'p-2', 0, store, proposals)
    const applied = approveProposal(staged.proposal.id, store, proposals)
    expect(applied.applied).toBe(true)
    expect(applied.before!.health).toBe(86)
    expect(applied.after.health).toBe(32)
    expect(applied.healthDelta).toBe(-54)
    // The stored map now has the payment first.
    expect(store.get('pay-test').steps[0].id).toBe('p-2')
    expect(auditMap('pay-test', store).health).toBe(32)
    expect(listProposals(undefined, proposals).proposals[0].status).toBe('approved')
  })

  it('applies a staged add_step: the gate lands, errors clear, health goes 57 → 79', () => {
    const store = createMemoryWritableStore([payProcess(false)])
    const proposals = createMemoryProposalStore()
    const staged = proposeAddStep(
      'pay-test',
      { title: 'Approve payment of $100,000', owner: 'Manager', system: 'Email', type: 'approval', durationMinutes: 15, inputs: ['invoice'], outputs: ['payment approved'] },
      1,
      store,
      proposals,
    )
    const applied = approveProposal(staged.proposal.id, store, proposals)
    expect(applied.before!.health).toBe(57)
    // 79, not 86 — see the propose_add_step test: the gate's output is
    // unused because the pay step still takes 'signed agreement'.
    expect(applied.after.health).toBe(79)
    expect(applied.after.errors).toBe(0)
    expect(store.get('pay-test').steps).toHaveLength(3)
    expect(auditMap('pay-test', store).health).toBe(79)
  })

  it('writes the approved map to maps/<id>.json on disk (file store)', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      const proposals = createFileProposalStore(dir)
      const staged = proposeAddStep(
        'client-onboarding',
        { title: 'Approve payment of $100,000', owner: 'Manager', type: 'approval' },
        3,
        store,
        proposals,
      )
      // Proposing alone writes no map file — only the proposals file.
      expect(() => readFileSync(path.join(dir, 'client-onboarding.json'), 'utf8')).toThrow()
      const applied = approveProposal(staged.proposal.id, store, proposals)
      expect(applied.savedTo).toBe(path.join(dir, 'client-onboarding.json'))
      const onDisk = JSON.parse(readFileSync(applied.savedTo, 'utf8')) as Process
      expect(onDisk.steps[3].title).toBe('Approve payment of $100,000')
      // And the store now reads the edited copy back.
      expect(store.get('client-onboarding').steps[3].title).toBe('Approve payment of $100,000')
      // Proposals survive a fresh store over the same directory.
      expect(createFileProposalStore(dir).list('approved')).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('refuses to approve a proposal whose map changed since it was staged', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const staged = proposeReorder('pay-test', 'p-2', 0, store, proposals)
    // Someone else edits the map after the proposal was made: same id,
    // different step order.
    const movedStore = createMemoryWritableStore([
      { ...payProcess(true), steps: [...payProcess(true).steps].reverse() },
    ])
    expect(() => approveProposal(staged.proposal.id, movedStore, proposals)).toThrow(
      'changed since proposal',
    )
    // The proposal is still pending, not half-applied.
    expect(proposals.get(staged.proposal.id).status).toBe('pending')
  })

  it('refuses to approve an already-decided proposal', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const staged = proposeReorder('pay-test', 'p-2', 0, store, proposals)
    approveProposal(staged.proposal.id, store, proposals)
    expect(() => approveProposal(staged.proposal.id, store, proposals)).toThrow(
      'already approved',
    )
  })
})

describe('reject_proposal', () => {
  it('drops the proposal and leaves the map untouched', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    const staged = proposeReorder('pay-test', 'p-2', 0, store, proposals)
    const rejected = rejectProposal(staged.proposal.id, proposals)
    expect(rejected.rejected).toBe(true)
    expect(proposals.get(staged.proposal.id).status).toBe('rejected')
    expect(auditMap('pay-test', store).health).toBe(86)
    expect(() => approveProposal(staged.proposal.id, store, proposals)).toThrow(
      'already rejected',
    )
  })
})

describe('propose_create_branch and compare_branches', () => {
  it('stages a branch with a move, compares it against the original, and approving saves a new map file', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      const proposals = createFileProposalStore(dir)
      const staged = proposeCreateBranch(
        'client-onboarding',
        'Payment first',
        [{ stepId: 'co-4', moveToIndex: 0 }],
        [],
        store,
        proposals,
      )
      expect(staged.applied).toBe(false)
      expect(staged.proposal.resultMapId).toBe('client-onboarding--payment-first')
      // Original untouched, branch not saved yet.
      expect(store.get('client-onboarding').steps[0].id).toBe('co-1')
      expect(() => store.get('client-onboarding--payment-first')).toThrow('Unknown map')
      // Compare the staged branch against the original: payment first
      // breaks the input chain (needs 'signed agreement' first).
      const comparison = compareBranchesTool('client-onboarding', null, staged.proposal.id, store, proposals)
      expect(comparison.healthA).toBe(100)
      expect(comparison.healthB).toBeLessThan(100)
      expect(comparison.movedSteps).toContain('Collect payment')
      // Approve: the branch becomes a real map file.
      const applied = approveProposal(staged.proposal.id, store, proposals)
      expect(applied.resultMapId).toBe('client-onboarding--payment-first')
      expect(applied.savedTo).toBe(path.join(dir, 'client-onboarding--payment-first.json'))
      expect(store.get('client-onboarding--payment-first').steps[0].id).toBe('co-4')
      // Original still untouched.
      expect(store.get('client-onboarding').steps[0].id).toBe('co-1')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('refuses a branch name whose id already exists', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    proposeCreateBranch('pay-test', 'Fast lane', [], [], store, proposals)
    // Same name twice → same id → refused at stage time.
    expect(() => proposeCreateBranch('pay-test', 'Fast lane', [], [], store, proposals)).toThrow(
      'already pending',
    )
  })
})

describe('propose_create_map — create a process from nothing', () => {
  const draftSteps = [
    { title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval' as const, durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
    { title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment' as const, durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
  ]

  it('stages a draft from a description, audits it, and does NOT save anything', () => {
    const store = createMemoryWritableStore([])
    const proposals = createMemoryProposalStore()
    const staged = proposeCreateMap(
      { name: 'Vendor Payout', description: 'Paying a vendor after sign-off', steps: draftSteps, source: "user's description in chat" },
      store,
      proposals,
    )
    expect(staged.applied).toBe(false)
    expect(staged.before).toBeNull()
    expect(staged.proposal.resultMapId).toBe('vendor-payout')
    expect(staged.proposal.description).toContain("user's description in chat")
    // The audit runs on the draft: ungated $100,000 pay flags, it does
    // NOT silently pass — 57/100 with 2 errors, same as the app.
    expect(staged.after.health).toBe(57)
    expect(staged.after.errors).toBe(2)
    // Preview: the result carries a hash that decodes back to the
    // draft — the user opens it in Reflow before approving.
    expect(typeof staged.previewHash).toBe('string')
    const previewed = decodeDraftFromHash(staged.previewHash!)
    expect(previewed?.id).toBe('vendor-payout')
    expect(previewed?.steps).toHaveLength(2)
    // Nothing saved: the store still has no maps at all.
    expect(store.list()).toHaveLength(0)
    expect(() => store.get('vendor-payout')).toThrow('Unknown map')
  })

  it('a gated draft scores 86 — the audit rewards the approval step', () => {
    const store = createMemoryWritableStore([])
    const proposals = createMemoryProposalStore()
    const staged = proposeCreateMap(
      {
        name: 'Vendor Payout',
        steps: [
          { title: 'Approve payment of $100,000', owner: 'Manager', system: 'Email', type: 'approval' as const, durationMinutes: 15, inputs: ['invoice'], outputs: ['payment approved'] },
          { title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment' as const, durationMinutes: 30, inputs: ['payment approved'], outputs: ['payment sent'] },
        ],
      },
      store,
      proposals,
    )
    expect(staged.after.health).toBe(86)
    expect(staged.after.errors).toBe(0)
    expect(store.list()).toHaveLength(0)
  })

  it('approve saves the new map; reject drops the draft', () => {
    const store = createMemoryWritableStore([])
    const proposals = createMemoryProposalStore()
    const staged = proposeCreateMap({ name: 'Vendor Payout', steps: draftSteps }, store, proposals)
    const applied = approveProposal(staged.proposal.id, store, proposals)
    expect(applied.applied).toBe(true)
    expect(applied.before).toBeNull()
    expect(applied.after.health).toBe(57)
    const saved = store.get('vendor-payout')
    expect(saved.name).toBe('Vendor Payout')
    expect(saved.steps.map((s) => s.title)).toEqual(['Agreement signed', 'Pay the client 100,000'])

    const staged2 = proposeCreateMap({ name: 'Refund Flow', steps: draftSteps }, store, proposals)
    const rejected = rejectProposal(staged2.proposal.id, proposals)
    expect(rejected.rejected).toBe(true)
    expect(() => store.get('refund-flow')).toThrow('Unknown map')
  })

  it('approve writes the new map to maps/<id>.json on disk (file store)', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      const proposals = createFileProposalStore(dir)
      const staged = proposeCreateMap(
        { name: 'Vendor Payout', steps: draftSteps, source: 'SOP pasted by the user' },
        store,
        proposals,
      )
      const applied = approveProposal(staged.proposal.id, store, proposals)
      expect(applied.savedTo).toBe(path.join(dir, 'vendor-payout.json'))
      const onDisk = JSON.parse(readFileSync(path.join(dir, 'vendor-payout.json'), 'utf8')) as Process
      expect(onDisk.name).toBe('Vendor Payout')
      expect(onDisk.steps).toHaveLength(2)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('throws for an empty name, no steps, or an id that already exists', () => {
    const store = createMemoryWritableStore([payProcess(true)])
    const proposals = createMemoryProposalStore()
    expect(() => proposeCreateMap({ name: '  ', steps: draftSteps }, store, proposals)).toThrow(
      'non-empty name',
    )
    expect(() => proposeCreateMap({ name: 'New Map', steps: [] }, store, proposals)).toThrow(
      'at least one step',
    )
    expect(() => proposeCreateMap({ name: 'Pay Test', steps: draftSteps }, store, proposals)).toThrow(
      'already exists',
    )
    proposeCreateMap({ name: 'Vendor Payout', steps: draftSteps }, store, proposals)
    expect(() => proposeCreateMap({ name: 'Vendor Payout', steps: draftSteps }, store, proposals)).toThrow(
      'already pending',
    )
  })
})

describe('MCP server (in-memory transport) — proposal tools', () => {
  async function connectedClient() {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    const server = createMcpServer()
    await server.connect(serverTransport)
    const client = new Client({ name: 'reflow-test-client', version: '0.5.0' }, { capabilities: {} })
    await client.connect(clientTransport)
    return client
  }

  function callText(result: unknown): Record<string, unknown> {
    const content = (result as { content: { type: string; text: string }[] }).content
    return JSON.parse(content[0].text) as Record<string, unknown>
  }

  it('exposes all thirteen tools: five read-only plus eight proposal/approval tools', async () => {
    const client = await connectedClient()
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort())
    expect(tools).toHaveLength(13)
    const byName = new Map(tools.map((t) => [t.name, t]))
    // Read-only tools stay read-only — the original five plus the two
    // pure reads among the new tools (compare and list_proposals).
    for (const name of ['reflow.list_maps', 'reflow.get_map', 'reflow.audit_map', 'reflow.explain_step', 'reflow.what_breaks_if', 'reflow.compare_branches', 'reflow.list_proposals']) {
      expect(byName.get(name)?.annotations?.readOnlyHint).toBe(true)
    }
    // Proposal tools are NOT read-only (they stage state) but NOT destructive.
    for (const name of ['reflow.propose_reorder', 'reflow.propose_add_step', 'reflow.propose_create_branch', 'reflow.propose_create_map', 'reflow.reject_proposal']) {
      expect(byName.get(name)?.annotations?.readOnlyHint).toBe(false)
      expect(byName.get(name)?.annotations?.destructiveHint).toBe(false)
    }
    // approve is the one destructive tool.
    expect(byName.get('reflow.approve_proposal')?.annotations?.readOnlyHint).toBe(false)
    expect(byName.get('reflow.approve_proposal')?.annotations?.destructiveHint).toBe(true)
    await client.close()
  })

  it('has NO direct mutation tools: no reorder, add_step, save, delete, or update tool', async () => {
    const client = await connectedClient()
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name)
    expect(names).not.toContain('reflow.reorder')
    expect(names).not.toContain('reflow.add_step')
    expect(names).not.toContain('reflow.save_map')
    expect(names).not.toContain('reflow.delete_map')
    expect(names).not.toContain('reflow.update_map')
    expect(names).not.toContain('reflow.create_map')
    await client.close()
  })

  it('propose → list → approve round-trips over the protocol without mutating on propose', async () => {
    const client = await connectedClient()
    const proposed = callText(
      await client.callTool({
        name: 'reflow.propose_reorder',
        arguments: { mapId: 'client-onboarding', stepId: 'co-4', moveToIndex: 0 },
      }),
    )
    expect(proposed.applied).toBe(false)
    const proposal = (proposed.proposal as { id: string; status: string }).id
    const before = callText(
      await client.callTool({ name: 'reflow.audit_map', arguments: { mapId: 'client-onboarding' } }),
    )
    expect(before.health).toBe(100)
    const listed = callText(
      await client.callTool({ name: 'reflow.list_proposals', arguments: { status: 'pending' } }),
    )
    expect(((listed.proposals as unknown[]) as { id: string }[]).map((p) => p.id)).toContain(proposal)
    const approved = callText(
      await client.callTool({ name: 'reflow.approve_proposal', arguments: { proposalId: proposal } }),
    )
    expect(approved.applied).toBe(true)
    const after = callText(
      await client.callTool({ name: 'reflow.audit_map', arguments: { mapId: 'client-onboarding' } }),
    )
    expect(after.health).toBe((approved.after as { health: number }).health)
    expect(after.health).toBeLessThan(100)
    await client.close()
  })

  it('reject over the protocol leaves the map at 100', async () => {
    const client = await connectedClient()
    const proposed = callText(
      await client.callTool({
        name: 'reflow.propose_reorder',
        arguments: { mapId: 'client-onboarding', stepId: 'co-4', moveToIndex: 0 },
      }),
    )
    const proposal = (proposed.proposal as { id: string }).id
    const rejected = callText(
      await client.callTool({ name: 'reflow.reject_proposal', arguments: { proposalId: proposal } }),
    )
    expect(rejected.rejected).toBe(true)
    const after = callText(
      await client.callTool({ name: 'reflow.audit_map', arguments: { mapId: 'client-onboarding' } }),
    )
    expect(after.health).toBe(100)
    await client.close()
  })
})
