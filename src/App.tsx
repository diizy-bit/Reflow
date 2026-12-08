import { useEffect, useMemo, useState } from 'react'
import type { Process, ProcessStep } from './model/types'
import { newStep } from './model/types'
import { runAudit } from './audit/engine'
import { optimizeFlow, type OptimizeResult } from './audit/optimize'
import ViewsMenu from './components/ViewsMenu'
import { SAMPLE_PROCESSES } from './data/samples'
import FlowCanvas, { DEFAULT_VIEW, type ViewMode } from './components/FlowCanvas'
import StepInspector from './components/StepInspector'
import AuditPanel from './components/AuditPanel'
import ExportPanel from './components/ExportPanel'
import TestPanel from './components/TestPanel'
import ChatPanel from './components/ChatPanel'
import LibraryPanel from './components/LibraryPanel'
import ImportPanel from './components/ImportPanel'
import BranchPanel from './components/BranchPanel'
import Logo from './brand/Logo'
import type { Branch } from './model/branches'
import { createBranch, promoteBranch } from './model/branches'
import { decodeShareFromHash, loadWorkspace, saveWorkspace, type WorkspaceState } from './library/store'
import type { ChatOutcome } from './ai/chat'

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

const BRANCHES_KEY = 'reflow.branches.v1'
const HINT_KEY = 'reflow.seen-hint-v2'

function initialBranches(): Branch[] {
  const shared = decodeShareFromHash(window.location.hash)
  if (shared) {
    return [{ id: 'main', name: 'Main', process: shared, createdAt: new Date().toISOString(), parentName: null }]
  }
  try {
    const saved = localStorage.getItem(BRANCHES_KEY)
    if (saved) {
      const parsed = JSON.parse(saved) as Branch[]
      if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].process?.steps) return parsed
    }
  } catch {
    // Fall through to the sample.
  }
  const workspace: WorkspaceState | null = loadWorkspace()
  const base = workspace?.process ?? clone(SAMPLE_PROCESSES[0])
  return [{ id: 'main', name: 'Main', process: base, createdAt: new Date().toISOString(), parentName: null }]
}

type RailTab = 'chat' | 'audit' | 'inspect' | 'export'

export default function App() {
  const [branches, setBranches] = useState<Branch[]>(initialBranches)
  const [currentBranchId, setCurrentBranchId] = useState('main')
  const [view, setView] = useState<ViewMode>(DEFAULT_VIEW)
  // Calm lesson (Dec 8): the audit rail is the primary side panel.
  // Chat / Inspect / Export live behind tabs — nothing else is also
  // open underneath, so the page stops shouting all at once.
  const [rail, setRail] = useState<RailTab>('audit')
  const [selectedId, setSelectedId] = useState<string | null>(() => initialBranches()[0].process.steps[0]?.id ?? null)
  const [undoStack, setUndoStack] = useState<Process[]>([])
  const [toast, setToast] = useState('')
  const [modal, setModal] = useState<'library' | 'import' | 'branches' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [optimizeSummary, setOptimizeSummary] = useState<OptimizeResult | null>(null)
  const [hintDismissed, setHintDismissed] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) === '1'
    } catch {
      return false
    }
  })

  const currentBranch = branches.find((b) => b.id === currentBranchId) ?? branches[0]
  const process = currentBranch.process
  const audit = useMemo(() => runAudit(process), [process])
  const selected = process.steps.find((s) => s.id === selectedId) ?? null

  // Autosave the whole workspace (branches included) — best effort.
  useEffect(() => {
    try {
      localStorage.setItem(BRANCHES_KEY, JSON.stringify(branches))
    } catch {
      // Ignore.
    }
    saveWorkspace({ process, view, savedAt: new Date().toISOString() })
  }, [branches, process, view])

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }

  const setProcess = (next: Process, pushUndo = true) => {
    if (pushUndo) setUndoStack((u) => [...u.slice(-29), clone(process)])
    setBranches((bs) => bs.map((b) => (b.id === currentBranchId ? { ...b, process: clone(next) } : b)))
  }

  const undo = () => {
    const prev = undoStack[undoStack.length - 1]
    if (!prev) return
    setUndoStack((u) => u.slice(0, -1))
    setBranches((bs) => bs.map((b) => (b.id === currentBranchId ? { ...b, process: clone(prev) } : b)))
    flash('Undone — back to the previous map.')
  }

  const updateSteps = (steps: ProcessStep[]) => {
    setOptimizeSummary(null)
    setProcess({ ...process, steps })
    flash(`Reordered — health ${runAudit({ ...process, steps }).health}/100`)
  }

  /** Optimize flow: search reorderings with the real audit engine and
   * apply the highest-health valid ordering. Never faked — if the
   * flow is already optimal it says so and changes nothing. */
  const handleOptimize = () => {
    const result = optimizeFlow(process)
    setOptimizeSummary(result)
    if (result.alreadyOptimal) {
      flash(`Already optimal — ${result.beforeHealth}/100. Nothing to fix.`)
      return
    }
    setProcess({ ...process, steps: result.steps })
    setRail('audit')
    flash(`Optimized — health ${result.beforeHealth} → ${result.afterHealth}/100`)
  }

  const moveStep = (id: string, dir: -1 | 1) => {
    const idx = process.steps.findIndex((s) => s.id === id)
    const next = idx + dir
    if (idx === -1 || next < 0 || next >= process.steps.length) return
    const steps = [...process.steps]
    const [moved] = steps.splice(idx, 1)
    steps.splice(next, 0, moved)
    updateSteps(steps)
  }

  const updateStep = (step: ProcessStep) => {
    setProcess({ ...process, steps: process.steps.map((s) => (s.id === step.id ? step : s)) }, false)
  }

  const addStepAt = (index: number, owner = '') => {
    const step = { ...newStep(process.steps.length), owner }
    const steps = [...process.steps]
    steps.splice(Math.min(Math.max(0, index), steps.length), 0, step)
    setProcess({ ...process, steps })
    setSelectedId(step.id)
    flash(`Added "${step.title}" at position ${Math.min(Math.max(0, index), steps.length) + 1}`)
  }

  const deleteStep = (id: string) => {
    setProcess({ ...process, steps: process.steps.filter((s) => s.id !== id) })
    if (selectedId === id) setSelectedId(null)
  }

  const loadProcess = (next: Process) => {
    setOptimizeSummary(null)
    setProcess(clone(next))
    setSelectedId(next.steps[0]?.id ?? null)
    flash(`Loaded ${next.name}`)
  }

  const renameProcess = (name: string) => {
    setProcess({ ...process, name }, false)
  }

  const onChatApplied = (outcome: ChatOutcome) => {
    setProcess(outcome.process)
    setRail('audit')
  }

  const switchBranch = (id: string) => {
    setCurrentBranchId(id)
    const target = branches.find((b) => b.id === id)
    setSelectedId(target?.process.steps[0]?.id ?? null)
    flash(`Switched to branch "${target?.name ?? id}"`)
  }

  const createBranchFromCurrent = (name: string) => {
    const branch = createBranch(process, name, currentBranch.name)
    setBranches((bs) => [...bs, branch])
    setCurrentBranchId(branch.id)
    setSelectedId(branch.process.steps[0]?.id ?? null)
    flash(`Branched "${name}" from ${currentBranch.name}`)
  }

  const deleteBranch = (id: string) => {
    if (id === 'main') return
    if (id === currentBranchId) setCurrentBranchId('main')
    setBranches((bs) => bs.filter((b) => b.id !== id))
  }

  const promoteBranchById = (id: string) => {
    const branch = branches.find((b) => b.id === id)
    if (!branch) return
    const promoted = promoteBranch(branch)
    setBranches((bs) => bs.map((b) => (b.id === 'main' ? { ...b, process: promoted } : b)))
    setCurrentBranchId('main')
    setSelectedId(promoted.steps[0]?.id ?? null)
    flash(`Promoted "${branch.name}" to Main — health ${runAudit(promoted).health}/100`)
  }

  const dismissHint = () => {
    setHintDismissed(true)
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      // Ignore.
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b-2 border-ink bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
          <Logo />
          <div>
            <h1 className="font-display text-2xl font-black uppercase leading-none tracking-tight">Reflow</h1>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Move the step. See what breaks.</p>
          </div>
          {/* The ONE map title: this editable field IS the template name.
              The old page repeated it as a heading below and again as
              template buttons — both are gone (see Views menu). */}
          <input
            className="ml-2 min-w-40 flex-1 rounded-none border-2 border-ink bg-paper px-3 py-1.5 font-display text-base font-bold uppercase tracking-wide"
            value={process.name}
            onChange={(e) => renameProcess(e.target.value)}
            aria-label="Process name"
          />
          <span className="font-mono text-[11px] text-ink-soft">Branch: {currentBranch.name}</span>
          <span className={`rounded-none border-2 border-ink px-2.5 py-1 font-mono text-sm font-bold ${audit.health >= 90 ? 'bg-signal text-ink' : audit.health >= 70 ? 'bg-gold text-ink' : 'bg-danger text-white'}`} title="Audit health — shown here once, not repeated in the rail">
            {audit.health}/100
          </span>
          <button type="button" onClick={handleOptimize} className="rounded-none bg-signal px-4 py-1.5 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]">
            ⚡ Optimize flow
          </button>
          <button type="button" onClick={undo} disabled={undoStack.length === 0} className="rounded-none border-2 border-ink bg-paper px-3 py-1.5 text-xs font-bold disabled:opacity-40">
            ↩ Undo {undoStack.length > 0 ? `(${undoStack.length})` : ''}
          </button>
          <div className="relative">
            <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="menu" className="rounded-none border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-paper">
              ☰ Views
            </button>
            {menuOpen && (
              <ViewsMenu
                view={view}
                onViewChange={(v) => setView(v)}
                currentProcessId={process.id}
                onLoadTemplate={loadProcess}
                onOpenLibrary={() => setModal('library')}
                onOpenBranches={() => setModal('branches')}
                onOpenImport={() => setModal('import')}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>
        </div>
      </header>

      {toast && <div className="fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 rounded-none border-2 border-ink bg-ink px-4 py-2 text-sm font-semibold text-paper shadow-lg">{toast}</div>}

      <main className="mx-auto max-w-7xl px-4 py-5">
        {!hintDismissed && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-none border-2 border-gold bg-gold/15 p-3 text-sm leading-relaxed">
            <p>
              <strong>How this works:</strong> guided flow, not a blank canvas. Drag a step, tap <strong>+</strong> between steps to add one there,
              or tell the chat what to change. Every move re-runs the audit. If it breaks, you see it.
            </p>
            <button type="button" onClick={dismissHint} className="shrink-0 rounded-none border border-line bg-card px-2 py-1 text-xs font-bold">Got it ✕</button>
          </div>
        )}

        {optimizeSummary && (
          <div className="mb-4 rounded-none border-2 border-ink bg-card p-3 shadow-[2px_2px_0_#000000]" role="status">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-display text-base font-bold uppercase tracking-wide">
                {optimizeSummary.alreadyOptimal
                  ? `Already optimal — ${optimizeSummary.beforeHealth}/100. Nothing to fix.`
                  : `Optimized — health ${optimizeSummary.beforeHealth} → ${optimizeSummary.afterHealth}/100`}
              </p>
              <div className="flex gap-2">
                {!optimizeSummary.alreadyOptimal && (
                  <button type="button" onClick={undo} className="rounded-none border-2 border-ink bg-paper px-3 py-1 text-xs font-bold">↩ Undo this optimization</button>
                )}
                <button type="button" onClick={() => setOptimizeSummary(null)} className="rounded-none border border-line bg-paper px-2 py-1 text-xs font-bold" aria-label="Dismiss optimization summary">✕</button>
              </div>
            </div>
            {!optimizeSummary.alreadyOptimal && (
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {optimizeSummary.moves.map((m) => (
                  <li key={m.stepId} className="font-mono text-xs">• “{m.title}” moved {m.from} → {m.to}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 font-mono text-[11px] text-ink-soft">
              {optimizeSummary.alreadyOptimal
                ? 'No reordering scored higher, and no move would break a dependency or a payment gate.'
                : `${optimizeSummary.afterAudit.errors.length} errors · ${optimizeSummary.afterAudit.warnings.length} warnings now (was ${optimizeSummary.beforeAudit.errors.length} errors · ${optimizeSummary.beforeAudit.warnings.length} warnings). Same steps, new order only.`}
            </p>
          </div>
        )}

        <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_380px]">
          <div>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] text-ink-soft">
                {process.steps.length} steps · {audit.totalDurationMinutes} min · {audit.handoffCount} handoffs
              </p>
            </div>
            <p className="mb-3 text-xs text-ink-soft">{process.description}</p>

            {process.steps.length === 0 ? (
              <div className="grid-lines rounded-none border-2 border-dashed border-line bg-paper-deep p-6">
                <p className="font-display text-xl font-bold uppercase tracking-wide">Start from a template — not from nothing.</p>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  {SAMPLE_PROCESSES.map((p) => (
                    <button key={p.id} type="button" onClick={() => loadProcess(p)} className="rounded-none border-2 border-ink bg-card p-3 text-left shadow-[2px_2px_0_#000000] hover:bg-paper">
                      <span className="font-display text-sm font-bold">{p.name}</span>
                      <span className="mt-1 block text-xs text-ink-soft">{p.description}</span>
                      <span className="mt-2 block w-fit bg-signal px-1 font-mono text-[11px] font-bold text-ink">{p.steps.length} steps →</span>
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setModal('import')} className="mt-3 rounded-none bg-signal px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]">
                  Or paste in an SOP instead
                </button>
              </div>
            ) : (
              <FlowCanvas
                steps={process.steps}
                view={view}
                selectedId={selectedId}
                findings={audit.findings}
                onReorder={updateSteps}
                onSelect={setSelectedId}
                onMove={moveStep}
                onDelete={deleteStep}
                onAddStepAt={addStepAt}
              />
            )}

            <div className="mt-4">
              <TestPanel onLoad={loadProcess} />
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex gap-1" role="tablist" aria-label="Side panel">
              {(['chat', 'audit', 'inspect', 'export'] as RailTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={rail === t}
                  onClick={() => setRail(t)}
                  className={`flex-1 rounded-none px-2 py-2 text-xs font-bold capitalize ${rail === t ? 'bg-ink text-paper' : 'bg-card text-ink-soft ring-1 ring-line'}`}
                >
                  {t === 'chat' ? 'AI chat' : t === 'audit' ? 'Audit' : t === 'inspect' ? 'Inspect' : 'Export'}
                </button>
              ))}
            </div>
            {rail === 'chat' && <ChatPanel process={process} onChatApplied={onChatApplied} onLoadProcess={loadProcess} />}
            {rail === 'audit' && <AuditPanel audit={audit} />}
            {rail === 'inspect' && (selected ? <StepInspector step={selected} onChange={updateStep} /> : <p className="rounded-none border-2 border-dashed border-line bg-card p-4 text-sm text-ink-soft">Select a step on the canvas to inspect and edit it.</p>)}
            {rail === 'export' && <ExportPanel process={process} />}
          </div>
        </div>
      </main>

      <footer className="border-t-2 border-ink bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[11px] text-ink-soft">
          <span>Reflow 0.3.1 · Autosaved in this browser</span>
          <span>Portable JSON — same map in Claude, ChatGPT and Reflow. No Reflow AI subscription.</span>
        </div>
      </footer>

      {modal === 'library' && <LibraryPanel process={process} onLoad={loadProcess} onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportPanel onLoad={loadProcess} onClose={() => setModal(null)} />}
      {modal === 'branches' && (
        <BranchPanel
          branches={branches}
          currentBranchId={currentBranchId}
          onSwitch={switchBranch}
          onCreate={createBranchFromCurrent}
          onDelete={deleteBranch}
          onPromote={promoteBranchById}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
