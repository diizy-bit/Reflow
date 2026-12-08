import { describe, expect, it } from 'vitest'
import { runAudit } from '../engine'
import { parseAmounts } from '../amounts'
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

describe('parseAmounts', () => {
  it('parses $100,000, 100,000, $50k and dollars', () => {
    expect(parseAmounts('Pay the client 100,000')[0].value).toBe(100_000)
    expect(parseAmounts('Pay $100,000')[0].value).toBe(100_000)
    expect(parseAmounts('Refund $50k')[0].value).toBe(50_000)
    expect(parseAmounts('Pay 25000 dollars')[0].value).toBe(25_000)
  })
  it('does not treat a plain step number as money', () => {
    expect(parseAmounts('Step 2: review')).toEqual([])
  })
})

describe('smart audit — the $100,000 case', () => {
  it('"Pay the client 100,000" with an owner flags: 57/100, 2 errors + direction warning', () => {
    const audit = runAudit(
      processWith([step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank' })]),
    )
    expect(audit.health).toBe(57)
    expect(audit.errors).toHaveLength(2)
    expect(audit.errors.map((e) => e.code).sort()).toEqual([
      'high-value-money-out',
      'money-out-no-approval',
    ])
    expect(audit.warnings.map((w) => w.code)).toContain('money-out-direction')
  })

  it('same step preceded by an approval from a different owner: 86/100, 0 errors', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Approve payment of $100,000', owner: 'Manager', type: 'approval', system: 'Email', inputs: ['invoice'], outputs: ['payment approved'] }),
        step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['payment approved'], outputs: ['payment sent'] }),
      ]),
    )
    expect(audit.health).toBe(86)
    expect(audit.errors).toHaveLength(0)
    expect(audit.warnings).toHaveLength(2)
  })

  it('"Agreement signed" does NOT count as a payment gate', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Agreement signed', owner: 'Manager', type: 'approval', system: 'DocuSign', inputs: ['proposal'], outputs: ['signed agreement'] }),
        step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['signed agreement'], outputs: ['payment sent'] }),
      ]),
    )
    expect(audit.health).toBe(57)
    expect(audit.errors).toHaveLength(2)
  })

  it('same-owner approval is not a gate', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Approve payment of $100,000', owner: 'Finance', type: 'approval', system: 'Email', inputs: ['invoice'], outputs: ['payment approved'] }),
        step({ title: 'Pay the client 100,000', type: 'payment', system: 'Bank', inputs: ['payment approved'], outputs: ['payment sent'] }),
      ]),
    )
    expect(audit.errors.length).toBeGreaterThan(0)
  })

  it('"Collect payment" stays clean at 100', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Agreement signed', owner: 'Sales', type: 'approval', system: 'DocuSign', inputs: ['proposal'], outputs: ['signed agreement'] }),
        step({ title: 'Collect payment', owner: 'Finance', type: 'payment', system: 'Stripe', inputs: ['signed agreement'], outputs: ['payment receipt'] }),
      ]),
    )
    expect(audit.health).toBe(100)
    expect(audit.findings).toHaveLength(0)
  })

  it('a $25,000 refund flags as high-value money-out', () => {
    const audit = runAudit(
      processWith([step({ title: 'Refund the customer $25,000', type: 'payment', system: 'Bank' })]),
    )
    expect(audit.errors.map((e) => e.code)).toContain('high-value-money-out')
  })

  it('irreversible and sensitive-data steps flag', () => {
    const del = runAudit(processWith([step({ title: 'Delete database' })]))
    expect(del.errors.map((e) => e.code)).toContain('irreversible-no-approval')
    const leak = runAudit(processWith([step({ title: 'Send bank details to the client by email' })]))
    expect(leak.errors.map((e) => e.code)).toContain('sensitive-data-shared')
  })
})

describe('structural audit', () => {
  it('flags a missing owner', () => {
    const audit = runAudit(processWith([step({ title: 'Do the thing', owner: '' })]))
    expect(audit.errors.map((e) => e.code)).toContain('missing-owner')
  })

  it('flags a step running before its input exists', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Provision account', inputs: ['payment receipt'], outputs: ['live account'] }),
        step({ title: 'Collect payment', inputs: [], outputs: ['payment receipt'] }),
      ]),
    )
    expect(audit.errors.map((e) => e.code)).toContain('input-before-producer')
  })

  it('flags a bottleneck step over 2 hours and 40% of the total', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Order received', durationMinutes: 10 }),
        step({ title: 'Pick items', durationMinutes: 480 }),
      ]),
    )
    expect(audit.warnings.map((w) => w.code)).toContain('bottleneck')
  })

  it('a clean chained process scores 100', () => {
    const audit = runAudit(
      processWith([
        step({ title: 'Discovery call', owner: 'Sales', durationMinutes: 60, inputs: ['enquiry'], outputs: ['notes'] }),
        step({ title: 'Send proposal', owner: 'Sales', durationMinutes: 45, inputs: ['notes'], outputs: ['proposal'] }),
      ]),
    )
    expect(audit.health).toBe(100)
  })
})
