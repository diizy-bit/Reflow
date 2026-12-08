/**
 * Reflow local chat assistant — rule-based, no API key, works offline.
 *
 * This is MODE 1 of the AI chat panel (see ChatPanel): it parses plain-
 * English commands, applies them to the process with the same audit
 * engine the canvas uses, and reports what changed and what the new
 * audit says. It never pretends to be Claude or ChatGPT.
 *
 * For a real LLM, use MODE 2 (paste-in): export the map + prompt, paste
 * into the Claude / ChatGPT you already pay for, paste the reply back.
 * MODE 3 (Connected, via MCP / GPT Action) is documented, not faked.
 */
import type { Process, ProcessStep, StepType } from '../model/types'
import { newStep } from '../model/types'
import { runAudit, type AuditResult } from '../audit/engine'
import { formatAmount, largestAmount } from '../audit/amounts'

export type ChatKind =
  | 'move'
  | 'add'
  | 'delete'
  | 'rename'
  | 'assign'
  | 'ask-owner'
  | 'ask-what-breaks'
  | 'ask-audit'
  | 'ask-explain'
  | 'help'
  | 'unknown'

export interface ChatIntent {
  kind: ChatKind
  /** Resolved step id, when the command names a step. */
  targetId?: string
  targetTitle?: string
  /** Second step, for move-before/after and swap. */
  otherId?: string
  otherTitle?: string
  /** Position (0-based) for move-to-position. */
  position?: number
  direction?: -1 | 1
  /** For add: the new step to insert (title/type/owner filled in). */
  newStep?: ProcessStep
  /** For add: insert before/after this step, or at the end. */
  anchorId?: string
  anchorRelation?: 'before' | 'after'
  newTitle?: string
  newOwner?: string
}

export interface ChatOutcome {
  applied: boolean
  /** Process after the command (same object when nothing applied). */
  process: Process
  /** Short "what changed" line, e.g. "Moved 'Collect payment' before 'Provision account'." */
  summary: string
  /** Full reply to show in the chat. */
  reply: string
  audit: AuditResult
  /** Health before → after, when a change was applied or simulated. */
  healthBefore: number
  healthAfter: number
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[“”"']/g, '')
    .replace(/[^a-z0-9 $]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const ORDINALS: Record<string, number> = {
  first: 0,
  second: 1,
  third: 2,
  fourth: 3,
  fifth: 4,
  sixth: 5,
  seventh: 6,
  eighth: 7,
  ninth: 8,
  tenth: 9,
  last: -1,
}

/** Resolve a free-text step reference: number, ordinal, or title fragment. */
export function findStep(process: Process, ref: string): ProcessStep | null {
  const r = norm(ref)
  if (!r) return null
  const num = r.match(/(?:step\s*)?#?(\d+)/)
  if (num) {
    const n = Number(num[1])
    if (n >= 1 && n <= process.steps.length) return process.steps[n - 1]
  }
  if (r in ORDINALS) {
    const idx = ORDINALS[r] === -1 ? process.steps.length - 1 : ORDINALS[r]
    if (idx >= 0 && idx < process.steps.length) return process.steps[idx]
  }
  // Exact title, then starts-with, then includes. Prefer the longest match.
  const byTitle = process.steps.filter((s) => norm(s.title) === r)
  if (byTitle.length) return byTitle[0]
  const starts = process.steps.filter((s) => norm(s.title).startsWith(r))
  if (starts.length) return starts[0]
  const includes = process.steps.filter(
    (s) => norm(s.title).includes(r) || r.includes(norm(s.title)),
  )
  if (includes.length) {
    includes.sort((a, b) => norm(b.title).length - norm(a.title).length)
    return includes[0]
  }
  // Type shorthand: "the payment step", "the approval step".
  const typeWord = r.match(/\b(payment|approval|decision)\b/)
  if (typeWord) {
    const found = process.steps.find((s) => s.type === typeWord[1])
    if (found) return found
  }
  return null
}

function typeFromWords(text: string): StepType {
  const t = norm(text)
  if (/\bapprov/.test(t)) return 'approval'
  if (/\b(pay|payment|refund|wire|payout)\b/.test(t)) return 'payment'
  if (/\bdecid/.test(t)) return 'decision'
  if (/\b(send|email|notify|call|message)\b/.test(t)) return 'communication'
  if (/\b(auto|automatic)\b/.test(t)) return 'automated'
  return 'task'
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase())
}

export function parseChat(input: string, process: Process): ChatIntent {
  const raw = input.trim()
  const t = norm(raw)
  if (!t) return { kind: 'unknown' }

  if (/^(help|what can you do|how do i use this|commands)$/.test(t)) return { kind: 'help' }

  // "what breaks if I delete/move X?" — simulate, do not apply.
  let m = t.match(/what (?:breaks|happens) if (?:i|we)? ?(?:delete|remove) (.+)$/)
  if (m) {
    const target = findStep(process, m[1])
    return target
      ? { kind: 'ask-what-breaks', targetId: target.id, targetTitle: target.title, newTitle: 'delete' }
      : { kind: 'ask-what-breaks', targetTitle: m[1], newTitle: 'delete' }
  }
  m = t.match(/what (?:breaks|happens) if (?:i|we)? ?move (.+?) (before|after) (.+)$/)
  if (m) {
    const target = findStep(process, m[1])
    const other = findStep(process, m[3])
    return {
      kind: 'ask-what-breaks',
      targetId: target?.id,
      targetTitle: target?.title ?? m[1],
      otherId: other?.id,
      otherTitle: other?.title ?? m[3],
      anchorRelation: m[2] as 'before' | 'after',
      newTitle: 'move',
    }
  }

  // "who owns step 3?" / "who owns the payment?"
  m = t.match(/who owns (?:step )?(.+?)\??$/)
  if (m) {
    const target = findStep(process, m[1])
    return target
      ? { kind: 'ask-owner', targetId: target.id, targetTitle: target.title }
      : { kind: 'ask-owner', targetTitle: m[1] }
  }

  // "how healthy is this?" / "audit this" / "what's wrong?"
  if (/how healthy|audit|what'?s wrong|any (problems|issues|risks|flags)|check this/.test(t)) {
    return { kind: 'ask-audit' }
  }

  // "what is step 3?" / "explain the payment step"
  m = t.match(/(?:what is|explain|tell me about) (?:step )?(.+?)\??$/)
  if (m) {
    const target = findStep(process, m[1])
    return target
      ? { kind: 'ask-explain', targetId: target.id, targetTitle: target.title }
      : { kind: 'ask-explain', targetTitle: m[1] }
  }

  // "swap X and Y" / "swap X with Y"
  m = t.match(/swap (.+?) (?:and|with) (.+)$/)
  if (m) {
    const a = findStep(process, m[1])
    const b = findStep(process, m[2])
    if (a && b) return { kind: 'move', targetId: a.id, targetTitle: a.title, otherId: b.id, otherTitle: b.title, newTitle: 'swap' }
  }

  // "move X before/after Y"
  m = t.match(/(?:move|put|shift) (.+?) (before|after) (.+)$/)
  if (m) {
    const target = findStep(process, m[1])
    const other = findStep(process, m[3])
    if (target && other) {
      return { kind: 'move', targetId: target.id, targetTitle: target.title, otherId: other.id, otherTitle: other.title, anchorRelation: m[2] as 'before' | 'after' }
    }
    return { kind: 'move', targetTitle: m[1], otherTitle: m[3], anchorRelation: m[2] as 'before' | 'after' }
  }

  // "move X to position 2" / "move X to step 2"
  m = t.match(/(?:move|put) (.+?) to (?:position |step )?(\d+)$/)
  if (m) {
    const target = findStep(process, m[1])
    return { kind: 'move', targetId: target?.id, targetTitle: target?.title ?? m[1], position: Math.max(0, Number(m[2]) - 1) }
  }

  // "move X up/down"
  m = t.match(/(?:move|shift) (.+?) (up|down)$/)
  if (m) {
    const target = findStep(process, m[1])
    return { kind: 'move', targetId: target?.id, targetTitle: target?.title ?? m[1], direction: m[2] === 'up' ? -1 : 1 }
  }

  // "add an approval step before paying the client" / "add step '...' after X"
  m = t.match(/add (?:an? )?(.+)$/)
  if (m) {
    const rest = m[1]
    const ownerM = rest.match(/(?:owner|owned by|assign(?:ed)? to) ([a-z][a-z ]+?)(?: before| after| at the end| to the end|$)/)
    const owner = ownerM ? titleCase(ownerM[1].trim()) : ''
    const clean = rest.replace(/(?:owner|owned by|assign(?:ed)? to) [a-z][a-z ]+?(?= before| after| at the end| to the end|$)/, '').trim()
    const anchorM = clean.match(/(.+?) (before|after) (.+)$/)
    const atEnd = /\b(?:at the end|to the end|at end)$/.test(clean)
    const titlePart = anchorM ? anchorM[1] : clean.replace(/\b(?:at the end|to the end|at end)$/, '').trim()
    const anchor = anchorM ? findStep(process, anchorM[3]) : null
    const type = typeFromWords(titlePart)
    // "approval step" with no real title → name it after what it guards.
    let title = titlePart
      .replace(/^(approval|payment|task|decision|communication|automated) step( called)? ?/, '')
      .replace(/^step( called)? ?/, '')
      .trim()
    if (!title || /^(approval|payment|task|decision)$/.test(title)) {
      title = type === 'approval' ? 'Approve this step' : `New ${type} step`
      if (anchor && type === 'approval') {
        const amount = largestAmount(anchor.title)
        title = amount ? `Approve payment of ${formatAmount(amount.value)}` : `Approve ${anchor.title.toLowerCase()}`
      }
    }
    const step: ProcessStep = {
      ...newStep(process.steps.length),
      title: titleCase(title),
      type,
      // An approval step with no named approver defaults to Manager —
      // an approval only counts as a gate when it is owned by someone
      // different from the person doing the work, so an unowned approval
      // would never clear a money-out flag. The owner is editable in
      // the inspector, and the reply says what was assumed.
      owner: owner || (type === 'approval' ? 'Manager' : ''),
    }
    return {
      kind: 'add',
      newStep: step,
      newTitle: step.title,
      newOwner: owner,
      anchorId: anchor?.id,
      anchorRelation: anchorM ? (anchorM[2] as 'before' | 'after') : atEnd ? undefined : undefined,
    }
  }

  // "delete/remove X"
  m = t.match(/(?:delete|remove) (?:step )?(.+)$/)
  if (m && !/what breaks/.test(t)) {
    const target = findStep(process, m[1])
    return { kind: 'delete', targetId: target?.id, targetTitle: target?.title ?? m[1] }
  }

  // "rename X to Y"
  m = t.match(/rename (?:step )?(.+?) to (.+)$/)
  if (m) {
    const target = findStep(process, m[1])
    return { kind: 'rename', targetId: target?.id, targetTitle: target?.title ?? m[1], newTitle: titleCase(m[2].trim()) }
  }

  // "assign X to Y" / "set owner of X to Y" / "give X to Y"
  m = t.match(/(?:assign|give) (?:step )?(.+?) to ([a-z][a-z ]+)$/)
  if (m) {
    const target = findStep(process, m[1])
    return { kind: 'assign', targetId: target?.id, targetTitle: target?.title ?? m[1], newOwner: titleCase(m[2].trim()) }
  }
  m = t.match(/set (?:the )?owner of (?:step )?(.+?) to ([a-z][a-z ]+)$/)
  if (m) {
    const target = findStep(process, m[1])
    return { kind: 'assign', targetId: target?.id, targetTitle: target?.title ?? m[1], newOwner: titleCase(m[2].trim()) }
  }

  return { kind: 'unknown' }
}

function auditLine(audit: AuditResult): string {
  if (audit.findings.length === 0) return `Health ${audit.health}/100 — clean, no flags.`
  const top = audit.findings.slice(0, 3).map((f) => f.message)
  return `Health ${audit.health}/100 — ${audit.errors.length} errors, ${audit.warnings.length} warnings. ${top.join(' ')}`
}

export function applyChat(process: Process, input: string): ChatOutcome {
  const before = runAudit(process)
  const intent = parseChat(input, process)
  const noChange = (reply: string): ChatOutcome => ({
    applied: false,
    process,
    summary: '',
    reply,
    audit: before,
    healthBefore: before.health,
    healthAfter: before.health,
  })

  switch (intent.kind) {
    case 'help':
      return noChange(
        'I can: move a step ("move payment before contract", "move step 3 up"), add a step ("add an approval step before paying the client"), delete or rename a step, assign an owner ("assign step 2 to Finance"), ask who owns a step, or ask "what breaks if I delete QA?" — I simulate it first. For a real LLM read, use the Paste-in tab: export the map, paste it into Claude or ChatGPT, paste the reply back here.',
      )
    case 'unknown':
      return noChange(
        `I didn't catch that one — I'm the local assistant, so I only understand process commands. Try "move Collect payment before Provision account", "add an approval step before Pay the client 100,000", or "what breaks if I delete step 3?"`,
      )
    case 'ask-audit': {
      const lines = before.findings.map((f) => `• [${f.severity}] ${f.message}`)
      return noChange(
        before.findings.length === 0
          ? `Health ${before.health}/100 — clean. No errors, no warnings.`
          : `Health ${before.health}/100 — ${before.errors.length} errors, ${before.warnings.length} warnings:\n${lines.join('\n')}`,
      )
    }
    case 'ask-owner': {
      const step = process.steps.find((s) => s.id === intent.targetId)
      if (!step) return noChange(`I can't find a step called "${intent.targetTitle}". Steps are: ${process.steps.map((s, i) => `${i + 1}. ${s.title}`).join('; ')}.`)
      return noChange(step.owner ? `"${step.title}" is owned by ${step.owner}.` : `"${step.title}" has no owner — nobody is accountable for it. That's an audit error.`)
    }
    case 'ask-explain': {
      const step = process.steps.find((s) => s.id === intent.targetId)
      if (!step) return noChange(`I can't find a step called "${intent.targetTitle}".`)
      const idx = process.steps.indexOf(step)
      const flags = before.findings.filter((f) => f.stepId === step.id)
      return noChange(
        `Step ${idx + 1}: "${step.title}" — owner ${step.owner || 'none'}, ${step.system}, ${step.durationMinutes} min, ${step.type}.` +
          (flags.length ? ` Flags: ${flags.map((f) => f.message).join(' ')}` : ' No audit flags on this step.'),
      )
    }
    case 'ask-what-breaks': {
      if (!intent.targetId) return noChange(`I can't find a step called "${intent.targetTitle}".`)
      let simulated: Process
      let what: string
      if (intent.newTitle === 'delete') {
        simulated = { ...process, steps: process.steps.filter((s) => s.id !== intent.targetId) }
        what = `Deleting "${intent.targetTitle}"`
      } else if (intent.otherId) {
        const steps = [...process.steps]
        const from = steps.findIndex((s) => s.id === intent.targetId)
        const [moved] = steps.splice(from, 1)
        let to = steps.findIndex((s) => s.id === intent.otherId)
        if (intent.anchorRelation === 'after') to += 1
        steps.splice(to, 0, moved)
        simulated = { ...process, steps }
        what = `Moving "${intent.targetTitle}" ${intent.anchorRelation} "${intent.otherTitle}"`
      } else {
        return noChange('Tell me what to simulate — e.g. "what breaks if I delete QA?"')
      }
      const after = runAudit(simulated)
      const delta = after.health - before.health
      const reply =
        `${what} (simulated, nothing changed): health ${before.health} → ${after.health} (${delta >= 0 ? '+' : ''}${delta}). ` +
        (after.findings.length === 0
          ? 'No new flags — it looks safe on the audit.'
          : `Flags after the change:\n${after.findings.map((f) => `• [${f.severity}] ${f.message}`).join('\n')}`)
      return { applied: false, process, summary: '', reply, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
    case 'move': {
      if (!intent.targetId) return noChange(`I can't find a step called "${intent.targetTitle}".`)
      const steps = [...process.steps]
      const from = steps.findIndex((s) => s.id === intent.targetId)
      const [moved] = steps.splice(from, 1)
      let to = from
      if (intent.newTitle === 'swap' && intent.otherId) {
        // Rebuild by swapping positions in the original array.
        const orig = [...process.steps]
        const a = orig.findIndex((s) => s.id === intent.targetId)
        const b = orig.findIndex((s) => s.id === intent.otherId)
        ;[orig[a], orig[b]] = [orig[b], orig[a]]
        const next = { ...process, steps: orig }
        const after = runAudit(next)
        const summary = `Swapped "${intent.targetTitle}" and "${intent.otherTitle}".`
        return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
      }
      if (intent.position !== undefined) to = Math.min(Math.max(0, intent.position), steps.length)
      else if (intent.direction !== undefined) to = Math.min(Math.max(0, from + intent.direction), steps.length)
      else if (intent.otherId) {
        to = steps.findIndex((s) => s.id === intent.otherId)
        if (intent.anchorRelation === 'after') to += 1
      }
      steps.splice(to, 0, moved)
      const next = { ...process, steps }
      const after = runAudit(next)
      const summary = `Moved "${moved.title}" to position ${to + 1} of ${steps.length}.`
      return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
    case 'add': {
      if (!intent.newStep) return noChange('I need a step to add — e.g. "add an approval step before Pay the client 100,000".')
      const steps = [...process.steps]
      let at = steps.length
      if (intent.anchorId) {
        const anchorIdx = steps.findIndex((s) => s.id === intent.anchorId)
        at = intent.anchorRelation === 'before' ? anchorIdx : anchorIdx + 1
      }
      steps.splice(at, 0, intent.newStep)
      const next = { ...process, steps }
      const after = runAudit(next)
      const summary = `Added "${intent.newStep.title}" at position ${at + 1}${intent.newStep.owner ? `, owner ${intent.newStep.owner}` : ' (no owner yet)'}.`
      return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
    case 'delete': {
      if (!intent.targetId) return noChange(`I can't find a step called "${intent.targetTitle}".`)
      const next = { ...process, steps: process.steps.filter((s) => s.id !== intent.targetId) }
      const after = runAudit(next)
      const summary = `Deleted "${intent.targetTitle}".`
      return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
    case 'rename': {
      if (!intent.targetId || !intent.newTitle) return noChange('Rename needs a step and a new name — e.g. "rename step 2 to Send the proposal".')
      const next = { ...process, steps: process.steps.map((s) => (s.id === intent.targetId ? { ...s, title: intent.newTitle! } : s)) }
      const after = runAudit(next)
      const summary = `Renamed "${intent.targetTitle}" to "${intent.newTitle}".`
      return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
    case 'assign': {
      if (!intent.targetId || !intent.newOwner) return noChange('Assign needs a step and a person — e.g. "assign step 2 to Finance".')
      const next = { ...process, steps: process.steps.map((s) => (s.id === intent.targetId ? { ...s, owner: intent.newOwner! } : s)) }
      const after = runAudit(next)
      const summary = `Assigned "${intent.targetTitle}" to ${intent.newOwner}.`
      return { applied: true, process: next, summary, reply: `${summary} ${auditLine(after)}`, audit: after, healthBefore: before.health, healthAfter: after.health }
    }
  }
}
