import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from '../Tour'
import {
  chooseCardPlacement,
  clampSpotlightRect,
  desiredTopForRect,
  dockReservedHeight,
  isNarrowViewport,
  isRectInView,
  scrollOffsetForRect,
} from '../tourLayout'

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

  it('every step has a title, one concise body, a target element id, and a look-here cue', () => {
    for (const step of TOUR_STEPS) {
      expect(step.title.length).toBeGreaterThan(0)
      expect(step.body.length).toBeGreaterThan(0)
      expect(step.body.length).toBeLessThan(200)
      expect(step.target.startsWith('tour-')).toBe(true)
      expect(step.cue.length).toBeGreaterThan(0)
      expect(step.cue.length).toBeLessThan(40)
    }
  })

  it('targets the real header/rail elements, not demo copy', () => {
    expect(TOUR_STEPS.map((s) => s.target)).toEqual([
      // Step 1 fix (Dec 8): Step 1 used to target the whole canvas
      // (`tour-canvas`) — a ~2000px box that centred badly on desktop
      // and got covered by the docked card on a folded phone. It now
      // targets the first step card; Step 2 moves to the second card.
      'tour-step-0',
      'tour-step-1',
      'tour-health',
      'tour-optimize',
      // The chat step targets the chat PANEL, not the tab row — the old
      // target (tour-chat, the tablist) highlighted the wrong thing and
      // the panel itself mounts only after App switches the rail.
      'tour-chat-panel',
      'tour-views',
    ])
  })

  it('Step 1 targets a single step card, never the whole canvas', () => {
    expect(TOUR_STEPS[0].id).toBe('map')
    expect(TOUR_STEPS[0].target).toBe('tour-step-0')
    expect(TOUR_STEPS[0].target).not.toBe('tour-canvas')
    expect(TOUR_STEPS[1].target).not.toBe(TOUR_STEPS[0].target)
  })
})

describe('tour camera — spotlight clamping', () => {
  it('leaves a normal target alone', () => {
    const r = { top: 200, left: 40, width: 300, height: 120, bottom: 320, right: 340 }
    expect(clampSpotlightRect(r, 800)).toEqual({ top: 200, left: 40, width: 300, height: 120 })
  })

  it('caps a huge target (the whole canvas) to 55% of the viewport height', () => {
    const r = { top: 100, left: 0, width: 800, height: 2000, bottom: 2100, right: 800 }
    const out = clampSpotlightRect(r, 800)
    expect(out.height).toBe(440)
    expect(out.top).toBeGreaterThanOrEqual(8)
    expect(out.top + out.height).toBeLessThanOrEqual(800)
  })
})

describe('tour camera — in-view check', () => {
  it('a centred target is in view, a below-the-fold one is not', () => {
    expect(isRectInView({ top: 200, left: 0, width: 100, height: 100, bottom: 300, right: 100 }, 800)).toBe(true)
    expect(isRectInView({ top: 750, left: 0, width: 100, height: 100, bottom: 850, right: 100 }, 800)).toBe(false)
    expect(isRectInView({ top: 10, left: 0, width: 100, height: 100, bottom: 110, right: 100 }, 800)).toBe(false)
  })
})

describe('tour camera — card placement', () => {
  it('places the card below the target when there is room', () => {
    const out = chooseCardPlacement({ top: 100, bottom: 160, left: 100, right: 400 }, 200, { width: 1200, height: 900 })
    expect(out.placement).toBe('below')
    expect(out.top).toBe(178)
    // Card is centred (left 360), target centre 250 is left of it, so
    // the arrow clamps to the card's left edge + 28.
    expect(out.arrowX).toBe(388)
    // When the target is under the card, the arrow points at its centre.
    const centred = chooseCardPlacement({ top: 100, bottom: 160, left: 500, right: 700 }, 200, { width: 1200, height: 900 })
    expect(centred.arrowX).toBe(600)
  })

  it('places the card above the target when it is near the bottom', () => {
    const out = chooseCardPlacement({ top: 700, bottom: 760, left: 100, right: 400 }, 200, { width: 1200, height: 900 })
    expect(out.placement).toBe('above')
    expect(out.top).toBe(482)
  })

  it('docks the card at the bottom on a narrow phone viewport', () => {
    const out = chooseCardPlacement({ top: 100, bottom: 160, left: 20, right: 340 }, 200, { width: 390, height: 844 })
    expect(out.placement).toBe('dock')
    expect(out.top).toBe(628)
    expect(out.arrowX).toBeNull()
  })

  it('never places the card over the target', () => {
    const out = chooseCardPlacement({ top: 300, bottom: 400, left: 100, right: 400 }, 200, { width: 1200, height: 900 })
    expect(out.placement).toBe('below')
    expect(out.top).toBeGreaterThanOrEqual(400)
  })
})

describe('tour camera — narrow-screen offset (iPhone Duo folded)', () => {
  it('is a narrow viewport at Duo-folded widths, wide when folded out', () => {
    expect(isNarrowViewport(390)).toBe(true)
    expect(isNarrowViewport(360)).toBe(true)
    expect(isNarrowViewport(640)).toBe(false)
    expect(isNarrowViewport(1200)).toBe(false)
  })

  it('centres the target in the space ABOVE the docked card on narrow screens', () => {
    // Duo folded: 390x844, card ~280px tall. Dock reserves 312px,
    // so the usable area is 532px tall; a 120px target centres at 206.
    const top = desiredTopForRect(120, { width: 390, height: 844 }, 280)
    expect(top).toBe(206)
    // And its bottom (326) is well above the dock top (844-280-16=548).
    expect(top + 120).toBeLessThan(844 - 280 - 16)
  })

  it('centres the target in the full viewport on wide screens', () => {
    expect(desiredTopForRect(120, { width: 1200, height: 900 }, 280)).toBe(390)
  })

  it('scroll offset moves the target to its desired top, never under the card', () => {
    const rect = { top: 600, left: 20, width: 350, height: 120, bottom: 720, right: 370 }
    const offset = scrollOffsetForRect(rect, { width: 390, height: 844 }, 280)
    // Desired top 206 - current top 600 = -394 (scroll up).
    expect(offset).toBe(-394)
    expect(206 + 120).toBeLessThan(844 - dockReservedHeight(280))
  })

  it('clamps the spotlight to fit above the docked card on narrow screens', () => {
    const r = { top: 100, left: 0, width: 390, height: 2000, bottom: 2100, right: 390 }
    const out = clampSpotlightRect(r, 844, dockReservedHeight(280))
    // 55% of 844 = 464, but above-the-card space is 844-312-16 = 516,
    // so the 55% cap still wins — and the spotlight fits above the card.
    expect(out.height).toBe(464)
    expect(out.top + out.height).toBeLessThanOrEqual(844 - 280 - 16)
  })
})
