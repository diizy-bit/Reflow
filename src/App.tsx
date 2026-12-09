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
import Tour from './components/Tour'
import ChatPanel from './components/ChatPanel'
import LibraryPanel from './components/LibraryPanel'
import ImportPanel from './components/ImportPanel'
import BranchPanel from './components/BranchPanel'
import AuthPanel from './components/AuthPanel'
import Logo from './brand/Logo'
import type { Branch } from './model/branches'
import { createBranch, promoteBranch } from './model/branches'
import { decodeShareFromHash, loadLibrary, loadWorkspace, saveLibrary, saveWorkspace, type WorkspaceState } from './library/store'
import { decodeDraftFromHash, saveDraftToLibrary } from './library/draft'
import type { ChatOutcome } from './ai/chat'

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

const BRANCHES_KEY = 'reflow.branches.v1'
const TOUR_KEY = 'reflow.tour-seen-v1'

/** The draft preview, if the URL carries one (#d=… from Claude).
 *  A draft is NOT saved anywhere — it is only rendered. */
function initialDraft(): Process | null {
  try {
    return decodeDraftFromHash(window.location.hash)
  } catch {
    return null
  }
}

function branchesFromStorage(): Branch[] {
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

function initialBranches(): Branch[] {
  const draft = initialDraft()
  if (draft) {
    return [{ id: 'main', name: 'Main', process: draft, createdAt: new Date().toISOString(), parentName: null }]
  }
  const shared = decodeShareFromHash(window.location.hash)
  if (shared) {
    return [{ id: 'main', name: 'Main', process: shared, createdAt: new Date().toISOString(), parentName: null }]
  }
  return branchesFromStorage()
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
  const [modal, setModal] = useState<'library' | 'import' | 'branches' | 'account' | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [optimizeSummary, setOptimizeSummary] = useState<OptimizeResult | null>(null)
  const [tourOpen, setTourOpen] = useState(false)
  const [tourStep, setTourStep] = useState(0)
  // Draft preview mode (v0.6.0): a map Claude drafted, opened from a
  // #d= link. It is rendered, not stored — autosave below skips it,
  // and it only lands when the user hits Save draft.
  const [isDraft, setIsDraft] = useState(() => initialDraft() !== null)

  // First run only: open the guided tour — not over a draft preview.
  useEffect(() => {
    if (isDraft) return
    try {
      if (!localStorage.getItem(TOUR_KEY)) setTourOpen(true)
    } catch {
      // Ignore.
    }
  }, [isDraft])

  // The tour highlights one element at a time — switch the rail so
  // the highlighted panel is the one on screen.
  useEffect(() => {
    if (!tourOpen) return
    if (tourStep === 4) setRail('chat')
    else setRail('audit')
  }, [tourOpen, tourStep])

  const closeTour = () => {
    setTourOpen(false)
    try {
      localStorage.setItem(TOUR_KEY, '1')
    } catch {
      // Ignore.
    }
  }

  const startTour = () => {
    setMenuOpen(false)
    setTourStep(0)
    setTourOpen(true)
  }

  const currentBranch = branches.find((b) => b.id === currentBranchId) ?? branches[0]
  const process = currentBranch.process
  const audit = useMemo(() => runAudit(process), [process])
  const selected = process.steps.find((s) => s.id === selectedId) ?? null

  // Autosave the whole workspace (branches included) — best effort.
  // Skipped entirely in draft preview mode: a draft must not land in
  // localStorage (or anywhere) until the user explicitly saves it.
  useEffect(() => {
    if (isDraft) return
    try {
      localStorage.setItem(BRANCHES_KEY, JSON.stringify(branches))
    } catch {
      // Ignore.
    }
    saveWorkspace({ process, view, savedAt: new Date().toISOString() })
  }, [branches, process, view, isDraft])

  /** Save the previewed draft into the local library (and, once the
   *  user is signed in, they can import it to their cloud account
   *  from the Account panel). Clears the draft link and leaves
   *  preview mode. */
  const saveDraft = () => {
    saveLibrary(saveDraftToLibrary(loadLibrary(), process))
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    } catch {
      // Ignore.
    }
    setIsDraft(false)
    flash(`Saved "${process.name}" — health ${audit.health}/100`)
  }

  const discardDraft = () => {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    } catch {
      // Ignore.
    }
    setBranches(branchesFromStorage())
    setCurrentBranchId('main')
    setUndoStack([])
    setIsDraft(false)
    flash('Draft discarded — nothing was saved.')
  }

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

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* While the tour is open the app behind it is inert: nothing
          behind the tour can be clicked, dragged, or tabbed to. The
          tour itself is rendered outside these inert regions. */}
      <header inert={tourOpen} className="border-b-2 border-ink bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3 [padding-top:max(0.75rem,env(safe-area-inset-top,0.75rem))]">
          <Logo />
          <div>
            <h1 className="font-display text-2xl font-black uppercase leading-none tracking-tight">Reflow</h1>
            <p className="font-mono text-[11px] uppercase tracking-widest text-ink-soft">Move the step. See what breaks.</p>
          </div>
          {/* The ONE map title: this editable field IS the template name.
              The old page repeated it as a heading below and again as
              template buttons — both are gone (see Views menu). */}
          <input
            className="ml-2 min-h-11 min-w-40 flex-1 rounded-none border-2 border-ink bg-paper px-3 py-2 font-display text-base font-bold uppercase tracking-wide"
            value={process.name}
            onChange={(e) => renameProcess(e.target.value)}
            aria-label="Process name"
          />
          <span className="font-mono text-[11px] text-ink-soft">Branch: {currentBranch.name}</span>
          <span id="tour-health" className={`flex min-h-11 items-center rounded-none border-2 border-ink px-2.5 py-1 font-mono text-sm font-bold ${audit.health >= 90 ? 'bg-signal text-ink' : audit.health >= 70 ? 'bg-gold text-ink' : 'bg-danger text-white'}`}>
            {audit.health}/100
          </span>
          <button id="tour-optimize" type="button" onClick={handleOptimize} className="min-h-11 rounded-none bg-signal px-4 py-2 text-sm font-bold text-ink shadow-[2px_2px_0_#000000]">
            ⚡ Optimize flow
          </button>
          <button type="button" onClick={undo} disabled={undoStack.length === 0} className="min-h-11 rounded-none border-2 border-ink bg-paper px-3 py-2 text-xs font-bold disabled:opacity-40">
            ↩ Undo {undoStack.length > 0 ? `(${undoStack.length})` : ''}
          </button>
          <button type="button" onClick={() => setModal('import')} className="min-h-11 rounded-none border-2 border-ink bg-signal px-3 py-2 text-xs font-bold text-ink shadow-[2px_2px_0_#000000]">
            Import
          </button>
          <button type="button" onClick={() => setModal('account')} className="min-h-11 rounded-none border-2 border-ink bg-paper px-3 py-2 text-xs font-bold">
            Account
          </button>
          <div id="tour-views" className="relative">
            <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="menu" className="min-h-11 rounded-none border-2 border-ink bg-ink px-3 py-2 text-xs font-bold text-paper">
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
                onTakeTour={startTour}
                onClose={() => setMenuOpen(false)}
              />
            )}
          </div>
        </div>
      </header>

      {toast && <div className="fixed left-1/2 z-[60] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-none border-2 border-ink bg-ink px-4 py-2 text-center text-sm font-semibold text-paper shadow-lg [bottom:max(1rem,env(safe-area-inset-bottom,1rem))]">{toast}</div>}

      <main inert={tourOpen} className="mx-auto max-w-7xl px-4 py-5">
        {isDraft && (
          <div className="mb-4 rounded-none border-2 border-ink bg-signal p-3 shadow-[2px_2px_0_#000000]" role="status">
            <p className="font-display text-base font-bold uppercase tracking-wide">
              Draft preview — not saved yet · Health {audit.health}/100
            </p>
            <p className="mt-1 text-sm">
              Claude drafted this map from your description. You can drag steps around and
              check the audit — nothing is stored until you save it. Discard it and it&apos;s gone.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={saveDraft} className="min-h-11 rounded-none bg-ink px-4 py-2 text-sm font-bold text-paper shadow-[2px_2px_0_#000000]">
                Save draft
              </button>
              <button type="button" onClick={discardDraft} className="min-h-11 rounded-none border-2 border-ink bg-paper px-4 py-2 text-sm font-bold">
                Discard draft
              </button>
            </div>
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

        <div className="mt-4 grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_360px]" /* md = 768px: Duo folded out gets the rail side-by-side, see src/mobile.ts */>
          <div>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <p className="font-mono text-[11px] text-ink-soft">
                {process.steps.length} steps · {audit.totalDurationMinutes} min · {audit.handoffCount} handoffs
              </p>
            </div>
            <p className="mb-3 text-xs text-ink-soft">{process.description}</p>
            <p className="mb-3 text-xs text-ink-soft">
              Got your own process?{' '}
              <button type="button" onClick={() => setModal('import')} className="rounded-none bg-signal px-2 py-1 text-xs font-bold text-ink underline decoration-ink underline-offset-2">
                Import it — paste steps or a JSON file
              </button>{' '}
              You preview it first — nothing loads until you say so.
            </p>

            {process.steps.length === 0 ? (
              <div className="rounded-none border-2 border-dashed border-line bg-paper-deep p-6">
                <p className="font-display text-xl font-bold uppercase tracking-wide">No steps yet</p>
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
                  Import
                </button>
              </div>
            ) : (
              <div id="tour-canvas">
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
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div id="tour-chat" className="flex gap-1" role="tablist" aria-label="Side panel">
              {(['chat', 'audit', 'inspect', 'export'] as RailTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={rail === t}
                  onClick={() => setRail(t)}
                  className={`flex min-h-11 flex-1 items-center justify-center rounded-none px-2 py-2 text-xs font-bold capitalize ${rail === t ? 'bg-ink text-paper' : 'bg-card text-ink-soft ring-1 ring-line'}`}
                >
                  {t === 'chat' ? 'AI chat' : t === 'audit' ? 'Audit' : t === 'inspect' ? 'Inspect' : 'Export'}
                </button>
              ))}
            </div>
            {rail === 'chat' && (
              <div id="tour-chat-panel">
                <ChatPanel process={process} onChatApplied={onChatApplied} onLoadProcess={loadProcess} />
              </div>
            )}
            {rail === 'audit' && <AuditPanel audit={audit} />}
            {rail === 'inspect' && (selected ? <StepInspector step={selected} onChange={updateStep} /> : <p className="rounded-none border-2 border-dashed border-line bg-card p-4 text-sm text-ink-soft">Select a step on the canvas to inspect and edit it.</p>)}
            {rail === 'export' && <ExportPanel process={process} />}
          </div>
        </div>
      </main>

      <footer inert={tourOpen} className="border-t-2 border-ink bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[11px] text-ink-soft [padding-bottom:max(0.75rem,env(safe-area-inset-bottom,0.75rem))]">
          <span>Reflow 0.6.1 · Autosaved in this browser · Sign in for cloud + Claude</span>
        </div>
      </footer>

      {tourOpen && <Tour step={tourStep} onStep={setTourStep} onClose={closeTour} />}

      {modal === 'library' && <LibraryPanel process={process} onLoad={loadProcess} onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportPanel onLoad={loadProcess} onClose={() => setModal(null)} />}
      {modal === 'account' && <AuthPanel process={process} onClose={() => setModal(null)} />}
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
