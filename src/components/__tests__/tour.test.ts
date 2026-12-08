import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from '../Tour'
import {
  chooseCardPlacement,
  clampSpotlightRect,
  clampedScrollTop,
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
      // Step 3 fix (Dec 8): Step 3 used to target `tour-health`, the
      // tiny badge in the header — after Steps 1-2 scrolled the page
      // down that badge sat far above the viewport, and the inverted
      // scroll offset sent the camera to the bottom of the page on
      // desktop. It now targets the Live audit panel itself.
      'tour-audit-panel',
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

  it('Step 3 targets the Live audit panel, never the header health badge', () => {
    expect(TOUR_STEPS[2].id).toBe('audit')
    expect(TOUR_STEPS[2].target).toBe('tour-audit-panel')
    expect(TOUR_STEPS[2].target).not.toBe('tour-health')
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
    // Step 3 fix (Dec 8): the sign was inverted and a test codified
    // it. A target BELOW the viewport (top 600, desired 206) needs
    // scrolling DOWN (+394) to bring it up to 206 — the old code
    // returned -394 and scrolled the wrong way.
    expect(offset).toBe(394)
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

describe('tour camera — Step 3 on desktop (Dec 8 regression)', () => {
  it('a target ABOVE the viewport scrolls UP, never down to the bottom', () => {
    // Step 3's old target, the header health badge, after Steps 1-2
    // had scrolled the page down: rect.top ≈ -1000 on a 1200x900
    // desktop. Desired top for a 44px badge is (900-44)/2 = 428.
    // Correct offset is rect.top - desired = -1428 (scroll up to the
    // top). The old inverted code returned +1428 and scrolled the
    // page all the way to the bottom.
    const rect = { top: -1000, left: 900, width: 80, height: 44, bottom: -956, right: 980 }
    const offset = scrollOffsetForRect(rect, { width: 1200, height: 900 }, 280)
    expect(offset).toBe(-1428)
    expect(offset).toBeLessThan(0)
  })

  it('a target BELOW the viewport on desktop scrolls DOWN to centre it', () => {
    // Audit panel below the fold: top 1200, height 400, desired
    // (900-400)/2 = 250 → offset +950.
    const rect = { top: 1200, left: 800, width: 360, height: 400, bottom: 1600, right: 1160 }
    expect(scrollOffsetForRect(rect, { width: 1200, height: 900 }, 280)).toBe(950)
  })

  it('the audit panel centres in the viewport on desktop, not at the bottom', () => {
    // 400px-tall audit panel on a 1200x900 desktop centres at 250.
    expect(desiredTopForRect(400, { width: 1200, height: 900 }, 280)).toBe(250)
  })

  it('the audit panel centres above the docked card on a folded Duo', () => {
    // 400px panel, Duo folded 390x844, card 280: usable area is
    // 844-312 = 532, so the panel centres at (532-400)/2 = 66.
    expect(desiredTopForRect(400, { width: 390, height: 844 }, 280)).toBe(66)
  })

  it('clampedScrollTop never scrolls past the top or the bottom of the document', () => {
    expect(clampedScrollTop(800, -1428, 2000)).toBe(0)
    expect(clampedScrollTop(800, 5000, 2000)).toBe(2000)
    expect(clampedScrollTop(800, 200, 2000)).toBe(1000)
    // A short document has no scroll room at all.
    expect(clampedScrollTop(0, 500, 0)).toBe(0)
  })
})
