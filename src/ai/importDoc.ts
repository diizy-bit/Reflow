/**
 * Import a process from pasted SOP / doc text.
 *
 * Accepts numbered lists ("1. Do X"), bullets ("- Do X", "• Do X"),
 * "Step 1: Do X", or plain one-step-per-line text. Headings and blank
 * lines are skipped and reported. Owner, system, type and duration are
 * guessed from keywords where the text gives a clue and left blank /
 * default otherwise — a guess is labelled as a guess, never invented
 * as fact.
 */
import type { Process, ProcessStep, StepType } from '../model/types'

const OWNER_KEYWORDS: Record<string, string[]> = {
  Sales: ['sales'],
  // Finance Director first: "Finance Director" must win over "Finance".
  'Finance Director': ['finance director', 'cfo'],
  Finance: ['finance', 'accounts', 'billing'],
  Legal: ['legal', 'compliance'],
  Warehouse: ['warehouse', 'fulfilment', 'fulfillment'],
  Content: ['content', 'marketing'],
  Editor: ['editor', 'editorial'],
  Manager: ['manager', 'management'],
  Support: ['support', 'success', 'customer service'],
  Engineering: ['engineering', 'engineer', 'developer', 'dev team'],
  Consultant: ['consultant', 'consulting'],
  Client: ['client'],
}

const SYSTEM_KEYWORDS: Record<string, string[]> = {
  Stripe: ['stripe'],
  DocuSign: ['docusign'],
  Shopify: ['shopify'],
  Slack: ['slack'],
  Email: ['email', 'e-mail'],
  Phone: ['phone', 'call'],
  CMS: ['cms', 'wordpress'],
  Docs: ['docs', 'google doc'],
  Bank: ['bank', 'wire'],
  Courier: ['courier', 'ups', 'fedex', 'dhl'],
  GitHub: ['github'],
  Notion: ['notion'],
  Figma: ['figma'],
  Linear: ['linear'],
}

function guessOwner(text: string): string {
  const lower = text.toLowerCase()
  const byM = lower.match(/(?:owner|by|assigned to|responsible)\s*:\s*([a-z][a-z ]{1,30})/)
  if (byM) return byM[1].trim().replace(/\b\w/g, (c) => c.toUpperCase())
  const approver = lower.match(/([a-z]+) approves/)
  if (approver) return approver[1].replace(/\b\w/g, (c) => c.toUpperCase())
  for (const [owner, words] of Object.entries(OWNER_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return owner
  }
  return ''
}

function guessSystem(text: string): string {
  const lower = text.toLowerCase()
  for (const [system, words] of Object.entries(SYSTEM_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return system
  }
  return 'Manual'
}

function guessType(text: string): StepType {
  const lower = text.toLowerCase()
  if (/\bapprov|authoris|sign[\s-]?off\b/.test(lower)) return 'approval'
  if (/\b(pay|payment|refund|wire|payout|reimburse|charge|collect)\b/.test(lower)) return 'payment'
  if (/\bdecid|choose|select\b/.test(lower)) return 'decision'
  if (/\b(send|email|notify|call|message|share)\b/.test(lower)) return 'communication'
  if (/\b(auto|automatic|system)\b/.test(lower)) return 'automated'
  return 'task'
}

function guessDuration(text: string): number {
  const m = text.match(/(\d+)\s*(hours?|hrs?|h)\b/i)
  if (m) return Number(m[1]) * 60
  const min = text.match(/(\d+)\s*(minutes?|mins?|m)\b/i)
  if (min) return Number(min[1])
  return 30
}

function cleanLine(raw: string): string | null {
  let line = raw.trim()
  if (!line) return null
  // Skip headings: "Onboarding process:" or ALL-CAPS short lines.
  if (/^[A-Z][A-Za-z ]{2,60}:$/.test(line)) return null
  if (/^[A-Z][A-Z ]{3,40}$/.test(line) && line.split(' ').length <= 5) return null
  line = line
    .replace(/^(?:step\s*)?\d+[.)]\s*/i, '')
    .replace(/^[-•*–—]\s*/, '')
    .replace(/^(?:step\s*)?\d+\s*[:\-]\s*/i, '')
    .trim()
  return line || null
}

export interface ParsedDoc {
  steps: ProcessStep[]
  skipped: string[]
  guessedOwners: number
}

export function parseDoc(text: string): ParsedDoc {
  const lines = text.split('\n')
  const steps: ProcessStep[] = []
  const skipped: string[] = []
  let guessedOwners = 0
  lines.forEach((raw) => {
    const title = cleanLine(raw)
    if (!title) {
      if (raw.trim()) skipped.push(raw.trim())
      return
    }
    const owner = guessOwner(title)
    if (owner) guessedOwners++
    steps.push({
      id: `step-${Date.now().toString(36)}-${steps.length}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      owner,
      system: guessSystem(title),
      type: guessType(title),
      durationMinutes: guessDuration(title),
      inputs: [],
      outputs: [],
    })
  })
  // Chain inputs/outputs so the audit can see order: each step's output
  // is the next step's input. Reordering then flags input-before-producer.
  steps.forEach((step, i) => {
    const out = `${step.title} — done`
    step.outputs = [out]
    if (i + 1 < steps.length) steps[i + 1].inputs = [out]
  })
  return { steps, skipped, guessedOwners }
}

export function docToProcess(text: string, name = 'Imported process'): { process: Process; skipped: string[]; guessedOwners: number } {
  const { steps, skipped, guessedOwners } = parseDoc(text)
  return {
    process: { id: 'imported-process', name, description: 'Imported from pasted SOP text.', steps },
    skipped,
    guessedOwners,
  }
}
