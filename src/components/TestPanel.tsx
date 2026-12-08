import { useState } from 'react'
import type { Process } from '../model/types'
import { runAudit, type AuditResult } from '../audit/engine'
import { SAMPLE_PROCESSES } from '../data/samples'

interface TestDef {
  name: string
  blurb: string
  build: () => Process
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

const onboarding = () => clone(SAMPLE_PROCESSES[0])
const fulfillment = () => clone(SAMPLE_PROCESSES[1])
const approval = () => clone(SAMPLE_PROCESSES[2])

const TESTS: TestDef[] = [
  {
    name: '1 · Break order',
    blurb: 'Moves Provision before payment — audit should flag the input.',
    build: () => {
      const p = onboarding()
      const [provision] = p.steps.splice(4, 1)
      p.steps.splice(3, 0, provision)
      return p
    },
  },
  {
    name: '2 · Unowned step',
    blurb: 'Clears the owner on Review draft.',
    build: () => {
      const p = approval()
      p.steps[1].owner = ''
      return p
    },
  },
  {
    name: '3 · Bottleneck',
    blurb: 'Makes Pick items 8 hours.',
    build: () => {
      const p = fulfillment()
      p.steps[1].durationMinutes = 480
      return p
    },
  },
  {
    name: '4 · Handoffs',
    blurb: 'Gives every step a different owner.',
    build: () => {
      const p = onboarding()
      p.steps.forEach((s, i) => { s.owner = ['Sales', 'Finance', 'Ops', 'Legal', 'Support', 'Marketing', 'Success'][i] })
      return p
    },
  },
  {
    name: '5 · Pay the client $100,000',
    blurb: 'The case that caught the dumb audit — owner set, still must flag.',
    build: () => ({
      id: 'money-out-test',
      name: 'Money-out test',
      description: '',
      steps: [
        { id: 't-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 15, inputs: ['invoice'], outputs: ['payment sent'] },
      ],
    }),
  },
  {
    name: '6 · Same payment, with approval',
    blurb: 'Approve payment first, different owner — errors should clear.',
    build: () => ({
      id: 'money-out-gated',
      name: 'Money-out gated',
      description: '',
      steps: [
        { id: 't-1', title: 'Approve payment of $100,000', owner: 'Manager', system: 'Email', type: 'approval', durationMinutes: 15, inputs: ['invoice'], outputs: ['payment approved'] },
        { id: 't-2', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 15, inputs: ['payment approved'], outputs: ['payment sent'] },
      ],
    }),
  },
]

interface Props {
  onLoad: (process: Process) => void
}

export default function TestPanel({ onLoad }: Props) {
  const [result, setResult] = useState<{ name: string; audit: AuditResult; process: Process } | null>(null)

  return (
    <section className="rounded-none border-2 border-ink bg-card p-4 shadow-[2px_2px_0_#000000]">
      <h2 className="font-display text-base font-bold uppercase tracking-wide">Try these tests</h2>
      <p className="mt-1 text-xs text-ink-soft">One tap runs the audit on a built test case. Load it into the canvas to play with it.</p>
      <div className="mt-3 flex flex-col gap-2">
        {TESTS.map((t) => (
          <button
            key={t.name}
            type="button"
            className="rounded-none border border-line bg-paper px-3 py-2 text-left hover:border-ink"
            onClick={() => {
              const process = t.build()
              setResult({ name: t.name, audit: runAudit(process), process })
            }}
          >
            <span className="text-sm font-semibold">{t.name}</span>
            <span className="block text-xs text-ink-soft">{t.blurb}</span>
          </button>
        ))}
      </div>
      {result && (
        <div className="mt-3 rounded-none bg-ink p-3 text-xs text-paper">
          <p className="font-bold">{result.name} → health {result.audit.health}/100</p>
          <p className="mt-1">{result.audit.errors.length} errors · {result.audit.warnings.length} warnings · {result.audit.infos.length} info</p>
          <ul className="mt-2 flex flex-col gap-1">
            {result.audit.findings.map((f) => (
              <li key={f.id}>• [{f.severity}] {f.message}</li>
            ))}
          </ul>
          <button type="button" onClick={() => onLoad(result.process)} className="mt-3 rounded-none bg-paper px-3 py-1.5 text-xs font-bold text-ink">
            Load this into the canvas
          </button>
        </div>
      )}
    </section>
  )
}
