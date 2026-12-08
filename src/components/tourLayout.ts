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

export function clampSpotlightRect(
  rect: RectLike,
  viewportHeight: number,
): { top: number; left: number; width: number; height: number } {
  const maxHeight = Math.round(viewportHeight * SPOTLIGHT_MAX_HEIGHT_FRACTION)
  if (rect.height <= maxHeight) {
    return { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
  }
  // Huge target (e.g. the whole canvas): spotlight the top slice of it,
  // centred in the viewport, so the card and badge still have somewhere
  // to go and the user can see what the step is about.
  const height = maxHeight
  const top = Math.max(8, Math.min(rect.top, (viewportHeight - height) / 2))
  return { top, left: rect.left, width: rect.width, height }
}

export function isRectInView(rect: RectLike, viewportHeight: number, margin = 80): boolean {
  return rect.top >= margin && rect.bottom <= viewportHeight - margin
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
  if (viewport.width < 640) {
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
