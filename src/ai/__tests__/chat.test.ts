import { describe, expect, it } from 'vitest'
import { applyChat, parseChat } from '../chat'
import type { Process, ProcessStep } from '../../model/types'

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

function onboarding(): Process {
  return {
    id: 'client-onboarding',
    name: 'Client Onboarding',
    description: '',
    steps: [
      step({ id: 'co-1', title: 'Discovery call', owner: 'Sales', inputs: ['enquiry'], outputs: ['notes'] }),
      step({ id: 'co-2', title: 'Send proposal', owner: 'Sales', inputs: ['notes'], outputs: ['proposal'] }),
      step({ id: 'co-3', title: 'Agreement signed', owner: 'Sales', type: 'approval', inputs: ['proposal'], outputs: ['signed agreement'] }),
      step({ id: 'co-4', title: 'Collect payment', owner: 'Finance', type: 'payment', system: 'Stripe', inputs: ['signed agreement'], outputs: ['payment receipt'] }),
      step({ id: 'co-5', title: 'Provision account', owner: 'Ops', type: 'automated', inputs: ['payment receipt'], outputs: ['live account'] }),
    ],
  }
}

describe('parseChat', () => {
  it('parses "move payment before contract" style commands', () => {
    const p = onboarding()
    const intent = parseChat('move Collect payment before Provision account', p)
    expect(intent.kind).toBe('move')
    expect(intent.targetTitle).toBe('Collect payment')
    expect(intent.otherTitle).toBe('Provision account')
    expect(intent.anchorRelation).toBe('before')
  })
  it('parses move by step number and direction', () => {
    const p = onboarding()
    expect(parseChat('move step 3 up', p).direction).toBe(-1)
    expect(parseChat('move step 2 to position 4', p).position).toBe(3)
  })
  it('parses add approval step before a payment', () => {
    const p = onboarding()
    const intent = parseChat('add an approval step before Pay the client 100,000', p)
    expect(intent.kind).toBe('add')
    expect(intent.newStep?.type).toBe('approval')
  })
  it('parses who-owns and what-breaks questions without applying', () => {
    const p = onboarding()
    expect(parseChat('who owns step 2?', p).kind).toBe('ask-owner')
    expect(parseChat('what breaks if I delete step 3?', p).kind).toBe('ask-what-breaks')
  })
  it('returns unknown for free-form chatter', () => {
    expect(parseChat('hello there, nice day', onboarding()).kind).toBe('unknown')
  })
})

describe('applyChat', () => {
  it('moves a step and reports the new health', () => {
    const out = applyChat(onboarding(), 'move Provision account before Collect payment')
    expect(out.applied).toBe(true)
    expect(out.process.steps[3].title).toBe('Provision account')
    expect(out.summary).toContain('Provision account')
    // Provision now runs before its input exists → health drops.
    expect(out.healthAfter).toBeLessThan(out.healthBefore)
  })
  it('adds an approval step before a payment and clears the money-out error', () => {
    const money: Process = {
      id: 'm',
      name: 'Money',
      description: '',
      steps: [step({ id: 'm-1', title: 'Pay the client 100,000', owner: 'Finance', type: 'payment', system: 'Bank' })],
    }
    const out = applyChat(money, 'add an approval step before Pay the client 100,000')
    expect(out.applied).toBe(true)
    expect(out.process.steps).toHaveLength(2)
    expect(out.process.steps[0].type).toBe('approval')
    // The chat defaults an approval's owner to Manager — a different
    // person from Finance — so the gate counts and the errors clear:
    // 57/100 ungated → 86/100 gated, same as the hand-built case.
    expect(out.process.steps[0].owner).toBe('Manager')
    expect(out.healthBefore).toBe(57)
    expect(out.healthAfter).toBe(86)
    expect(out.summary).toContain('Approve')
  })
  it('assigns an owner', () => {
    const out = applyChat(onboarding(), 'assign step 5 to Finance')
    expect(out.applied).toBe(true)
    expect(out.process.steps[4].owner).toBe('Finance')
  })
  it('simulates "what breaks if I delete" without applying', () => {
    const p = onboarding()
    const out = applyChat(p, 'what breaks if I delete Collect payment?')
    expect(out.applied).toBe(false)
    expect(out.process.steps).toHaveLength(5)
    expect(out.reply).toContain('simulated')
    expect(out.healthAfter).toBeLessThan(out.healthBefore)
  })
  it('deletes a step when asked plainly', () => {
    const out = applyChat(onboarding(), 'delete Discovery call')
    expect(out.applied).toBe(true)
    expect(out.process.steps).toHaveLength(4)
  })
  it('answers who owns a step without changing anything', () => {
    const out = applyChat(onboarding(), 'who owns step 4?')
    expect(out.applied).toBe(false)
    expect(out.reply).toContain('Finance')
  })
})
