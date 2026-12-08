import { useState } from 'react'
import type { Branch } from '../model/branches'
import { compareBranches } from '../model/branches'
import { runAudit } from '../audit/engine'

interface Props {
  branches: Branch[]
  currentBranchId: string
  onSwitch: (id: string) => void
  onCreate: (name: string) => void
  onDelete: (id: string) => void
  onPromote: (id: string) => void
  onClose: () => void
}

export default function BranchPanel({ branches, currentBranchId, onSwitch, onCreate, onDelete, onPromote, onClose }: Props) {
  const [name, setName] = useState('')
  const [compareA, setCompareA] = useState(branches[0]?.id ?? '')
  const [compareB, setCompareB] = useState(branches[1]?.id ?? branches[0]?.id ?? '')
  const branchA = branches.find((b) => b.id === compareA)
  const branchB = branches.find((b) => b.id === compareB)
  const comparison = branchA && branchB && branchA.id !== branchB.id ? compareBranches(branchA, branchB) : null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/60 p-4" onClick={onClose}>
      <div className="mt-10 w-full max-w-xl rounded-none border-2 border-ink bg-card p-5 shadow-[4px_4px_0_#000000]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide">Branches — what-if versions</h2>
            <p className="mt-1 text-xs text-ink-soft">Branch the current map, edit it independently, compare it against Main, and promote it when it wins. Main is never touched until you promote.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close branches" className="rounded-none border border-line px-2 py-1 text-sm">✕</button>
        </div>

        <div className="mt-4 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-none border-2 border-ink bg-paper px-3 py-2 text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Branch name — e.g. No-QA fast lane"
            aria-label="New branch name"
          />
          <button
            type="button"
            onClick={() => {
              if (name.trim()) {
                onCreate(name.trim())
                setName('')
              }
            }}
            className="rounded-none bg-signal px-4 py-2 text-sm font-bold text-[#0E1113] shadow-[2px_2px_0_#000000]"
          >
            Branch current map
          </button>
        </div>

        <ul className="mt-4 flex flex-col gap-2">
          {branches.map((b) => {
            const audit = runAudit(b.process)
            const isCurrent = b.id === currentBranchId
            return (
              <li key={b.id} className={`flex items-center justify-between gap-2 rounded-none border-2 px-3 py-2 ${isCurrent ? 'border-signal bg-paper' : 'border-line bg-paper'}`}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">
                    {b.name} {isCurrent && <span className="rounded-none bg-signal px-1.5 py-0.5 text-[10px] text-[#0E1113]">CURRENT</span>}
                  </p>
                  <p className="font-mono text-[11px] text-ink-soft">
                    {b.process.steps.length} steps · health {audit.health}/100 · {audit.totalDurationMinutes} min · from {b.parentName ?? '—'}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {!isCurrent && (
                    <button type="button" onClick={() => onSwitch(b.id)} className="rounded-none bg-ink px-2 py-1 text-xs font-bold text-paper">Switch</button>
                  )}
                  {b.id !== 'main' && (
                    <>
                      <button type="button" onClick={() => onPromote(b.id)} className="rounded-none bg-pine px-2 py-1 text-xs font-bold text-[#0E1113]">Promote to Main</button>
                      <button type="button" onClick={() => onDelete(b.id)} className="rounded-none border border-line bg-card px-2 py-1 text-xs text-danger">Delete</button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {branches.length >= 2 && (
          <div className="mt-5 border-t-2 border-line pt-4">
            <h3 className="font-display text-base font-bold uppercase tracking-wide">Compare branches</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <select value={compareA} onChange={(e) => setCompareA(e.target.value)} className="rounded-none border-2 border-ink bg-paper px-2 py-1.5 text-sm" aria-label="Compare branch A">
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              <span className="font-bold text-ink-soft">vs</span>
              <select value={compareB} onChange={(e) => setCompareB(e.target.value)} className="rounded-none border-2 border-ink bg-paper px-2 py-1.5 text-sm" aria-label="Compare branch B">
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            {comparison && branchA && branchB && (
              <div className="mt-3 overflow-x-auto rounded-none border border-line bg-paper">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line font-mono text-[11px] text-ink-soft">
                      <th className="px-3 py-2">Measure</th>
                      <th className="px-3 py-2">{branchA.name}</th>
                      <th className="px-3 py-2">{branchB.name}</th>
                      <th className="px-3 py-2">Δ</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-line"><td className="px-3 py-2 font-semibold">Health</td><td className="px-3 py-2">{comparison.healthA}/100</td><td className="px-3 py-2">{comparison.healthB}/100</td><td className="px-3 py-2 font-bold">{comparison.healthDelta >= 0 ? '+' : ''}{comparison.healthDelta}</td></tr>
                    <tr className="border-b border-line"><td className="px-3 py-2 font-semibold">Cycle time</td><td className="px-3 py-2">{comparison.durationA} min</td><td className="px-3 py-2">{comparison.durationB} min</td><td className="px-3 py-2">{comparison.durationB - comparison.durationA} min</td></tr>
                    <tr className="border-b border-line"><td className="px-3 py-2 font-semibold">Handoffs</td><td className="px-3 py-2">{comparison.handoffsA}</td><td className="px-3 py-2">{comparison.handoffsB}</td><td className="px-3 py-2">{comparison.handoffsB - comparison.handoffsA}</td></tr>
                    <tr className="border-b border-line"><td className="px-3 py-2 font-semibold">Errors / warnings</td><td className="px-3 py-2">{comparison.errorsA} / {comparison.warningsA}</td><td className="px-3 py-2">{comparison.errorsB} / {comparison.warningsB}</td><td className="px-3 py-2">—</td></tr>
                    <tr><td className="px-3 py-2 font-semibold">Steps</td><td className="px-3 py-2">{comparison.stepsA}</td><td className="px-3 py-2">{comparison.stepsB}</td><td className="px-3 py-2">{comparison.stepsB - comparison.stepsA}</td></tr>
                  </tbody>
                </table>
                <div className="border-t border-line px-3 py-2 text-xs leading-relaxed">
                  {comparison.onlyInA.length > 0 && <p>Only in {branchA.name}: {comparison.onlyInA.join(', ')}</p>}
                  {comparison.onlyInB.length > 0 && <p>Only in {branchB.name}: {comparison.onlyInB.join(', ')}</p>}
                  {comparison.movedSteps.length > 0 && <p>Moved steps: {comparison.movedSteps.join(', ')}</p>}
                  {comparison.onlyInA.length === 0 && comparison.onlyInB.length === 0 && comparison.movedSteps.length === 0 && <p>Same steps, same order — only timings or owners differ.</p>}
                </div>
              </div>
            )}
            {branchA && branchB && branchA.id === branchB.id && <p className="mt-2 text-xs text-ink-soft">Pick two different branches to compare.</p>}
          </div>
        )}
      </div>
    </div>
  )
}
