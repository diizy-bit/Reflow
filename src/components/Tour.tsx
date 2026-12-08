import { useCallback, useEffect, useRef, useState } from 'react'
import {
  chooseCardPlacement,
  clampSpotlightRect,
  clampedScrollTop,
  dockReservedHeight,
  isNarrowViewport,
  scrollOffsetForRect,
  type CardPosition,
  type RectLike,
} from './tourLayout'

export interface TourStep {
  id: string
  target: string
  title: string
  body: string
  /** Short "look here" cue, e.g. "the health score". Rendered on the card. */
  cue: string
}

export const TOUR_STEPS: TourStep[] = [
  {
    // Step 1 fix (Dec 8, Trey): this used to target the whole canvas
    // (`tour-canvas`) — a ~2000px box. On desktop, centring that box
    // put START off-screen and the spotlight covered the header; on a
    // folded iPhone Duo the docked card covered the spotlight. It now
    // targets the first step card: small, specific, and the same
    // element in every view. Step 2 moves to the second step card.
    id: 'map',
    target: 'tour-step-0',
    title: 'Your map',
    body: 'A Reflow map is your process, in order — starting here. Each step has an owner, a system, and a time.',
    cue: 'step 1 — where your map starts',
  },
  {
    id: 'reorder',
    target: 'tour-step-1',
    title: 'Reorder a step',
    body: 'Drag a step by its handle, or use the arrows. The audit re-runs on every move.',
    cue: 'step 2',
  },
  {
    // Step 3 fix (Dec 8, Trey): this used to target `tour-health` —
    // the tiny health badge in the header. After Steps 1-2 had
    // scrolled the page down, that badge sat far ABOVE the viewport,
    // and the (then inverted) scroll offset sent the camera all the
    // way to the bottom of the page on desktop. It now targets the
    // Live audit panel itself — the thing the step is actually about,
    // a real content panel in the rail that can be centred — and the
    // body says so. The header badge is still visible in the panel.
    id: 'audit',
    target: 'tour-audit-panel',
    title: 'Read the audit',
    body: 'This is the live audit — the health score and the exact flags behind it, for the current order.',
    cue: 'the live audit panel',
  },
  {
    id: 'optimize',
    target: 'tour-optimize',
    title: 'Optimize the flow',
    body: 'Optimize finds the highest-health ordering and applies it. If it is already optimal, it says so.',
    cue: 'the Optimize button',
  },
  {
    id: 'chat',
    target: 'tour-chat-panel',
    title: 'Ask the AI chat',
    body: 'Tell it what to change in plain words — move, add, or ask what breaks. It works with the Claude and ChatGPT you already pay for.',
    cue: 'the AI chat panel',
  },
  {
    id: 'save',
    target: 'tour-views',
    title: 'Save, share, branch',
    body: 'Views holds templates, views, your library, branches, and import. Maps save automatically in this browser.',
    cue: 'the Views menu',
  },
]

interface Props {
  step: number
  onStep: (step: number) => void
  onClose: () => void
}

type Spotlight = { top: number; left: number; width: number; height: number }

/** Best-effort card height before the card has been measured. */
const ESTIMATED_CARD_HEIGHT = 280

/**
 * Professional first-run tour — the camera actually follows, and
 * while it is open it is a TRUE MODAL: nothing behind it can be
 * clicked, dragged, edited, or scrolled. Only the tour's own
 * controls work (Next / Back / Skip / Done, Esc, tour arrow keys).
 * The highlighted target is for looking at, not touching.
 *
 * Camera (fixed Dec 8, twice): the old tour scrolled with
 * `block: 'nearest'`, measured the target once 350ms later, and
 * never re-measured. v0.3.3 centred the target and re-measured, but
 * Step 1 still targeted the whole canvas and on a narrow phone the
 * docked card covered the spotlight — scrollIntoView('center')
 * centres in the FULL viewport and ignores the card sitting over
 * the bottom of the screen. The camera now scrolls with an explicit
 * offset (see tourLayout.scrollOffsetForRect) so the target lands
 * centred in the space ABOVE the docked card on narrow screens.
 */
export default function Tour({ step, onStep, onClose }: Props) {
  const current = TOUR_STEPS[step]
  const [spot, setSpot] = useState<Spotlight | null>(null)
  const [cardPos, setCardPos] = useState<CardPosition | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const recenterTimer = useRef<number | null>(null)

  const cardHeight = useCallback(
    () => cardRef.current?.offsetHeight ?? ESTIMATED_CARD_HEIGHT,
    [],
  )

  const measure = useCallback((): RectLike | null => {
    const el = document.getElementById(current.target)
    if (!el) return null
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return null
    return r
  }, [current.target])

  const applyRect = useCallback((r: RectLike) => {
    // On narrow screens the spotlight must fit above the docked card.
    const reserved = isNarrowViewport(window.innerWidth) ? dockReservedHeight(ESTIMATED_CARD_HEIGHT) : 0
    setSpot(clampSpotlightRect(r, window.innerHeight, reserved))
  }, [])

  // Camera: find the target (it may mount late, e.g. the chat panel
  // after App switches the rail), centre it in the USABLE viewport,
  // then keep measuring until its position has settled.
  useEffect(() => {
    let cancelled = false
    const timers: number[] = []
    setSpot(null)
    setCardPos(null)

    const settle = () => {
      for (const delay of [250, 550]) {
        timers.push(window.setTimeout(() => {
          if (cancelled) return
          const r = measure()
          if (r) applyRect(r)
        }, delay))
      }
    }

    const centre = () => {
      const el = document.getElementById(current.target)
      if (!el) return false
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) return false
      // Explicit offset scroll, not scrollIntoView('center'): on a
      // narrow phone the target must land above the docked card.
      // The offset is clamped to the document so the camera can
      // never overshoot to the bottom of the page (Step 3 fix).
      const offset = scrollOffsetForRect(r, { width: window.innerWidth, height: window.innerHeight }, cardHeight())
      if (Math.abs(offset) > 2) {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight
        window.scrollTo({ top: clampedScrollTop(window.scrollY, offset, maxScroll), behavior: 'smooth' })
      }
      return true
    }

    // Poll every 100ms for up to ~1.2s: the element may not exist yet.
    let attempts = 0
    const poll = window.setInterval(() => {
      if (cancelled) return
      attempts += 1
      const r = measure()
      if (r) {
        window.clearInterval(poll)
        centre()
        settle()
      } else if (attempts >= 12) {
        window.clearInterval(poll)
      }
    }, 100)
    // First try immediately too, so a visible target does not wait.
    if (measure()) {
      window.clearInterval(poll)
      centre()
      settle()
    }

    // Keep following: scroll, resize, and the target itself changing
    // size (rail switch, view change, step content changing).
    const onScroll = () => {
      const r = measure()
      if (!r) return
      applyRect(r)
      // A target is only "in view" when it sits fully in the usable
      // area — above the docked card on narrow screens.
      const usableBottom = isNarrowViewport(window.innerWidth)
        ? window.innerHeight - dockReservedHeight(cardHeight())
        : window.innerHeight
      const inView = r.top >= 80 && r.bottom <= usableBottom - 8
      if (!inView) {
        if (recenterTimer.current) window.clearTimeout(recenterTimer.current)
        recenterTimer.current = window.setTimeout(() => {
          if (cancelled) return
          centre()
          settle()
        }, 700)
      }
    }
    const onResize = () => {
      const r = measure()
      if (r) applyRect(r)
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    const el = document.getElementById(current.target)
    const observer = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(onResize) : null
    observer?.observe(el as Element)

    return () => {
      cancelled = true
      window.clearInterval(poll)
      timers.forEach((t) => window.clearTimeout(t))
      if (recenterTimer.current) window.clearTimeout(recenterTimer.current)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      observer?.disconnect()
    }
  }, [current.target, measure, applyRect, cardHeight])

  // Card placement: near the spotlight, measured from the real card.
  useEffect(() => {
    if (!spot) return
    const place = () => {
      const height = cardRef.current?.offsetHeight ?? ESTIMATED_CARD_HEIGHT
      setCardPos(
        chooseCardPlacement(
          { top: spot.top, bottom: spot.top + spot.height, left: spot.left, right: spot.left + spot.width },
          height,
          { width: window.innerWidth, height: window.innerHeight },
        ),
      )
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [spot, step])

  // TRUE MODAL LOCK: while the tour is open, nothing behind it can
  // be used. Blocks user scrolling (wheel / touch / scroll keys),
  // traps Tab focus inside the tour card, and blocks Escape-except-
  // close / tour arrow keys. The tour's own programmatic scroll
  // (window.scrollTo in centre()) is NOT a user gesture, so the
  // camera still works. Restored fully on unmount.
  useEffect(() => {
    const card = () => cardRef.current
    const insideCard = (t: EventTarget | null) =>
      t instanceof Node && !!card()?.contains(t)

    const onWheel = (e: WheelEvent) => {
      if (!insideCard(e.target)) e.preventDefault()
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!insideCard(e.target)) e.preventDefault()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if (e.key === 'ArrowRight' && step < TOUR_STEPS.length - 1) {
        e.preventDefault()
        onStep(step + 1)
        return
      }
      if (e.key === 'ArrowLeft' && step > 0) {
        e.preventDefault()
        onStep(step - 1)
        return
      }
      // Tab: trap focus inside the card.
      if (e.key === 'Tab') {
        const el = card()
        if (!el) return
        const focusables = Array.from(
          el.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])'),
        ).filter((n) => !n.hasAttribute('disabled'))
        if (focusables.length === 0) {
          e.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
        return
      }
      // Scroll keys (Space / PageUp / PageDown / Home / End) must not
      // scroll the page behind the tour — unless focus is on a tour
      // button, where Space/Enter is the button itself.
      if ([' ', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && !insideCard(e.target)) {
        e.preventDefault()
      }
    }
    // Focus the card's primary action on open so Tab starts inside.
    const nextBtn = card()?.querySelector<HTMLElement>('button[data-tour-primary]')
    nextBtn?.focus()

    document.addEventListener('wheel', onWheel, { passive: false, capture: true })
    document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('wheel', onWheel, { capture: true })
      document.removeEventListener('touchmove', onTouchMove, { capture: true })
      document.removeEventListener('keydown', onKey, true)
    }
  }, [step, onStep, onClose])

  const last = step === TOUR_STEPS.length - 1
  const next = last ? null : TOUR_STEPS[step + 1]
  // Fallback card position while the spotlight is still settling.
  // On narrow screens this is the dock, with room left above it for
  // the target — never centred over the target.
  const cardStyle: React.CSSProperties = cardPos
    ? { top: cardPos.top, left: cardPos.left, width: cardPos.width }
    : { bottom: 16, left: '50%', transform: 'translateX(-50%)', width: 'min(92vw, 480px)' }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={`Tour, step ${step + 1} of ${TOUR_STEPS.length}`}
      // The overlay itself swallows pointer input: nothing behind it
      // — including the highlighted step — can be clicked or dragged.
      // Only the tour card (below) receives pointer events.
      onPointerDown={(e) => {
        if (!(e.target as Element).closest?.('[data-tour-card]')) e.preventDefault()
      }}
    >
      {/* Dim everything except the spotlight. The spotlight div below
          carries a 9999px box-shadow, so the dim is a real cutout.
          Clicking the dim does NOT close the tour — only Skip / Done /
          Esc close it, so a stray tap cannot dismiss it mid-step. */}
      <div className="absolute inset-0 bg-ink/10" aria-hidden />
      {spot && (
        <div
          className="pointer-events-none absolute rounded-none border-[3px] border-signal"
          style={{
            top: spot.top - 4,
            left: spot.left - 4,
            width: spot.width + 8,
            height: spot.height + 8,
            boxShadow: '0 0 0 9999px rgba(17,17,17,0.55)',
          }}
          aria-hidden
        >
          <span className="tour-pulse-ring absolute -inset-2 rounded-none border-2 border-signal" aria-hidden />
          <span className="absolute -left-4 -top-4 flex h-8 w-8 items-center justify-center rounded-none border-2 border-ink bg-signal font-display text-base font-black text-ink shadow-[2px_2px_0_#000000]">
            {step + 1}
          </span>
        </div>
      )}
      <div
        ref={cardRef}
        data-tour-card
        className="absolute rounded-none border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#000000]"
        style={cardStyle}
      >
        {cardPos?.placement === 'below' && cardPos.arrowX !== null && (
          <span
            className="absolute -top-[9px] h-4 w-4 rotate-45 border-l-2 border-t-2 border-ink bg-card"
            style={{ left: cardPos.arrowX - cardPos.left - 8 }}
            aria-hidden
          />
        )}
        {cardPos?.placement === 'above' && cardPos.arrowX !== null && (
          <span
            className="absolute -bottom-[9px] h-4 w-4 rotate-45 border-b-2 border-r-2 border-ink bg-card"
            style={{ left: cardPos.arrowX - cardPos.left - 8 }}
            aria-hidden
          />
        )}
        {cardPos?.placement === 'dock' && (
          <p className="mb-2 animate-bounce text-center font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
            ↑ Look up — {current.cue}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink-soft">
            Step {step + 1} of {TOUR_STEPS.length}
          </p>
          <button type="button" onClick={onClose} className="rounded-none border border-line px-2 py-0.5 text-xs font-bold" aria-label="Skip tour">
            Skip
          </button>
        </div>
        <div className="mt-2 h-1.5 w-full rounded-none bg-paper-deep" aria-hidden>
          <div className="h-full rounded-none bg-signal" style={{ width: `${((step + 1) / TOUR_STEPS.length) * 100}%` }} />
        </div>
        <p className="mt-3 inline-block rounded-none bg-signal px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
          ▶ Look at {current.cue}
        </p>
        <h2 className="mt-2 font-display text-lg font-bold uppercase tracking-wide">{current.title}</h2>
        <p className="mt-1 text-sm leading-relaxed">{current.body}</p>
        <div className="mt-4 flex justify-between gap-2">
          <button
            type="button"
            onClick={() => onStep(step - 1)}
            disabled={step === 0}
            className="rounded-none border-2 border-ink bg-paper px-4 py-1.5 text-sm font-bold disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            data-tour-primary
            onClick={() => (last ? onClose() : onStep(step + 1))}
            autoFocus
            className="rounded-none bg-signal px-4 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]"
          >
            {last ? 'Done' : 'Next'}
          </button>
        </div>
        {next && (
          <p className="mt-3 border-t border-line pt-2 font-mono text-[11px] text-ink-soft">
            Next: {next.title} — look at {next.cue}
          </p>
        )}
      </div>
    </div>
  )
}
