import { describe, expect, it } from 'vitest'
import { docToProcess, parseDoc } from '../importDoc'
import { extractProcessFromReply, diffProcesses } from '../pasteback'
import type { Process } from '../../model/types'

describe('parseDoc', () => {
  it('parses numbered, bulleted and plain lines', () => {
    const { steps } = parseDoc('1. Discovery call\n- Send proposal\n• Agreement signed\nCollect payment')
    expect(steps.map((s) => s.title)).toEqual([
      'Discovery call',
      'Send proposal',
      'Agreement signed',
      'Collect payment',
    ])
  })
  it('guesses owner, system and type from keywords', () => {
    const { steps } = parseDoc('1. Collect payment via Stripe (Finance)\n2. Approve the refund')
    expect(steps[0].owner).toBe('Finance')
    expect(steps[0].system).toBe('Stripe')
    expect(steps[0].type).toBe('payment')
    expect(steps[1].type).toBe('approval')
  })
  it('guesses consulting owners and systems', () => {
    const { steps } = parseDoc(
      '1. Build the AI solution (Engineering)\n2. Approve payment of $100,000 (Finance Director)\n3. Review with client in Notion',
    )
    expect(steps[0].owner).toBe('Engineering')
    expect(steps[1].owner).toBe('Finance Director')
    expect(steps[1].type).toBe('approval')
    expect(steps[2].system).toBe('Notion')
  })
  it('guesses durations from the text', () => {
    const { steps } = parseDoc('Review the draft, 2 hours\nQuick call, 15 min')
    expect(steps[0].durationMinutes).toBe(120)
    expect(steps[1].durationMinutes).toBe(15)
  })
  it('skips headings and chains inputs/outputs', () => {
    const { steps, skipped } = parseDoc('Onboarding process:\n1. Discovery call\n2. Send proposal')
    expect(skipped).toContain('Onboarding process:')
    expect(steps).toHaveLength(2)
    expect(steps[1].inputs).toEqual(steps[0].outputs)
  })
  it('docToProcess returns a loadable process', () => {
    const { process } = docToProcess('1. Do the thing\n2. Check the thing', 'Imported')
    expect(process.name).toBe('Imported')
    expect(process.steps).toHaveLength(2)
  })
})

describe('paste-back', () => {
  const before: Process = {
    id: 't',
    name: 'T',
    description: '',
    steps: [
      { id: 'a', title: 'Discovery call', owner: 'Sales', system: 'Phone', type: 'task', durationMinutes: 30, inputs: [], outputs: [] },
      { id: 'b', title: 'Collect payment', owner: 'Finance', system: 'Stripe', type: 'payment', durationMinutes: 15, inputs: [], outputs: [] },
    ],
  }
  it('extracts JSON from a fenced code block in an AI reply', () => {
    const reply = 'Here is the updated map:\n```json\n' + JSON.stringify(before) + '\n```\nWhat changed: nothing.'
    expect(extractProcessFromReply(reply).steps).toHaveLength(2)
  })
  it('extracts raw JSON without a fence', () => {
    expect(extractProcessFromReply(JSON.stringify(before)).name).toBe('T')
  })
  it('throws a helpful error when there is no JSON', () => {
    expect(() => extractProcessFromReply('Sure, happy to help!')).toThrow(/No JSON/)
  })
  it('diffs two versions by title', () => {
    const after: Process = {
      ...before,
      steps: [
        before.steps[1],
        before.steps[0],
        { id: 'c', title: 'Approve payment', owner: 'Manager', system: 'Email', type: 'approval', durationMinutes: 15, inputs: [], outputs: [] },
      ],
    }
    const diff = diffProcesses(before, after)
    expect(diff.added).toEqual(['Approve payment'])
    expect(diff.moved).toContain('Collect payment')
    expect(diff.unchangedOrder).toBe(false)
  })
})
