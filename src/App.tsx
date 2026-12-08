import { useMemo, useState } from 'react'
import type { Process, ProcessStep } from './model/types'
import { newStep } from './model/types'
import { runAudit } from './audit/engine'
import { SAMPLE_PROCESSES } from './data/samples'
import ProcessCanvas from './components/ProcessCanvas'
import StepInspector from './components/StepInspector'
import AuditPanel from './components/AuditPanel'
import ExportPanel from './components/ExportPanel'
import TestPanel from './components/TestPanel'
import LoadProcess from './components/LoadProcess'

interface Snapshot {
  name: string
  at: string
  process: Process
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export default function App() {
  const [process, setProcess] = useState<Process>(() => clone(SAMPLE_PROCESSES[0]))
  const [selectedId, setSelectedId] = useState<string | null>(SAMPLE_PROCESSES[0].steps[0].id)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [toast, setToast] = useState('')

  const audit = useMemo(() => runAudit(process), [process])
  const selected = process.steps.find((s) => s.id === selectedId) ?? null

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  const updateSteps = (steps: ProcessStep[]) => {
    setProcess((p) => ({ ...p, steps }))
    flash(`Reordered — health ${runAudit({ ...process, steps }).health}/100`)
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
    setProcess((p) => ({ ...p, steps: p.steps.map((s) => (s.id === step.id ? step : s)) }))
  }

  const addStep = () => {
    const step = newStep(process.steps.length)
    setProcess((p) => ({ ...p, steps: [...p.steps, step] }))
    setSelectedId(step.id)
  }

  const duplicateStep = () => {
    if (!selected) return
    const copy: ProcessStep = { ...selected, id: `step-${Date.now().toString(36)}`, title: `${selected.title} (copy)` }
    setProcess((p) => ({ ...p, steps: [...p.steps, copy] }))
    setSelectedId(copy.id)
  }

  const deleteStep = (id: string) => {
    setProcess((p) => ({ ...p, steps: p.steps.filter((s) => s.id !== id) }))
    if (selectedId === id) setSelectedId(null)
  }

  const saveSnapshot = () => {
    const name = `Version ${String.fromCharCode(65 + snapshots.length)} · ${process.steps.length} steps`
    setSnapshots((s) => [...s, { name, at: new Date().toLocaleTimeString(), process: clone(process) }])
    flash(`Snapshot saved: ${name}`)
  }

  const loadProcess = (next: Process) => {
    setProcess(clone(next))
    setSelectedId(next.steps[0]?.id ?? null)
    flash(`Loaded ${next.name}`)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <header>
        <h1 className="text-2xl font-black tracking-tight text-slate-900">Reflow</h1>
        <p className="text-sm text-slate-600">
          A living process map. Drag steps around — Reflow works out what breaks.
          The map <em>is</em> the process: reorder it and the audit, SOP and export update with it.
        </p>
      </header>

      {toast && <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}

      <div className="mt-4 flex flex-wrap gap-2">
        {SAMPLE_PROCESSES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => loadProcess(p)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${p.id === process.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200'}`}
          >
            {p.name}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_380px]">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">{process.name}</h2>
            <div className="flex gap-2">
              <button type="button" onClick={addStep} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">+ Add step</button>
              <button type="button" onClick={duplicateStep} disabled={!selected} className="rounded bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-40">Duplicate</button>
              <button type="button" onClick={saveSnapshot} className="rounded bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">Save snapshot</button>
            </div>
          </div>
          <p className="mb-3 text-xs text-slate-500">{process.description} Drag a step by its ⠿ handle — touch works. Arrows move it one place.</p>
          <ProcessCanvas
            steps={process.steps}
            selectedId={selectedId}
            findings={audit.findings}
            onReorder={updateSteps}
            onSelect={setSelectedId}
            onMove={moveStep}
            onDelete={deleteStep}
          />
          {snapshots.length > 0 && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <h3 className="text-xs font-bold text-slate-900">Snapshots (what-if versions)</h3>
              <ul className="mt-2 flex flex-col gap-1">
                {snapshots.map((s, i) => (
                  <li key={i} className="flex items-center justify-between text-xs text-slate-600">
                    <span>{s.name} · {s.at}</span>
                    <button type="button" onClick={() => loadProcess(s.process)} className="rounded bg-slate-100 px-2 py-1 font-medium text-slate-700">Restore</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <AuditPanel audit={audit} />
          {selected && <StepInspector step={selected} onChange={updateStep} />}
          <TestPanel onLoad={loadProcess} />
          <LoadProcess onLoad={loadProcess} />
          <ExportPanel process={process} />
        </div>
      </div>

      <footer className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">
        Reflow 0.1.0 · Portable JSON model — the same map works in Claude, ChatGPT and Gemini. See README.md and src/ai/SKILL.md.
      </footer>
    </div>
  )
}
