import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from '../Tour'

describe('guided tour', () => {
  it('has six steps in the right order: map, reorder, audit, optimize, chat, save', () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual([
      'map',
      'reorder',
      'audit',
      'optimize',
      'chat',
      'save',
    ])
  })

  it('every step has a title, one concise body, and a target element id', () => {
    for (const step of TOUR_STEPS) {
      expect(step.title.length).toBeGreaterThan(0)
      expect(step.body.length).toBeGreaterThan(0)
      expect(step.body.length).toBeLessThan(200)
      expect(step.target.startsWith('tour-')).toBe(true)
    }
  })

  it('targets the real header/rail elements, not demo copy', () => {
    expect(TOUR_STEPS.map((s) => s.target)).toEqual([
      'tour-canvas',
      'tour-step-0',
      'tour-health',
      'tour-optimize',
      'tour-chat',
      'tour-views',
    ])
  })
})
