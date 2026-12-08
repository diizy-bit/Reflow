/**
 * Pure layout math for the guided tour camera — kept separate from
 * Tour.tsx so it can be unit-tested without a DOM.
 *
 * The old tour measured the target once, 350ms after a `nearest`
 * scroll, and never re-measured. On a phone that meant the spotlight
 * was routinely off-screen, on the wrong element, or pointing at a
 * panel that had not mounted yet (the chat rail). These helpers are
 * the contract the camera now follows:
 *  - spotlight is clamped so a huge target (the whole canvas) can
 *    never cover the viewport;
 *  - the card is placed near the target, never over it;
 *  - a target is only "in view" when it is comfortably inside the
 *    viewport, with margin for the card and the header.
 *
 * Step 1 fix (Dec 8, Trey): Step 1 used to target the whole canvas
 * (`tour-canvas`) — a ~2000px-tall box. On desktop, centring that box
 * put START off-screen and the spotlight covered the header; on a
 * narrow phone (iPhone Duo folded, ~360-400px) the docked card then
 * covered the lower half of the spotlight. Step 1 now targets the
 * first step card instead, and the camera centres the target in the
 * space ABOVE the docked card on narrow screens, not in the full
 * viewport — so the card can never cover what it is showing.
 */

export interface RectLike {
  top: number
  left: number
  width: number
  height: number
  bottom: number
  right: number
}

export interface Viewport {
  width: number
  height: number
}

export const SPOTLIGHT_MAX_HEIGHT_FRACTION = 0.55
export const CARD_WIDTH = 480
export const CARD_GAP = 18
/** Below this width the tour card is docked at the bottom of the screen. */
export const NARROW_BREAKPOINT = 640
/** Gap kept between the target and the top of the docked card. */
export const DOCK_GAP = 32

export function isNarrowViewport(width: number): boolean {
  return width < NARROW_BREAKPOINT
}

/**
 * How much vertical space the docked card reserves at the bottom of
 * a narrow screen, including the gap above it. The target must live
 * entirely above this line.
 */
export function dockReservedHeight(cardHeight: number): number {
  return cardHeight + DOCK_GAP
}

export function clampSpotlightRect(
  rect: RectLike,
  viewportHeight: number,
  /** Space reserved at the bottom (docked card on narrow screens). */
  reservedBottom = 0,
): { top: number; left: number; width: number; height: number } {
  const maxHeight = Math.min(
    Math.round(viewportHeight * SPOTLIGHT_MAX_HEIGHT_FRACTION),
    // On narrow screens the spotlight must also fit above the docked card.
    reservedBottom > 0 ? Math.max(48, viewportHeight - reservedBottom - 16) : Number.POSITIVE_INFINITY,
  )
  if (rect.height <= maxHeight) {
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
  }
  // Huge target (e.g. the whole canvas): spotlight the top slice of it,
  // centred in the viewport, so the card and badge still have somewhere
  // to go and the user can see what the step is about. On narrow
  // screens the slice must also end above the docked card's top
  // (viewport - cardHeight - 16 = viewport - reservedBottom + 16).
  const height = maxHeight
  const maxBottom =
    reservedBottom > 0 ? viewportHeight - reservedBottom + DOCK_GAP - 16 : viewportHeight
  const top = Math.max(8, Math.min(rect.top, maxBottom - height, (viewportHeight - height) / 2))
  return { top, left: rect.left, width: rect.width, height }
}

export function isRectInView(rect: RectLike, viewportHeight: number, margin = 80): boolean {
  return rect.top >= margin && rect.bottom <= viewportHeight - margin
}

/**
 * The viewport-top position a target of `rectHeight` should be scrolled
 * to. On wide screens it is centred in the full viewport. On narrow
 * screens it is centred in the space ABOVE the docked card, so the
 * card never covers it — this is the Step 1 folded-Duo fix.
 */
export function desiredTopForRect(
  rectHeight: number,
  viewport: Viewport,
  cardHeight: number,
): number {
  if (isNarrowViewport(viewport.width)) {
    const available = viewport.height - dockReservedHeight(cardHeight)
    return Math.max(8, (available - rectHeight) / 2)
  }
  return Math.max(8, (viewport.height - rectHeight) / 2)
}

/**
 * How far (in px, positive = scroll down) the page must move so the
 * target's current `rect` lands at its desired top. Use with
 * window.scrollTo — not scrollIntoView('center') — because
 * scrollIntoView centres in the FULL viewport and ignores the docked
 * card sitting over the bottom of a narrow screen.
 *
 * Step 3 fix (Dec 8, Trey): this used to return
 * `desiredTop - rect.top` — the sign was inverted, and a test
 * codified it. A target BELOW the viewport (rect.top 600, desired
 * 206) needs scrolling DOWN (+394) to bring it up, but the old code
 * returned -394 (scroll up, target moves further down). Worse, a
 * target ABOVE the viewport — Step 3's health badge in the header
 * after Steps 1-2 had scrolled the page down, rect.top ≈ -1000 —
 * returned a large POSITIVE offset (≈ +1400) and scrolled the page
 * all the way to the bottom on desktop. Correct offset is
 * `rect.top - desiredTop`: the element's document position is
 * scrollY + rect.top, and the scroll position that puts it at the
 * desired top is (scrollY + rect.top) - desiredTop.
 */
export function scrollOffsetForRect(
  rect: RectLike,
  viewport: Viewport,
  cardHeight: number,
): number {
  return rect.top - desiredTopForRect(rect.height, viewport, cardHeight)
}

/**
 * Clamp a proposed scroll position so the camera can never overshoot
 * past the top or the bottom of the document — even if the offset
 * was miscalculated, Step 3 must never land at the bottom of the page.
 */
export function clampedScrollTop(
  currentScrollY: number,
  offset: number,
  maxScroll: number,
): number {
  return Math.max(0, Math.min(currentScrollY + offset, Math.max(0, maxScroll)))
}

export type CardPlacement = 'below' | 'above' | 'dock'

export interface CardPosition {
  placement: CardPlacement
  top: number
  left: number
  width: number
  /** X (viewport coords) the card's arrow should point at. */
  arrowX: number | null
}

export function chooseCardPlacement(
  rect: { top: number; bottom: number; left: number; right: number },
  cardHeight: number,
  viewport: Viewport,
): CardPosition {
  const cardWidth = Math.min(480, viewport.width - 16)
  const left = Math.max(8, Math.min((viewport.width - cardWidth) / 2, viewport.width - cardWidth - 8))
  const targetCenterX = (rect.left + rect.right) / 2
  const arrowX = Math.max(left + 28, Math.min(targetCenterX, left + cardWidth - 28))

  // Narrow phones: always dock the card at the bottom. A floating card
  // near the target would cover the target on a 360px screen.
  if (isNarrowViewport(viewport.width)) {
    return { placement: 'dock', top: Math.max(8, viewport.height - cardHeight - 16), left, width: cardWidth, arrowX: null }
  }

  const belowTop = rect.bottom + CARD_GAP
  if (belowTop + cardHeight <= viewport.height - 8) {
    return { placement: 'below', top: belowTop, left, width: cardWidth, arrowX }
  }
  const aboveTop = rect.top - CARD_GAP - cardHeight
  if (aboveTop >= 8) {
    return { placement: 'above', top: aboveTop, left, width: cardWidth, arrowX }
  }
  return { placement: 'dock', top: Math.max(8, viewport.height - cardHeight - 16), left, width: cardWidth, arrowX: null }
}
