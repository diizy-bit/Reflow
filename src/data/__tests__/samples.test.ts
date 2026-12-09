import { describe, expect, it } from 'vitest'
import { SAMPLE_PROCESSES } from '../samples'
import { runAudit } from '../../audit/engine'
import { optimizeFlow } from '../../audit/optimize'
import { arrayMove } from '@dnd-kit/sortable'

/**
 * The demo story (v0.6.1) — the first map a visitor sees, and the
 * 30-second talk track in docs/demo-script.md. These numbers are
 * the demo: if they change, the script is wrong, so they are pinned.
 */
describe('demo map — AI Consulting Engagement', () => {
  const demo = SAMPLE_PROCESSES[0]

  it('is the first sample and is the AI consulting engagement', () => {
    expect(demo.id).toBe('ai-consulting-engagement')
    expect(demo.steps).toHaveLength(9)
    expect(demo.steps.map((s) => s.title)).toEqual([
      'Discovery call',
      'Send proposal & SOW — $100,000',
      'Client signs SOW',
      'Approve payment of $100,000',
      'Pay subcontractor $100,000',
      'Build the AI solution',
      'Review with client',
      'Deploy & handover',
      'Collect final payment',
    ])
  })

  it('starts at 93/100 — one warning, verify the high-value payment', () => {
    const audit = runAudit(demo)
    expect(audit.health).toBe(93)
    expect(audit.errors).toHaveLength(0)
    expect(audit.warnings.map((w) => w.code)).toContain('high-value-verify')
  })

  it('dragging the payment before its approval drops it to 39/100', () => {
    const payIdx = demo.steps.findIndex((s) => s.id === 'ac-5')
    const moved = { ...demo, steps: arrayMove(demo.steps, payIdx, 0) }
    const audit = runAudit(moved)
    expect(audit.health).toBe(39)
    expect(audit.errors.map((e) => e.code)).toContain('high-value-money-out')
    expect(audit.errors.map((e) => e.code)).toContain('money-out-no-approval')
    expect(audit.errors.map((e) => e.code)).toContain('input-before-producer')
  })

  it('Optimize restores the broken order to 93/100', () => {
    const payIdx = demo.steps.findIndex((s) => s.id === 'ac-5')
    const broken = { ...demo, steps: arrayMove(demo.steps, payIdx, 0) }
    const result = optimizeFlow(broken)
    expect(result.alreadyOptimal).toBe(false)
    expect(result.beforeHealth).toBe(39)
    expect(result.afterHealth).toBe(93)
    expect(result.afterAudit.errors).toHaveLength(0)
  })

  it('the other samples stay clean at 100/100', () => {
    for (const sample of SAMPLE_PROCESSES.slice(1)) {
      expect(runAudit(sample).health).toBe(100)
    }
  })
})
