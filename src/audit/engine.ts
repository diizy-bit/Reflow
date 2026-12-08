/**
 * Reflow audit engine — structural + content-aware (smart) checks.
 *
 * Scoring (documented, tested — do not change weights casually):
 *   start at 100, each error -18, each warning -7, info 0, floor 0.
 *
 * That gives the verified reference cases:
 *   "Pay the client 100,000" (owner Finance, no gate)
 *     = 2 errors (high-value money-out, money-out with no approval gate)
 *       + 1 warning (direction: paying a client) = 100 - 36 - 7 = 57
 *   Same step preceded by "Approve payment of $100,000" (different owner)
 *     = 0 errors + 2 warnings (direction, high-value verify) = 86
 *   "Collect payment" = money in, no findings = 100
 *
 * An owner is never a free pass: the audit reads what the step *means*,
 * not just whether a field is filled in.
 */
import type { Process, ProcessStep } from '../model/types'
import { formatAmount, largestAmount, parseAmounts } from './amounts'

export type Severity = 'error' | 'warning' | 'info'

export interface Finding {
  id: string
  stepId: string | null
  severity: Severity
  code: string
  message: string
}

export interface AuditResult {
  health: number
  findings: Finding[]
  errors: Finding[]
  warnings: Finding[]
  infos: Finding[]
  totalDurationMinutes: number
  handoffCount: number
  stepCount: number
}

export const HIGH_VALUE_THRESHOLD = 10_000
const ERROR_WEIGHT = 18
const WARNING_WEIGHT = 7

const MONEY_OUT_RE = /\b(pay|payout|refund|reimburse|wire|disburse|send money|transfer)\b/i
const MONEY_IN_RE = /\b(collect|receive|charge|invoice|bill|take payment)\b/i
const PAYMENT_CONTEXT_RE = /\b(pay|payment|refund|wire|payout|transfer|money|reimburse)\b/i
const APPROVAL_RE = /\b(approv|authori[sz]e|sign[\s-]?off)\b/i
const IRREVERSIBLE_RE = /\b(delete|terminate|revoke|wipe|destroy|close account|cancel account)\b/i
const SENSITIVE_RE = /\b(bank details|password|passport|ssn|social security|api key|secret|sort code|account number)\b/i
const SEND_SHARE_RE = /\b(send|share|email|message|post|publish|forward)\b/i
const CLIENT_RE = /\b(client|customer)\b/i

function isMoneyOut(step: ProcessStep): boolean {
  // An approval step approves a payment; it does not move money itself,
  // even when its title mentions the payment ("Approve payment of $100,000").
  if (step.type === 'approval') return false
  if (MONEY_IN_RE.test(step.title)) return false
  if (step.type === 'payment' && MONEY_OUT_RE.test(step.title)) return true
  return MONEY_OUT_RE.test(step.title)
}

function isMoneyIn(step: ProcessStep): boolean {
  return MONEY_IN_RE.test(step.title)
}

/**
 * A real payment gate: an earlier step that approves/authorises *this
 * payment* — it must mention payment context or the same amount, and be
 * owned by someone different. "Agreement signed" is not a gate: it
 * mentions no payment and no amount.
 */
export function findPaymentGate(process: Process, moneyIndex: number): ProcessStep | null {
  const moneyStep = process.steps[moneyIndex]
  const moneyAmount = largestAmount(moneyStep.title)
  for (let i = 0; i < moneyIndex; i++) {
    const s = process.steps[i]
    const isApproval = s.type === 'approval' || APPROVAL_RE.test(s.title)
    if (!isApproval) continue
    const mentionsPayment = PAYMENT_CONTEXT_RE.test(s.title)
    const amountMatches =
      moneyAmount !== null &&
      parseAmounts(s.title).some((a) => a.value === moneyAmount.value)
    if (!mentionsPayment && !amountMatches) continue
    if (s.owner && moneyStep.owner && s.owner !== moneyStep.owner) return s
    // Same owner approving their own payment is not a gate.
    if (s.owner && moneyStep.owner && s.owner === moneyStep.owner) continue
    if (!s.owner || !moneyStep.owner) continue
  }
  return null
}

function hasApprovalBefore(process: Process, index: number): boolean {
  for (let i = 0; i < index; i++) {
    const s = process.steps[i]
    if (s.type === 'approval' || APPROVAL_RE.test(s.title)) return true
  }
  return false
}

export function runAudit(process: Process): AuditResult {
  const findings: Finding[] = []
  const steps = process.steps
  const total = steps.reduce((sum, s) => sum + s.durationMinutes, 0)

  const push = (
    stepId: string | null,
    severity: Severity,
    code: string,
    message: string,
  ) => {
    findings.push({ id: `${code}-${stepId ?? 'process'}-${findings.length}`, stepId, severity, code, message })
  }

  // ---- Structural checks ----
  steps.forEach((step) => {
    if (!step.owner.trim()) {
      push(step.id, 'error', 'missing-owner', `"${step.title}" has no owner — nobody is accountable for it.`)
    }
  })

  // Input produced by a later step = runs before its input exists.
  steps.forEach((step, idx) => {
    step.inputs.forEach((input) => {
      const needle = input.trim().toLowerCase()
      if (!needle) return
      const producerIdx = steps.findIndex((s) =>
        s.outputs.some((o) => o.trim().toLowerCase() === needle),
      )
      if (producerIdx > idx) {
        push(
          step.id,
          'error',
          'input-before-producer',
          `"${step.title}" needs "${input}", but it is only produced by "${steps[producerIdx].title}" at step ${producerIdx + 1}.`,
        )
      }
    })
  })

  // Bottleneck: one step is >40% of the total and over 2 hours.
  steps.forEach((step) => {
    if (total > 0 && step.durationMinutes > 120 && step.durationMinutes / total > 0.4) {
      push(
        step.id,
        'warning',
        'bottleneck',
        `"${step.title}" takes ${step.durationMinutes} min — over 40% of the whole process.`,
      )
    }
  })

  // Unused outputs (not the final step, output never consumed later).
  steps.forEach((step, idx) => {
    step.outputs.forEach((output) => {
      const needle = output.trim().toLowerCase()
      if (!needle) return
      const usedLater = steps
        .slice(idx + 1)
        .some((s) => s.inputs.some((i) => i.trim().toLowerCase() === needle))
      if (!usedLater && idx < steps.length - 1) {
        push(step.id, 'warning', 'unused-output', `"${step.title}" produces "${output}" but nothing later uses it.`)
      }
    })
  })

  // Handoffs: many distinct owners = coordination cost (info only).
  const owners = [...new Set(steps.map((s) => s.owner).filter(Boolean))]
  if (owners.length >= 4) {
    push(null, 'info', 'many-handoffs', `${owners.length} different owners across this process — check handoffs are explicit.`)
  }

  // ---- Smart / content-aware checks ----
  steps.forEach((step, idx) => {
    const amount = largestAmount(step.title)
    const moneyOut = isMoneyOut(step)
    const moneyIn = isMoneyIn(step)

    if (moneyOut && !moneyIn) {
      const gate = findPaymentGate(process, idx)
      if (amount && amount.value >= HIGH_VALUE_THRESHOLD) {
        if (!gate) {
          push(step.id, 'error', 'high-value-money-out', `High-value money-out: ${formatAmount(amount.value)} in "${step.title}".`)
          push(step.id, 'error', 'money-out-no-approval', `"${step.title}" moves ${formatAmount(amount.value)} out with no approval gate before it.`)
        } else {
          push(step.id, 'warning', 'high-value-verify', `High-value payment ${formatAmount(amount.value)} — verify the amount and recipient before release, even with approval.`)
        }
      } else if (amount) {
        if (!gate) {
          push(step.id, 'warning', 'money-out-no-approval', `"${step.title}" moves ${formatAmount(amount.value)} out with no approval gate before it.`)
        }
      } else if (!gate) {
        push(step.id, 'warning', 'money-out-no-approval', `"${step.title}" moves money out with no approval gate before it.`)
      }
      if (CLIENT_RE.test(step.title)) {
        push(step.id, 'warning', 'money-out-direction', `"${step.title}" pays money out to a client — usually clients pay you. Check this isn't reversed.`)
      }
    }

    if (IRREVERSIBLE_RE.test(step.title) && !hasApprovalBefore(process, idx)) {
      push(step.id, 'error', 'irreversible-no-approval', `"${step.title}" is irreversible with no approval step before it.`)
    }

    if (SENSITIVE_RE.test(step.title) && SEND_SHARE_RE.test(step.title)) {
      push(step.id, 'error', 'sensitive-data-shared', `"${step.title}" sends/shares sensitive data — check this is encrypted and authorised.`)
    }
  })

  const errors = findings.filter((f) => f.severity === 'error')
  const warnings = findings.filter((f) => f.severity === 'warning')
  const infos = findings.filter((f) => f.severity === 'info')
  const health = Math.max(
    0,
    100 - errors.length * ERROR_WEIGHT - warnings.length * WARNING_WEIGHT,
  )

  let handoffs = 0
  for (let i = 1; i < steps.length; i++) {
    if (steps[i - 1].owner && steps[i].owner && steps[i - 1].owner !== steps[i].owner) handoffs++
  }

  return { health, findings, errors, warnings, infos, totalDurationMinutes: total, handoffCount: handoffs, stepCount: steps.length }
}
