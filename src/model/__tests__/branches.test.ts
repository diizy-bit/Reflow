import { describe, expect, it } from 'vitest'
import { compareBranches, createBranch, promoteBranch, type Branch } from '../branches'
import type { Process, ProcessStep } from '../types'

function step(partial: Partial<ProcessStep> & { title: string }): ProcessStep {
  return {
    id: `s-${Math.random().toString(36).slice(2, 8)}`,
    owner: 'Sales',
    system: 'Manual',
    type: 'task',
    durationMinutes: 15,
    inputs: [],
    outputs: [],
    ...partial,
  }
}

function branch(name: string, steps: ProcessStep[]): Branch {
  return { id: name, name, process: { id: name, name, description: '', steps }, createdAt: new Date().toISOString(), parentName: 'Main' }
}

describe('branches', () => {
  it('createBranch copies the process without sharing references', () => {
    const p: Process = { id: 'm', name: 'Main', description: '', steps: [step({ title: 'Do the thing' })] }
    const b = createBranch(p, 'Fast lane', 'Main')
    b.process.steps[0].title = 'Changed'
    expect(p.steps[0].title).toBe('Do the thing')
    expect(b.parentName).toBe('Main')
  })

  it('compareBranches reports health, time and moved steps', () => {
    const a = branch('A', [
      step({ title: 'Discovery call', durationMinutes: 60, inputs: ['enquiry'], outputs: ['notes'] }),
      step({ title: 'Collect payment', owner: 'Finance', type: 'payment', system: 'Stripe', inputs: ['notes'], outputs: ['receipt'] }),
    ])
    const b = branch('B', [
      step({ title: 'Collect payment', owner: 'Finance', type: 'payment', system: 'Stripe', inputs: ['notes'], outputs: ['receipt'] }),
      step({ title: 'Discovery call', durationMinutes: 60, inputs: ['enquiry'], outputs: ['notes'] }),
    ])
    const c = compareBranches(a, b)
    expect(c.orderChanged).toBe(true)
    expect(c.movedSteps).toContain('Collect payment')
    expect(c.healthA).toBe(100)
    // B runs Collect payment before its input exists → health drops.
    expect(c.healthB).toBeLessThan(100)
    expect(c.durationA).toBe(c.durationB)
  })

  it('compareBranches lists steps only in one branch', () => {
    const a = branch('A', [step({ title: 'Do the thing' })])
    const b = branch('B', [step({ title: 'Do the thing' }), step({ title: 'Extra step' })])
    const c = compareBranches(a, b)
    expect(c.onlyInB).toEqual(['Extra step'])
    expect(c.onlyInA).toEqual([])
  })

  it('promoteBranch returns a Main process copy', () => {
    const b = branch('Fast lane', [step({ title: 'Do the thing' })])
    const promoted = promoteBranch(b)
    expect(promoted.id).toBe('main')
    expect(promoted.steps[0].title).toBe('Do the thing')
    promoted.steps[0].title = 'Changed'
    expect(b.process.steps[0].title).toBe('Do the thing')
  })
})
