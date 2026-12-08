import { describe, expect, it } from 'vitest'
import {
  MIN_TOUCH_TARGET_PX,
  isNarrowWidth,
  isTouchTargetBigEnough,
  layoutForWidth,
  shouldShowSideRail,
} from '../../mobile'

describe('mobile layout — iPhone Duo folded vs folded out', () => {
  it('folded narrow (~360-400px) stacks, folded out (~768-900px) goes side-by-side', () => {
    expect(layoutForWidth(360)).toBe('stacked')
    expect(layoutForWidth(390)).toBe('stacked')
    expect(layoutForWidth(639)).toBe('stacked')
    // Duo folded out: wide tablet, rail beside the Timeline.
    expect(layoutForWidth(768)).toBe('side-by-side')
    expect(layoutForWidth(844)).toBe('side-by-side')
    expect(layoutForWidth(900)).toBe('side-by-side')
    expect(layoutForWidth(1280)).toBe('side-by-side')
  })

  it('side rail appears from 768px, not the old 1024px breakpoint', () => {
    expect(shouldShowSideRail(767)).toBe(false)
    expect(shouldShowSideRail(768)).toBe(true)
    expect(shouldShowSideRail(1023)).toBe(true)
  })

  it('narrow is below 640px', () => {
    expect(isNarrowWidth(390)).toBe(true)
    expect(isNarrowWidth(640)).toBe(false)
  })

  it('touch targets are at least 44px (drag handle, step controls, header buttons)', () => {
    expect(MIN_TOUCH_TARGET_PX).toBe(44)
    expect(isTouchTargetBigEnough(44, 44)).toBe(true)
    expect(isTouchTargetBigEnough(48, 44)).toBe(true)
    // The old controls were 22-32px — too small to tap reliably.
    expect(isTouchTargetBigEnough(22, 32)).toBe(false)
    expect(isTouchTargetBigEnough(32, 32)).toBe(false)
  })
})
