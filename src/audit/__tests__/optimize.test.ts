import { describe, expect, it } from 'vitest'
import { isValidOrder, optimizeFlow } from '../optimize'
import { runAudit } from '../engine'
import type { Process, ProcessStep } from '../../model/types'

function step(partial: Partial<ProcessStep> & { title: string }): ProcessStep {
  return {
    id: `s-${Math.random().toString(36).slice(2, 8)}`,
    owner: 'Finance',
    system: 'Manual',
    type: 'task',
    durationMinutes: 15,
    inputs: [],
    outputs: [],
    ...partial,
  }
}

function processWith(steps: ProcessStep[]): Process {
  return { id: 'test', name: 'Test', description: '', steps }
}

describe('optimizeFlow — the $100,000 case', () => {
  it('pay after its approval is already optimal — changes nothing', () => {
    const process = processWith([
      step({ title: 'Approve payment of $100,000', owner: 'Manager', type: 'approval', system: 'Email', inputs: ['invoice'], outputs: ['payment approved'] }),
      step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['payment approved'], outputs: ['payment sent'] }),
    ])
    const result = optimizeFlow(process)
    expect(result.alreadyOptimal).toBe(true)
    expect(result.beforeHealth).toBe(86)
    expect(result.afterHealth).toBe(86)
    expect(result.moves).toHaveLength(0)
    expect(result.steps.map((s) => s.title)).toEqual(process.steps.map((s) => s.title))
  })

  it('pay before its approval is NOT optimal — optimizer moves the approval first, 57 → 86', () => {
    const process = processWith([
      step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['payment approved'], outputs: ['payment sent'] }),
      step({ title: 'Approve payment of $100,000', owner: 'Manager', type: 'approval', system: 'Email', inputs: ['invoice'], outputs: ['payment approved'] }),
    ])
    // Starting health is 32, not 57: pay-first also triggers
    // input-before-producer (it needs "payment approved" from the
    // later step) and an unused-output warning on the approval.
    expect(runAudit(process).health).toBe(32)
    const result = optimizeFlow(process)
    expect(result.alreadyOptimal).toBe(false)
    expect(result.beforeHealth).toBe(32)
    expect(result.afterHealth).toBe(86)
    expect(result.steps[0].title).toBe('Approve payment of $100,000')
    expect(result.steps[1].title).toBe('Pay the client 100,000')
    expect(result.moves.length).toBeGreaterThan(0)
    expect(isValidOrder({ ...process, steps: result.steps })).toBe(true)
  })
})

describe('optimizeFlow — broken dependencies', () => {
  it('fixes a step running before its input exists', () => {
    const process = processWith([
      step({ title: 'Provision account', inputs: ['payment receipt'], outputs: ['live account'] }),
      step({ title: 'Collect payment', inputs: [], outputs: ['payment receipt'] }),
    ])
    expect(runAudit(process).errors.map((e) => e.code)).toContain('input-before-producer')
    const result = optimizeFlow(process)
    expect(result.alreadyOptimal).toBe(false)
    expect(result.afterHealth).toBeGreaterThan(result.beforeHealth)
    expect(result.steps[0].title).toBe('Collect payment')
    expect(result.steps[1].title).toBe('Provision account')
    expect(runAudit({ ...process, steps: result.steps }).errors.map((e) => e.code)).not.toContain('input-before-producer')
  })

  it('never moves a step before its input exists in the result', () => {
    const process = processWith([
      step({ title: 'Send welcome email', owner: 'Ops', inputs: ['live account'], outputs: ['welcome sent'] }),
      step({ title: 'Provision account', owner: 'Ops', inputs: ['payment receipt'], outputs: ['live account'] }),
      step({ title: 'Collect payment', owner: 'Finance', inputs: [], outputs: ['payment receipt'] }),
    ])
    const result = optimizeFlow(process)
    expect(isValidOrder({ ...process, steps: result.steps })).toBe(true)
    expect(result.steps.map((s) => s.title)).toEqual([
      'Collect payment',
      'Provision account',
      'Send welcome email',
    ])
  })
})

describe('optimizeFlow — already optimal', () => {
  it('a clean chained process at 100 stays put', () => {
    const process = processWith([
      step({ title: 'Discovery call', owner: 'Sales', durationMinutes: 60, inputs: ['enquiry'], outputs: ['notes'] }),
      step({ title: 'Send proposal', owner: 'Sales', durationMinutes: 45, inputs: ['notes'], outputs: ['proposal'] }),
    ])
    const result = optimizeFlow(process)
    expect(result.alreadyOptimal).toBe(true)
    expect(result.beforeHealth).toBe(100)
    expect(result.afterHealth).toBe(100)
    expect(result.moves).toHaveLength(0)
  })

  it('does not invent, delete or rename steps', () => {
    const process = processWith([
      step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['payment approved'], outputs: ['payment sent'] }),
      step({ title: 'Approve payment of $100,000', owner: 'Manager', type: 'approval', system: 'Email', inputs: ['invoice'], outputs: ['payment approved'] }),
    ])
    const result = optimizeFlow(process)
    expect(result.steps.map((s) => s.id).sort()).toEqual(process.steps.map((s) => s.id).sort())
    expect(result.steps.map((s) => s.title).sort()).toEqual(process.steps.map((s) => s.title).sort())
  })
})
