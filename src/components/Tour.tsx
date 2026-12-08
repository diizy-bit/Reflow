import { useCallback, useEffect, useRef, useState } from 'react'
import {
  chooseCardPlacement,
  clampSpotlightRect,
  isRectInView,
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
    id: 'map',
    target: 'tour-canvas',
    title: 'Your map',
    body: 'A Reflow map is your process, in order. Each step has an owner, a system, and a time.',
    cue: 'the whole map',
  },
  {
    id: 'reorder',
    target: 'tour-step-0',
    title: 'Reorder a step',
    body: 'Drag a step by its handle, or use the arrows. The audit re-runs on every move.',
    cue: 'step 1',
  },
  {
    id: 'audit',
    target: 'tour-health',
    title: 'Read the audit',
    body: 'This is the health score. Open the Audit tab for the exact flags behind it.',
    cue: 'the health score',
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

/**
 * Professional first-run tour — the camera now actually follows.
 *
 * What was broken (Dec 8, Trey): the old tour scrolled with
 * `block: 'nearest'`, measured the target once 350ms later, and never
 * re-measured. On a phone the spotlight was routinely off-screen, on
 * the wrong element, or pointing at a panel that had not mounted yet
 * (the chat rail switches in App after the step changes). The card
 * also sat fixed at the bottom, far from the target, with no cue for
 * where to look next.
 *
 * Fixed camera:
 *  - poll for the target (up to ~1.2s) so rail switches can settle,
 *    then smooth-scroll it to the CENTRE of the viewport;
 *  - re-measure at 250ms and 550ms after the scroll, on every scroll
 *    and resize, and via ResizeObserver on the target itself;
 *  - if the user scrolls the target out of view, re-centre it after
 *    a short idle pause;
 *  - the spotlight is a real cutout (a huge box-shadow dims everything
 *    outside it), with a pulsing ring and a numbered badge on the
 *    target, and the card is placed NEAR the target with an arrow
 *    pointing at it — or docked at the bottom on narrow phones, with
 *    a "look here" cue naming the target.
 */
export default function Tour({ step, onStep, onClose }: Props) {
  const current = TOUR_STEPS[step]
  const [spot, setSpot] = useState<Spotlight | null>(null)
  const [cardPos, setCardPos] = useState<CardPosition | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const recenterTimer = useRef<number | null>(null)

  const measure = useCallback((): RectLike | null => {
    const el = document.getElementById(current.target)
    if (!el) return null
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return null
    return r
  }, [current.target])

  const applyRect = useCallback((r: RectLike) => {
    setSpot(clampSpotlightRect(r, window.innerHeight))
  }, [])

  // Camera: find the target (it may mount late, e.g. the chat panel
  // after App switches the rail), centre it, then keep measuring
  // until its position has settled.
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
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' })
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
      if (!isRectInView(r, window.innerHeight)) {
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
  }, [current.target, measure, applyRect])

  // Card placement: near the spotlight, measured from the real card.
  useEffect(() => {
    if (!spot) return
    const place = () => {
      const height = cardRef.current?.offsetHeight ?? 240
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && step < TOUR_STEPS.length - 1) onStep(step + 1)
      if (e.key === 'ArrowLeft' && step > 0) onStep(step - 1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [step, onStep, onClose])

  const last = step === TOUR_STEPS.length - 1
  const next = last ? null : TOUR_STEPS[step + 1]
  // Fallback card position while the spotlight is still settling:
  // docked at the bottom, so the card is never missing.
  const cardStyle: React.CSSProperties = cardPos
    ? { top: cardPos.top, left: cardPos.left, width: cardPos.width }
    : { bottom: 16, left: '50%', transform: 'translateX(-50%)', width: 'min(92vw, 480px)' }

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`Tour, step ${step + 1} of ${TOUR_STEPS.length}`}>
      {/* Dim everything except the spotlight. The spotlight div below
          carries a 9999px box-shadow, so the dim is a real cutout. */}
      <div className="absolute inset-0 bg-ink/10" aria-hidden onClick={onClose} />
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
