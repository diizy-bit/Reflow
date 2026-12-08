import type { AuditResult } from '../audit/engine'

export default function AuditPanel({ audit }: { audit: AuditResult }) {
  const colour = audit.health >= 90 ? 'bg-emerald-600' : audit.health >= 70 ? 'bg-amber-500' : 'bg-red-600'
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-900">Live audit</h2>
        <span className={`rounded-full px-3 py-1 text-sm font-bold text-white ${colour}`}>{audit.health}/100</span>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {audit.stepCount} steps · {audit.totalDurationMinutes} min total · {audit.handoffCount} handoffs ·{' '}
        {audit.errors.length} errors · {audit.warnings.length} warnings
      </p>
      {audit.findings.length === 0 ? (
        <p className="mt-3 rounded bg-emerald-50 p-3 text-sm text-emerald-800">Clean — no audit flags on the current order.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {audit.findings.map((f) => (
            <li key={f.id} className={`rounded p-2 text-sm ${f.severity === 'error' ? 'bg-red-50 text-red-900' : f.severity === 'warning' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700'}`}>
              <span className="font-semibold">{f.severity === 'error' ? '✕ ' : f.severity === 'warning' ? '⚠ ' : 'ℹ '}</span>
              {f.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
