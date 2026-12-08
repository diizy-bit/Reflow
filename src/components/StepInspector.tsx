import type { ProcessStep, StepType } from '../model/types'
import { largestAmount } from '../audit/amounts'

const TYPES: StepType[] = ['task', 'approval', 'decision', 'payment', 'communication', 'automated']

interface Props {
  step: ProcessStep
  onChange: (step: ProcessStep) => void
}

const inputCls = 'mt-1 w-full rounded-none border-2 border-ink bg-paper px-2 py-1.5 text-sm'

export default function StepInspector({ step, onChange }: Props) {
  const amount = largestAmount(step.title)
  const set = <K extends keyof ProcessStep>(key: K, value: ProcessStep[K]) => onChange({ ...step, [key]: value })
  const listField = (key: 'inputs' | 'outputs', value: string) =>
    set(key, value.split(',').map((s) => s.trim()).filter(Boolean))

  return (
    <section className="rounded-none border-2 border-ink bg-card p-4 shadow-[2px_2px_0_#000000]">
      <h2 className="font-display text-base font-bold uppercase tracking-wide">Step inspector</h2>
      {amount && (
        <p className="mt-2 rounded-none border border-line bg-paper p-2 text-xs leading-relaxed text-ink-soft">
          <strong className="text-ink">Smart check:</strong> detected {`$${amount.value.toLocaleString()}`} in this title.
          An owner does not clear a money check — a high-value money-out still needs an
          approval gate by a different owner before it.
        </p>
      )}
      <label className="mt-3 block text-xs font-semibold text-ink-soft">Title
        <input className={inputCls} value={step.title} onChange={(e) => set('title', e.target.value)} />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block text-xs font-semibold text-ink-soft">Owner
          <input className={inputCls} value={step.owner} onChange={(e) => set('owner', e.target.value)} placeholder="e.g. Finance" />
        </label>
        <label className="block text-xs font-semibold text-ink-soft">System
          <input className={inputCls} value={step.system} onChange={(e) => set('system', e.target.value)} />
        </label>
        <label className="block text-xs font-semibold text-ink-soft">Type
          <select className={inputCls} value={step.type} onChange={(e) => set('type', e.target.value as StepType)}>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-ink-soft">Duration (min)
          <input type="number" min={0} className={inputCls} value={step.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value) || 0)} />
        </label>
      </div>
      <label className="mt-2 block text-xs font-semibold text-ink-soft">Inputs (comma-separated)
        <input className={inputCls} value={step.inputs.join(', ')} onChange={(e) => listField('inputs', e.target.value)} />
      </label>
      <label className="mt-2 block text-xs font-semibold text-ink-soft">Outputs (comma-separated)
        <input className={inputCls} value={step.outputs.join(', ')} onChange={(e) => listField('outputs', e.target.value)} />
      </label>
    </section>
  )
}
