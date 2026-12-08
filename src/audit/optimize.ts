/**
 * Reflow optimizer — "Optimize flow".
 *
 * Finds the highest-health ordering of the current steps by searching
 * single-step moves with the real audit engine as the score function.
 * It never invents, deletes or renames a step; it only reorders.
 *
 * Hard constraints — a candidate ordering is only considered valid if:
 *   - no step runs before the step that produces one of its inputs,
 *   - no money-out step runs before its payment gate (an earlier
 *     approval step mentioning the payment / same amount, owned by
 *     someone different),
 *   - no irreversible step runs before an approval step.
 * If no valid ordering exists at all (e.g. there is no approval step
 * in the map to gate a payment), the optimizer falls back to the
 * best-health ordering overall, so it still improves what it can.
 *
 * Search: greedy hill-climbing over single-step moves. Each round tries
 * moving every step to every other position, keeps the best valid
 * candidate that strictly improves the score, and repeats until no
 * move improves it. Score is (health desc, handoffs asc, errors asc).
 * Step counts in real maps are small, so this is cheap and exact
 * enough in practice — and every candidate is scored by runAudit,
 * the same engine the page shows.
 */
import type { Process, ProcessStep } from '../model/types'
import { findPaymentGate, runAudit, type AuditResult } from './engine'
import { largestAmount, parseAmounts } from './amounts'

export interface StepMove {
  stepId: string
  title: string
  from: number
  to: number
}

export interface OptimizeResult {
  /** The steps in the best ordering found (same steps, new order). */
  steps: ProcessStep[]
  beforeHealth: number
  afterHealth: number
  beforeAudit: AuditResult
  afterAudit: AuditResult
  /** True when the current order was already the best found. */
  alreadyOptimal: boolean
  /** What moved, 1-based positions, in the final ordering vs the start. */
  moves: StepMove[]
}

const APPROVAL_RE = /\b(approv|authori[sz]e|sign[\s-]?off)\b/i
const IRREVERSIBLE_RE = /\b(delete|terminate|revoke|wipe|destroy|close account|cancel account)\b/i
const MONEY_OUT_RE = /\b(pay|payout|refund|reimburse|wire|disburse|send money|transfer)\b/i
const MONEY_IN_RE = /\b(collect|receive|charge|invoice|bill|take payment)\b/i

function isMoneyOut(step: ProcessStep): boolean {
  if (step.type === 'approval') return false
  if (MONEY_IN_RE.test(step.title)) return false
  return MONEY_OUT_RE.test(step.title)
}

/** True when this ordering respects the hard constraints above. */
export function isValidOrder(process: Process): boolean {
  const steps = process.steps
  for (let idx = 0; idx < steps.length; idx++) {
    const step = steps[idx]
    // Inputs must be produced by an earlier step (if a producer exists at all).
    for (const input of step.inputs) {
      const needle = input.trim().toLowerCase()
      if (!needle) continue
      const producerIdx = steps.findIndex((s) =>
        s.outputs.some((o) => o.trim().toLowerCase() === needle),
      )
      if (producerIdx !== -1 && producerIdx > idx) return false
    }
    // Money-out must not run before its payment gate (if a gate exists).
    if (isMoneyOut(step)) {
      const gate = findPaymentGate(process, idx)
      if (!gate) {
        // No gate before this step — is there a real gate anywhere later?
        // A real gate is an approval mentioning the payment (or the same
        // amount), owned by someone different. A later non-payment
        // approval ("Approve design") is not a gate and does not block.
        const moneyAmount = largestAmount(step.title)
        const laterGate = steps.some((s, i) => {
          if (i <= idx) return false
          if (!(s.type === 'approval' || APPROVAL_RE.test(s.title))) return false
          if (s.owner && step.owner && s.owner === step.owner) return false
          const mentionsPayment = /\b(pay|payment|refund|wire|payout|transfer|money|reimburse)\b/i.test(s.title)
          const amountMatches =
            moneyAmount !== null &&
            parseAmounts(s.title).some((a) => a.value === moneyAmount.value)
          return mentionsPayment || amountMatches
        })
        if (laterGate) return false
      }
    }
    // Irreversible must not run before an approval step.
    if (IRREVERSIBLE_RE.test(step.title)) {
      const approvalBefore = steps
        .slice(0, idx)
        .some((s) => s.type === 'approval' || APPROVAL_RE.test(s.title))
      if (!approvalBefore) {
        const approvalLater = steps
          .slice(idx + 1)
          .some((s) => s.type === 'approval' || APPROVAL_RE.test(s.title))
        if (approvalLater) return false
      }
    }
  }
  return true
}

type Score = [health: number, handoffsNeg: number, errorsNeg: number]

function score(audit: AuditResult): Score {
  return [audit.health, -audit.handoffCount, -audit.errors.length]
}

function better(a: Score, b: Score): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

export function optimizeFlow(process: Process): OptimizeResult {
  const beforeAudit = runAudit(process)
  const beforeHealth = beforeAudit.health
  let current = [...process.steps]
  let currentAudit = beforeAudit
  let currentScore = score(currentAudit)

  // Greedy hill-climbing: keep taking the single best improving move.
  for (let round = 0; round < 30; round++) {
    let bestSteps: ProcessStep[] | null = null
    let bestAudit: AuditResult | null = null
    let bestScore: Score | null = null
    let bestValid: ProcessStep[] | null = null
    let bestValidAudit: AuditResult | null = null
    let bestValidScore: Score | null = null

    for (let from = 0; from < current.length; from++) {
      for (let to = 0; to < current.length; to++) {
        if (from === to) continue
        const candidate = [...current]
        const [moved] = candidate.splice(from, 1)
        candidate.splice(to, 0, moved)
        const candidateProcess = { ...process, steps: candidate }
        const audit = runAudit(candidateProcess)
        const s = score(audit)
        if (!bestScore || better(s, bestScore)) {
          bestSteps = candidate
          bestAudit = audit
          bestScore = s
        }
        if (isValidOrder(candidateProcess) && (!bestValidScore || better(s, bestValidScore))) {
          bestValid = candidate
          bestValidAudit = audit
          bestValidScore = s
        }
      }
    }

    // Prefer a valid ordering; fall back to the best overall if none is valid.
    const pick = bestValid ?? bestSteps
    const pickAudit = bestValidAudit ?? bestAudit
    const pickScore = bestValidScore ?? bestScore
    if (!pick || !pickAudit || !pickScore || !better(pickScore, currentScore)) break
    current = pick
    currentAudit = pickAudit
    currentScore = pickScore
  }

  const afterAudit = runAudit({ ...process, steps: current })
  const moves: StepMove[] = []
  current.forEach((step, to) => {
    const from = process.steps.findIndex((s) => s.id === step.id)
    if (from !== -1 && from !== to) {
      moves.push({ stepId: step.id, title: step.title, from: from + 1, to: to + 1 })
    }
  })

  return {
    steps: current,
    beforeHealth,
    afterHealth: afterAudit.health,
    beforeAudit,
    afterAudit,
    alreadyOptimal: moves.length === 0,
    moves,
  }
}
