/**
 * Reflow brand tokens — the single source of truth for look and feel.
 *
 * DIRECTION C — THE CONTROL ROOM (picked Dec 8, 2026, after the dark
 * C+D hybrid failed in full). Trey: the full dark D skin was "too
 * flashbang" — the dark on the light is bad. D was good on a sheet,
 * but seeing it in full doesn't work. So C is now the whole brand:
 * white background, black text/structure, acid yellow as the ONE
 * signal accent, used sparingly — a highlight, never a whole block.
 *
 * C contributed: white/black discipline, square corners, Archivo at
 * heavy weights, hierarchy from size + weight alone, blunt voice
 * ("Two faults. Fix them."), JetBrains Mono for data.
 * D contributed only the logo *concept*: the "r_" terminal prompt
 * mark Trey liked best — here remade in C colours (yellow r_ on a
 * black square tile) so it reads on white.
 *
 * Colours are duplicated in index.css (@theme) so Tailwind classes
 * (bg-paper, text-ink, bg-signal...) stay in sync with these values.
 * * The old mint accent and dark console palette are gone entirely.
 */
export const BRAND = {
  console: '#FFFFFF', // legacy token name, remapped to C white
  panel: '#FFFFFF', // legacy token name, remapped to C white
  panelDeep: '#F2F2EF', // deeper surface: light warm grey well
  paper: '#FFFFFF', // page background — white
  paperDeep: '#F2F2EF', // canvas wells, deeper surface
  card: '#FFFFFF', // step cards / panels
  ink: '#111111', // primary text / structure — black
  inkSoft: '#5A5A55', // secondary text, warm grey (readable on white)
  line: '#D8D8D0', // hairlines, grid lines — light grey
  signal: '#FFE600', // C — acid yellow, the ONE accent: actions, go, highlight
  signalDeep: '#D9B800', // deeper yellow for hover/pressed
  gold: '#FFB454', // warning amber: approvals, warnings, faults
  pine: '#FFE600', // healthy / go — acid yellow, same as signal by design (black text on it)
  clay: '#FFB454',
  danger: '#D92D20', // errors — hard red, readable on white (was #FF5C57)
} as const

export const TYPE_COLOURS: Record<string, string> = {
  task: BRAND.ink,
  approval: BRAND.gold,
  decision: BRAND.signal,
  payment: BRAND.gold,
  communication: '#5A5A55',
  automated: BRAND.signal,
} as const
