import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { ProcessStep } from '../model/types'
import type { Finding } from '../audit/engine'
import StepCard from './StepCard'

interface Props {
  steps: ProcessStep[]
  selectedId: string | null
  findings: Finding[]
  onReorder: (steps: ProcessStep[]) => void
  onSelect: (id: string) => void
  onMove: (id: string, dir: -1 | 1) => void
  onDelete: (id: string) => void
}

export default function ProcessCanvas({ steps, selectedId, findings, onReorder, onSelect, onMove, onDelete }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = steps.findIndex((s) => s.id === active.id)
    const newIndex = steps.findIndex((s) => s.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    onReorder(arrayMove(steps, oldIndex, newIndex))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={steps.map((s) => s.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2">
          {steps.map((step, i) => (
            <StepCard
              key={step.id}
              step={step}
              index={i}
              selected={step.id === selectedId}
              findings={findings.filter((f) => f.stepId === step.id)}
              onSelect={() => onSelect(step.id)}
              onMoveUp={() => onMove(step.id, -1)}
              onMoveDown={() => onMove(step.id, 1)}
              onDelete={() => onDelete(step.id)}
              isFirst={i === 0}
              isLast={i === steps.length - 1}
            />
          ))}
          {steps.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No steps yet — add one below.</p>}
        </div>
      </SortableContext>
    </DndContext>
  )
}
