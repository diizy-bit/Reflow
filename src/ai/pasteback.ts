/**
 * Paste-back: take a Claude / ChatGPT reply and turn it back into a map.
 *
 * MODE 2 of the AI chat panel. The user exports the map + prompt, pastes
 * it into the Claude or ChatGPT they already pay for, and pastes the
 * reply back here. This extracts the JSON (from a ```json code block or
 * raw JSON) and validates it against the Reflow schema. No API key, no
 * Reflow AI subscription — the user's own chat does the thinking.
 */
import type { Process } from '../model/types'
import { processFromJson } from '../model/schema'

export function extractProcessFromReply(text: string): Process {
  // Prefer a fenced json block.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const candidate = fenced ? fenced[1].trim() : text.trim()
  // If there's no fence, take the outermost { ... } span.
  if (!fenced) {
    const start = candidate.indexOf('{')
    const end = candidate.lastIndexOf('}')
    if (start === -1 || end <= start) throw new Error('No JSON found in that reply — ask Claude/ChatGPT to return the full updated process JSON.')
    return processFromJson(candidate.slice(start, end + 1))
  }
  return processFromJson(candidate)
}

export interface MapDiff {
  added: string[]
  removed: string[]
  moved: string[]
  unchangedOrder: boolean
}

/** What changed between two versions of the same map, by step title. */
export function diffProcesses(before: Process, after: Process): MapDiff {
  const beforeTitles = before.steps.map((s) => s.title)
  const afterTitles = after.steps.map((s) => s.title)
  const beforeSet = new Set(beforeTitles)
  const afterSet = new Set(afterTitles)
  return {
    added: afterTitles.filter((t) => !beforeSet.has(t)),
    removed: beforeTitles.filter((t) => !afterSet.has(t)),
    moved: afterTitles.filter(
      (t) => beforeSet.has(t) && beforeTitles.indexOf(t) !== afterTitles.indexOf(t),
    ),
    unchangedOrder: beforeTitles.join('|') === afterTitles.join('|'),
  }
}
