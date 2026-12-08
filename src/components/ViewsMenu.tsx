import { useEffect, useRef } from 'react'
import type { Process } from '../model/types'
import { SAMPLE_PROCESSES } from '../data/samples'
import type { ViewMode } from './FlowCanvas'

interface Props {
  view: ViewMode
  onViewChange: (view: ViewMode) => void
  currentProcessId: string
  onLoadTemplate: (process: Process) => void
  onOpenLibrary: () => void
  onOpenBranches: () => void
  onOpenImport: () => void
  onTakeTour: () => void
  onClose: () => void
}

const VIEWS: { id: ViewMode; label: string; blurb: string }[] = [
  { id: 'timeline', label: 'Timeline', blurb: 'One column, top to bottom — the default' },
  { id: 'flow', label: 'Flow', blurb: 'Connected nodes on a spine' },
  { id: 'lanes', label: 'Lanes', blurb: 'Swimlanes by owner' },
  { id: 'list', label: 'List', blurb: 'Plain order, no canvas' },
]

/**
 * The one menu for everything secondary: view, template, library,
 * branches, import. The header keeps only the essentials — title,
 * health, Optimize, Undo — so the page stops repeating itself.
 */
export default function ViewsMenu({ view, onViewChange, currentProcessId, onLoadTemplate, onOpenLibrary, onOpenBranches, onOpenImport, onTakeTour, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [onClose])

  return (
    <div ref={ref} className="absolute right-0 top-full z-50 mt-2 max-h-[80vh] w-72 overflow-y-auto rounded-none border-2 border-ink bg-card p-3 shadow-[4px_4px_0_#000000] max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:mt-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:border-b-0 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))]" role="menu" aria-label="Views and settings">
      <p className="font-display text-xs font-bold uppercase tracking-widest text-ink-soft">View</p>
      <div className="mt-2 flex flex-col gap-1">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="menuitemradio"
            aria-checked={view === v.id}
            onClick={() => onViewChange(v.id)}
            className={`min-h-11 rounded-none border-2 px-3 py-2 text-left ${view === v.id ? 'border-ink bg-ink text-paper' : 'border-line bg-paper text-ink hover:border-ink'}`}
          >
            <span className="block text-sm font-bold">{v.label}{view === v.id ? ' ✓' : ''}</span>
            <span className={`block text-xs ${view === v.id ? 'text-paper/70' : 'text-ink-soft'}`}>{v.blurb}</span>
          </button>
        ))}
      </div>

      <p className="mt-4 font-display text-xs font-bold uppercase tracking-widest text-ink-soft">Templates</p>
      <div className="mt-2 flex flex-col gap-1">
        {SAMPLE_PROCESSES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="menuitem"
            onClick={() => {
              onLoadTemplate(JSON.parse(JSON.stringify(p)) as Process)
              onClose()
            }}
            className={`min-h-11 rounded-none border-2 px-3 py-2 text-left ${p.id === currentProcessId ? 'border-ink bg-signal text-ink' : 'border-line bg-paper text-ink hover:border-ink'}`}
          >
            <span className="block text-sm font-bold">{p.name}{p.id === currentProcessId ? ' — current' : ''}</span>
            <span className="block text-xs text-ink-soft">{p.description}</span>
          </button>
        ))}
      </div>

      <p className="mt-4 font-display text-xs font-bold uppercase tracking-widest text-ink-soft">Maps</p>
      <div className="mt-2 flex flex-col gap-1">
        <button type="button" role="menuitem" onClick={() => { onOpenLibrary(); onClose() }} className="min-h-11 rounded-none border-2 border-line bg-paper px-3 py-2 text-left text-sm font-bold hover:border-ink">Library — saved maps</button>
        <button type="button" role="menuitem" onClick={() => { onOpenBranches(); onClose() }} className="min-h-11 rounded-none border-2 border-line bg-paper px-3 py-2 text-left text-sm font-bold hover:border-ink">Branches — what-if versions</button>
        <button type="button" role="menuitem" onClick={() => { onOpenImport(); onClose() }} className="min-h-11 rounded-none border-2 border-line bg-paper px-3 py-2 text-left text-sm font-bold hover:border-ink">Import — paste an SOP</button>
      </div>

      <p className="mt-4 font-display text-xs font-bold uppercase tracking-widest text-ink-soft">Help</p>
      <div className="mt-2 flex flex-col gap-1">
        <button type="button" role="menuitem" onClick={() => { onTakeTour(); onClose() }} className="min-h-11 rounded-none border-2 border-ink bg-signal px-3 py-2 text-left text-sm font-bold text-ink">Take the tour</button>
      </div>
    </div>
  )
}
