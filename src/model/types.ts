/**
 * Reflow portable process model.
 *
 * This is the single source of truth for a process map. The same JSON is:
 *  - rendered by the React canvas,
 *  - audited by src/audit/engine.ts,
 *  - exported for Claude / ChatGPT / Gemini (see src/ai/),
 *  - the shape an MCP server will read/write later.
 *
 * A process is an ordered list of steps. Order is meaning: dragging a step
 * to a new position changes the process, and the audit re-runs on the new
 * order. Keep the model dumb and explicit — no hidden state.
 */

export type StepType =
  | 'task'
  | 'approval'
  | 'decision'
  | 'payment'
  | 'communication'
  | 'automated'

export interface ProcessStep {
  /** Stable id, e.g. `step-1`. Preserved across reorders. */
  id: string
  /** Plain-language title, e.g. "Pay the client 100,000". The smart audit reads this. */
  title: string
  /** Person or team accountable. Empty string = unowned. */
  owner: string
  /** System that performs it, e.g. "Stripe", "Email", "Manual". */
  system: string
  type: StepType
  /** Duration in minutes. Used for bottleneck + cycle-time stats. */
  durationMinutes: number
  /** Named inputs this step needs, e.g. ["signed contract"]. */
  inputs: string[]
  /** Named outputs this step produces, e.g. ["payment receipt"]. */
  outputs: string[]
}

export interface Process {
  id: string
  name: string
  description: string
  steps: ProcessStep[]
}

export function totalDurationMinutes(process: Process): number {
  return process.steps.reduce((sum, s) => sum + s.durationMinutes, 0)
}

export function handoffCount(process: Process): number {
  let count = 0
  for (let i = 1; i < process.steps.length; i++) {
    const prev = process.steps[i - 1]
    const cur = process.steps[i]
    if (prev.owner && cur.owner && prev.owner !== cur.owner) count++
  }
  return count
}

export function newStep(order: number): ProcessStep {
  return {
    id: `step-${Date.now().toString(36)}-${order}`,
    title: 'New step',
    owner: '',
    system: 'Manual',
    type: 'task',
    durationMinutes: 30,
    inputs: [],
    outputs: [],
  }
}

export function stepFromLine(line: string, order: number): ProcessStep {
  return {
    id: `step-${Date.now().toString(36)}-${order}`,
    title: line.trim(),
    owner: '',
    system: 'Manual',
    type: 'task',
    durationMinutes: 30,
    inputs: [],
    outputs: [],
  }
}
