import { useEffect, useState } from 'react'

export interface TourStep {
  id: string
  target: string
  title: string
  body: string
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: 'map',
    target: 'tour-canvas',
    title: 'Your map',
    body: 'A Reflow map is your process, in order. Each step has an owner, a system, and a time.',
  },
  {
    id: 'reorder',
    target: 'tour-step-0',
    title: 'Reorder a step',
    body: 'Drag a step by its handle, or use the arrows. The audit re-runs on every move.',
  },
  {
    id: 'audit',
    target: 'tour-health',
    title: 'Read the audit',
    body: 'This is the health score. Open the Audit tab for the exact flags behind it.',
  },
  {
    id: 'optimize',
    target: 'tour-optimize',
    title: 'Optimize the flow',
    body: 'Optimize finds the highest-health ordering and applies it. If it is already optimal, it says so.',
  },
  {
    id: 'chat',
    target: 'tour-chat',
    title: 'Ask the AI chat',
    body: 'Tell it what to change in plain words — move, add, or ask what breaks. It works with the Claude and ChatGPT you already pay for.',
  },
  {
    id: 'save',
    target: 'tour-views',
    title: 'Save, share, branch',
    body: 'Views holds templates, views, your library, branches, and import. Maps save automatically in this browser.',
  },
]

interface Props {
  step: number
  onStep: (step: number) => void
  onClose: () => void
}

/**
 * Professional first-run tour: one focused step at a time, one
 * highlighted element, progress indicator, Skip. The main page
 * stays clean — the tutorial lives here, not in notes on the page.
 */
export default function Tour({ step, onStep, onClose }: Props) {
  const current = TOUR_STEPS[step]
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    const update = () => {
      const el = document.getElementById(current.target)
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        // Measure after the scroll settles.
        window.setTimeout(() => {
          const next = document.getElementById(current.target)
          if (next) setRect(next.getBoundingClientRect())
        }, 350)
      } else {
        setRect(null)
      }
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [current.target])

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

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`Tour, step ${step + 1} of ${TOUR_STEPS.length}`}>
      <div className="absolute inset-0 bg-ink/50" aria-hidden />
      {rect && (
        <div
          className="pointer-events-none absolute rounded-none border-2 border-signal bg-transparent shadow-[0_0_0_4px_rgba(255,230,0,0.35)]"
          style={{ top: rect.top - 4, left: rect.left - 4, width: rect.width + 8, height: rect.height + 8 }}
          aria-hidden
        />
      )}
      <div className="absolute bottom-4 left-1/2 w-[min(92vw,480px)] -translate-x-1/2 rounded-none border-2 border-ink bg-card p-4 shadow-[4px_4px_0_#000000]">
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
        <h2 className="mt-3 font-display text-lg font-bold uppercase tracking-wide">{current.title}</h2>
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
      </div>
    </div>
  )
}
