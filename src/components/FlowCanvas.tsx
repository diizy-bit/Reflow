import { useState } from 'react'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, horizontalListSortingStrategy, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { ProcessStep } from '../model/types'
import type { Finding } from '../audit/engine'
import StepNode from './StepNode'

export type ViewMode = 'timeline' | 'flow' | 'lanes' | 'list'

/** The default view, picked by Trey Dec 8 2026 from the layout mockups:
 * 02 — Vertical Timeline. One column, top to bottom, audit rail on the
 * side. Flow / Lanes / List stay as secondary options. */
export const DEFAULT_VIEW: ViewMode = 'timeline'

interface Props {
  steps: ProcessStep[]
  view: ViewMode
  selectedId: string | null
  findings: Finding[]
  onReorder: (steps: ProcessStep[]) => void
  onSelect: (id: string) => void
  onMove: (id: string, dir: -1 | 1) => void
  onDelete: (id: string) => void
  onAddStepAt: (index: number, owner?: string) => void
}

function Connector({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="relative mx-auto flex h-8 w-full max-w-xl items-center justify-center" aria-hidden>
      <span className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-ink" />
      <button
        type="button"
        onClick={onAdd}
        title="Add a step here"
        aria-label="Add a step here"
        className="relative z-10 flex h-6 w-6 items-center justify-center rounded-none border-2 border-ink bg-card text-sm font-bold leading-none text-ink shadow-sm transition hover:bg-signal hover:text-ink"
      >
        +
      </button>
      <span className="absolute bottom-0 left-1/2 -translate-x-1/2 font-mono text-[10px] text-ink-soft">▼</span>
    </div>
  )
}

function EndCap({ label, tone }: { label: string; tone: 'start' | 'end' }) {
  return (
    <div className="mx-auto flex w-full max-w-xl justify-center">
      <span
        className={`rounded-none border-2 px-4 py-1 font-mono text-[11px] font-semibold tracking-widest ${
          tone === 'start' ? 'border-pine bg-pine text-ink' : 'border-ink bg-ink text-paper'
        }`}
      >
        {label}
      </span>
    </div>
  )
}

export default function FlowCanvas({ steps, view, selectedId, findings, onReorder, onSelect, onMove, onDelete, onAddStepAt }: Props) {
  const [zoom, setZoom] = useState(1)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const findingsFor = (id: string) => findings.filter((f) => f.stepId === id)

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    if (view === 'lanes') {
      // Lanes: dragging within a lane reorders that lane's steps in the
      // global order; dragging to another lane moves the step there AND
      // reassigns it to that lane's owner.
      const owners: string[] = []
      steps.forEach((s) => {
        const o = s.owner || 'Unassigned'
        if (!owners.includes(o)) owners.push(o)
      })
      const laneOf = (id: string) => {
        const step = steps.find((s) => s.id === id)
        return step ? step.owner || 'Unassigned' : null
      }
      const activeLane = laneOf(String(active.id))
      const overLane = laneOf(String(over.id))
      if (!activeLane || !overLane) return
      if (activeLane === overLane) {
        const laneSteps = steps.filter((s) => (s.owner || 'Unassigned') === activeLane)
        const oldIdx = laneSteps.findIndex((s) => s.id === active.id)
        const newIdx = laneSteps.findIndex((s) => s.id === over.id)
        const moved = arrayMove(laneSteps, oldIdx, newIdx)
        const positions = steps.map((s, i) => ((s.owner || 'Unassigned') === activeLane ? i : -1)).filter((i) => i >= 0)
        const next = [...steps]
        positions.forEach((pos, i) => { next[pos] = moved[i] })
        onReorder(next)
      } else {
        const next = steps.filter((s) => s.id !== active.id)
        const overIdx = next.findIndex((s) => s.id === over.id)
        const moved = { ...steps.find((s) => s.id === active.id)!, owner: overLane === 'Unassigned' ? '' : overLane }
        next.splice(overIdx + 1, 0, moved)
        onReorder(next)
      }
      return
    }
    const oldIndex = steps.findIndex((s) => s.id === active.id)
    const newIndex = steps.findIndex((s) => s.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    onReorder(arrayMove(steps, oldIndex, newIndex))
  }

  const node = (step: ProcessStep, i: number, compact = false) => (
    <StepNode
      key={step.id}
      step={step}
      index={i}
      selected={step.id === selectedId}
      findings={findingsFor(step.id)}
      onSelect={() => onSelect(step.id)}
      onMoveUp={() => onMove(step.id, -1)}
      onMoveDown={() => onMove(step.id, 1)}
      onDelete={() => onDelete(step.id)}
      isFirst={i === 0}
      isLast={i === steps.length - 1}
      compact={compact}
    />
  )

  const zoomBar = (
    <div className="flex items-center gap-1 rounded-none border-2 border-ink bg-card px-1 py-0.5 shadow-[2px_2px_0_#000000]">
      <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))} className="px-2 py-0.5 font-bold">−</button>
      <span className="w-11 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} className="px-2 py-0.5 font-bold">+</button>
      <button type="button" onClick={() => setZoom(1)} className="border-l border-line bg-signal px-2 py-0.5 text-[11px] font-bold text-ink">Reset</button>
    </div>
  )

  if (steps.length === 0) {
    return (
      <div className="grid-lines rounded-none border-2 border-dashed border-line bg-paper-deep p-8 text-center">
        <p className="font-display text-xl font-bold uppercase tracking-wide">No steps yet — that's fine.</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
          Start from a template below, paste in an SOP, or add your first step. Reflow lays the flow out for you — you never start from a blank void.
        </p>
      </div>
    )
  }

  if (view === 'lanes') {
    const owners: string[] = []
    steps.forEach((s) => {
      const o = s.owner || 'Unassigned'
      if (!owners.includes(o)) owners.push(o)
    })
    return (
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <div className="mb-2 flex items-center justify-between">
          <p className="font-mono text-[11px] text-ink-soft">Swimlanes by owner — drag a step to another lane to reassign it.</p>
          {zoomBar}
        </div>
        <div className="grid-lines overflow-x-auto rounded-none border-2 border-ink bg-paper-deep p-3" style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
          <div className="flex min-w-max flex-col gap-3">
            {owners.map((owner) => {
              const laneSteps = steps.filter((s) => (s.owner || 'Unassigned') === owner)
              const laneMins = laneSteps.reduce((n, s) => n + s.durationMinutes, 0)
              return (
                <div key={owner} className="flex items-start gap-3 rounded-none border-2 border-line bg-card p-3">
                  <div className="w-32 shrink-0">
                    <p className="font-display text-sm font-bold">{owner}</p>
                    <p className="font-mono text-[11px] text-ink-soft">{laneSteps.length} steps · {laneMins} min</p>
                    <button type="button" onClick={() => onAddStepAt(steps.findIndex((s) => s.id === laneSteps[laneSteps.length - 1].id) + 1, owner === 'Unassigned' ? '' : owner)} className="mt-2 rounded-none border border-ink bg-signal px-2 py-0.5 text-[11px] font-bold text-ink">+ Add here</button>
                  </div>
                  <SortableContext items={laneSteps.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
                    <div className="flex flex-1 items-stretch gap-2 overflow-x-auto pb-1">
                      {laneSteps.map((step) => (
                        <div key={step.id} className="flex w-64 shrink-0 items-stretch gap-2">
                          {node(step, steps.indexOf(step), true)}
                          <span className="self-center font-mono text-ink-soft" aria-hidden>→</span>
                        </div>
                      ))}
                    </div>
                  </SortableContext>
                </div>
              )
            })}
          </div>
        </div>
      </DndContext>
    )
  }

  if (view === 'timeline') {
    // 02 — Vertical Timeline (Trey's pick, Dec 8 2026). One column,
    // top to bottom, on a single spine — the calmest layout in the
    // mockups. No zoom bar, no grid well, no START/END caps shouting:
    // small mono labels on the spine, the step number on the spine,
    // one + on the spine between steps. Drag works the same way as
    // everywhere else (PointerSensor, vertical sort).
    return (
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <p className="mb-2 font-mono text-[11px] text-ink-soft">
          Timeline — one column, top to bottom. Drag a step by its handle, or tap + on the spine to add one there.
        </p>
        <div className="rounded-none border-2 border-ink bg-card px-4 py-4 sm:px-6">
          <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <div className="relative">
              <span className="absolute bottom-2 left-[13px] top-2 w-0.5 bg-ink" aria-hidden />
              <p className="relative mb-3 ml-10 font-mono text-[11px] font-semibold uppercase tracking-widest text-ink-soft">Start</p>
              {steps.map((step, i) => (
                <div key={step.id}>
                  {i > 0 && (
                    <div className="relative flex h-7 items-center" aria-hidden>
                      <button
                        type="button"
                        onClick={() => onAddStepAt(i)}
                        title="Add a step here"
                        aria-label={`Add a step before ${step.title}`}
                        className="relative z-10 ml-[3px] flex h-6 w-6 items-center justify-center rounded-none border-2 border-ink bg-card text-sm font-bold leading-none text-ink hover:bg-signal"
                      >
                        +
                      </button>
                    </div>
                  )}
                  <div className="relative flex items-start gap-3">
                    <span
                      className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-none border-2 border-ink font-display text-sm font-bold ${
                        findingsFor(step.id).some((f) => f.severity === 'error') ? 'bg-danger text-white' : 'bg-paper'
                      }`}
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 pb-1">
                      <StepNode
                        step={step}
                        index={i}
                        selected={step.id === selectedId}
                        findings={findingsFor(step.id)}
                        onSelect={() => onSelect(step.id)}
                        onMoveUp={() => onMove(step.id, -1)}
                        onMoveDown={() => onMove(step.id, 1)}
                        onDelete={() => onDelete(step.id)}
                        isFirst={i === 0}
                        isLast={i === steps.length - 1}
                        hideIndex
                      />
                    </div>
                  </div>
                </div>
              ))}
              <div className="relative flex h-7 items-center" aria-hidden>
                <button
                  type="button"
                  onClick={() => onAddStepAt(steps.length)}
                  title="Add a step here"
                  aria-label="Add a step at the end"
                  className="relative z-10 ml-[3px] flex h-6 w-6 items-center justify-center rounded-none border-2 border-ink bg-card text-sm font-bold leading-none text-ink hover:bg-signal"
                >
                  +
                </button>
              </div>
              <p className="relative ml-10 mt-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-ink-soft">End</p>
            </div>
          </SortableContext>
        </div>
      </DndContext>
    )
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <div className="mb-2 flex items-center justify-between">
        <p className="font-mono text-[11px] text-ink-soft">
          {view === 'flow'
            ? 'Guided flow — drag a step, or tap + between steps to add one there.'
            : 'List view — same map, plain order. Switch to Flow for the connected view.'}
        </p>
        {zoomBar}
      </div>
      <div className="grid-lines rounded-none border-2 border-ink bg-paper-deep px-3 py-4" style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}>
        <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col items-center">
            {view === 'flow' && <EndCap label="▶ START" tone="start" />}
            {steps.map((step, i) => (
              <div key={step.id} className="w-full max-w-xl">
                {view === 'flow' && i > 0 && <Connector onAdd={() => onAddStepAt(i)} />}
                {view === 'flow' && i === 0 && <div className="h-3" aria-hidden />}
                {node(step, i)}
              </div>
            ))}
            {view === 'flow' && (
              <>
                <Connector onAdd={() => onAddStepAt(steps.length)} />
                <EndCap label="■ END" tone="end" />
              </>
            )}
          </div>
        </SortableContext>
      </div>
    </DndContext>
  )
}
