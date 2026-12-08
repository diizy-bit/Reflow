import type { AuditResult } from '../audit/engine'

export default function AuditPanel({ audit }: { audit: AuditResult }) {
  const colour = audit.health >= 90 ? 'bg-signal text-ink' : audit.health >= 70 ? 'bg-gold text-ink' : 'bg-danger text-white'
  return (
    <section id="tour-audit-panel" className="rounded-none border-2 border-ink bg-card p-4 shadow-[2px_2px_0_#000000]">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-bold uppercase tracking-wide">Live audit</h2>
        <span className={`rounded-none px-3 py-1 font-mono text-sm font-bold ${colour}`}>{audit.health}/100</span>
      </div>
      <p className="mt-2 font-mono text-[11px] leading-relaxed text-ink-soft">
        {audit.stepCount} steps · {audit.totalDurationMinutes} min total · {audit.handoffCount} handoffs ·{' '}
        {audit.errors.length} errors · {audit.warnings.length} warnings
      </p>
      {audit.findings.length === 0 ? (
        <p className="mt-3 rounded-none border-2 border-ink bg-signal p-3 text-sm font-semibold text-ink">Clean — no audit flags on the current order.</p>
      ) : (
        <ul className="mt-3 flex max-h-80 flex-col gap-2 overflow-y-auto">
          {audit.findings.map((f) => (
            <li key={f.id} className={`rounded-none border p-2 text-sm leading-relaxed ${f.severity === 'error' ? 'border-danger/40 bg-danger/10 text-danger' : f.severity === 'warning' ? 'border-gold/50 bg-gold/10 text-ink' : 'border-line bg-paper text-ink-soft'}`}>
              <span className="font-bold">{f.severity === 'error' ? '✕ ' : f.severity === 'warning' ? '⚠ ' : 'ℹ '}</span>
              {f.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
