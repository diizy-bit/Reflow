import type { ProcessStep, StepType } from '../model/types'
import { largestAmount } from '../audit/amounts'

const TYPES: StepType[] = ['task', 'approval', 'decision', 'payment', 'communication', 'automated']

interface Props {
  step: ProcessStep
  onChange: (step: ProcessStep) => void
}

export default function StepInspector({ step, onChange }: Props) {
  const amount = largestAmount(step.title)
  const set = <K extends keyof ProcessStep>(key: K, value: ProcessStep[K]) => onChange({ ...step, [key]: value })
  const listField = (key: 'inputs' | 'outputs', value: string) =>
    set(key, value.split(',').map((s) => s.trim()).filter(Boolean))

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold text-slate-900">Step inspector</h2>
      {amount && (
        <p className="mt-2 rounded bg-slate-100 p-2 text-xs text-slate-700">
          <strong>Smart check:</strong> detected {`$${amount.value.toLocaleString()}`} in this title.
          An owner does not clear a money check — a high-value money-out still needs an
          approval gate by a different owner before it.
        </p>
      )}
      <label className="mt-3 block text-xs font-medium text-slate-600">Title
        <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.title} onChange={(e) => set('title', e.target.value)} />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block text-xs font-medium text-slate-600">Owner
          <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.owner} onChange={(e) => set('owner', e.target.value)} placeholder="e.g. Finance" />
        </label>
        <label className="block text-xs font-medium text-slate-600">System
          <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.system} onChange={(e) => set('system', e.target.value)} />
        </label>
        <label className="block text-xs font-medium text-slate-600">Type
          <select className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.type} onChange={(e) => set('type', e.target.value as StepType)}>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-600">Duration (min)
          <input type="number" min={0} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value) || 0)} />
        </label>
      </div>
      <label className="mt-2 block text-xs font-medium text-slate-600">Inputs (comma-separated)
        <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.inputs.join(', ')} onChange={(e) => listField('inputs', e.target.value)} />
      </label>
      <label className="mt-2 block text-xs font-medium text-slate-600">Outputs (comma-separated)
        <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" value={step.outputs.join(', ')} onChange={(e) => listField('outputs', e.target.value)} />
      </label>
    </section>
  )
}
