import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ProcessStep } from '../model/types'
import { largestAmount } from '../audit/amounts'
import type { Finding } from '../audit/engine'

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
}

export default function StepCard({ step, index, selected, findings, onSelect, onMoveUp, onMoveDown, onDelete, isFirst, isLast }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: step.id })
  const amount = largestAmount(step.title)
  const hasError = findings.some((f) => f.severity === 'error')
  const hasWarning = findings.some((f) => f.severity === 'warning')
  const moneyOut = /pay|refund|wire|payout|reimburse/i.test(step.title) && !/collect|receive/i.test(step.title)

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rounded-xl border bg-white p-3 shadow-sm ${isDragging ? 'opacity-60 ring-2 ring-blue-400' : ''} ${selected ? 'border-blue-500 ring-1 ring-blue-500' : 'border-slate-200'} ${hasError ? 'border-l-4 border-l-red-500' : hasWarning ? 'border-l-4 border-l-amber-400' : ''}`}
      onClick={onSelect}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label="Drag to reorder"
          className="cursor-grab touch-none select-none rounded px-1 py-2 text-slate-400 hover:bg-slate-100 active:cursor-grabbing"
          onClick={(e) => e.stopPropagation()}
        >
          ⠿
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{index + 1}</span>
            <span className="truncate font-semibold text-slate-900">{step.title}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {step.owner ? `Owner: ${step.owner}` : '⚠ No owner'} · {step.system} · {step.durationMinutes} min · {step.type}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {amount && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">Detected: ${amount.value.toLocaleString()}</span>}
            {moneyOut && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">Money out — needs approval</span>}
            {hasError && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[11px] font-medium text-white">Audit: problem</span>}
            {!hasError && hasWarning && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-medium text-slate-900">Audit: check</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={onMoveUp} disabled={isFirst} className="rounded bg-slate-100 px-2 py-0.5 text-xs disabled:opacity-30" aria-label="Move up">↑</button>
          <button type="button" onClick={onMoveDown} disabled={isLast} className="rounded bg-slate-100 px-2 py-0.5 text-xs disabled:opacity-30" aria-label="Move down">↓</button>
          <button type="button" onClick={onDelete} className="rounded bg-red-50 px-2 py-0.5 text-xs text-red-700" aria-label="Delete step">✕</button>
        </div>
      </div>
    </div>
  )
}
