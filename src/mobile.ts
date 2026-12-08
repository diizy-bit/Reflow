/**
 * Mobile layout decisions for Reflow — pure functions, unit-tested.
 *
 * Trey's phone is an iPhone Duo: folded it is a narrow phone
 * (~360-400px CSS width), folded out it is a wide tablet
 * (~768-900px). The app must not just stretch the phone layout:
 *  - folded (narrow): single column, Timeline default, rail stacked
 *    below the canvas, menus/modals as bottom sheets;
 *  - folded out (wide tablet): Timeline + audit rail side-by-side,
 *    because there is room — the old `lg` (1024px) breakpoint wasted
 *    that width by stacking;
 *  - desktop (>=1024px): side-by-side with the wider rail.
 */

export const MIN_TOUCH_TARGET_PX = 44
export const NARROW_MAX_WIDTH = 640
export const SIDE_RAIL_MIN_WIDTH = 768

export type MobileLayout = 'stacked' | 'side-by-side'

export function isNarrowWidth(width: number): boolean {
  return width < NARROW_MAX_WIDTH
}

/** Rail sits beside the canvas from 768px up — Duo folded out. */
export function shouldShowSideRail(width: number): boolean {
  return width >= SIDE_RAIL_MIN_WIDTH
}

export function layoutForWidth(width: number): MobileLayout {
  return shouldShowSideRail(width) ? 'side-by-side' : 'stacked'
}

/** A control is thumb-usable when its hit area is >= 44px. */
export function isTouchTargetBigEnough(heightPx: number, widthPx: number): boolean {
  return heightPx >= MIN_TOUCH_TARGET_PX && widthPx >= MIN_TOUCH_TARGET_PX
}
