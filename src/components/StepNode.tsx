import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ProcessStep } from '../model/types'
import { largestAmount } from '../audit/amounts'
import type { Finding } from '../audit/engine'
import { TYPE_COLOURS } from '../brand/tokens'

interface Props {
  step: ProcessStep
  index: number
  selected: boolean
  findings: Finding[]
  onSelect: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
  isFirst: boolean
  isLast: boolean
  compact?: boolean
  /** Timeline view draws its own number on the spine — hide the duplicate badge. */
  hideIndex?: boolean
}

const TYPE_LABEL: Record<string, string> = {
  task: 'Task',
  approval: 'Approval',
  decision: 'Decision',
  payment: 'Payment',
  communication: 'Message',
  automated: 'Auto',
}

export default function StepNode({ step, index, selected, findings, onSelect, onMoveUp, onMoveDown, onDelete, isFirst, isLast, compact, hideIndex }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id })
  const amount = largestAmount(step.title)
  const hasError = findings.some((f) => f.severity === 'error')
  const hasWarning = findings.some((f) => f.severity === 'warning')
  const moneyOut = /pay|refund|wire|payout|reimburse/i.test(step.title) && !/collect|receive/i.test(step.title)
  const typeColour = TYPE_COLOURS[step.type] ?? '#111111'

  return (
    <div
      id={`tour-step-${index}`}
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative w-full rounded-none border-2 bg-card text-left shadow-[2px_2px_0_#000000] ${
        isDragging ? 'opacity-70' : ''
      } ${selected ? 'border-signal' : 'border-ink'} ${hasError ? 'border-danger' : ''} ${compact ? 'p-2.5' : 'p-3.5'}`}
      onClick={onSelect}
    >
      <span className="absolute -left-px top-0 h-full w-1.5 rounded-none" style={{ background: typeColour }} aria-hidden />
      <div className="flex items-start gap-2.5 pl-1">
        <button
          type="button"
          data-drag-handle
          {...attributes}
          {...listeners}
          aria-label={`Drag ${step.title} to reorder`}
          className="mt-0.5 flex h-11 w-11 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-none font-mono text-base leading-none text-ink-soft hover:bg-paper-deep active:cursor-grabbing"
          onClick={(e) => e.stopPropagation()}
        >
          ⠿
        </button>
        {!hideIndex && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-none border-2 border-ink bg-paper font-display text-sm font-bold">
            {index + 1}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={`break-words font-display font-bold leading-snug text-ink ${compact ? 'text-sm' : 'text-base'}`}>{step.title}</p>
          <p className="mt-1 font-mono text-[11px] leading-relaxed text-ink-soft">
            {step.owner ? step.owner : '⚠ NO OWNER'} · {step.system} · {step.durationMinutes} min · {TYPE_LABEL[step.type] ?? step.type}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {amount && <span className="rounded-none border border-ink bg-paper px-1.5 py-0.5 font-mono text-[11px] font-semibold">${amount.value.toLocaleString()}</span>}
            {moneyOut && <span className="rounded-none bg-signal px-1.5 py-0.5 text-[11px] font-semibold text-ink">Money out — needs approval</span>}
            {hasError && <span className="rounded-none bg-danger px-1.5 py-0.5 text-[11px] font-semibold text-white">Audit: problem</span>}
            {!hasError && hasWarning && <span className="rounded-none bg-gold px-1.5 py-0.5 text-[11px] font-semibold text-ink">Audit: check</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={onMoveUp} disabled={isFirst} className="flex min-h-11 min-w-11 items-center justify-center rounded-none border border-line bg-paper px-2 py-0.5 text-sm disabled:opacity-30" aria-label="Move earlier">↑</button>
          <button type="button" onClick={onMoveDown} disabled={isLast} className="flex min-h-11 min-w-11 items-center justify-center rounded-none border border-line bg-paper px-2 py-0.5 text-sm disabled:opacity-30" aria-label="Move later">↓</button>
          <button type="button" onClick={onDelete} className="flex min-h-11 min-w-11 items-center justify-center rounded-none border border-line bg-paper px-2 py-0.5 text-sm text-danger" aria-label="Delete step">✕</button>
        </div>
      </div>
    </div>
  )
}
