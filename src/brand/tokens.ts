/**
 * Reflow brand tokens — the single source of truth for look and feel.
 *
 * HYBRID (picked Dec 8, 2026): Direction D's logo + colours, Direction C's
 * vibe. "Control Room by night": a dark pro-tool console, one mint signal
 * colour, Swiss discipline — square corners, one type family used hard,
 * blunt copy, a strict grid. No gradients, no glassmorphism, no rounded
 * softness, no generic AI dark-mode clichés.
 *
 * C (The Control Room) contributed: black/white discipline, square
 * corners, Archivo at heavy weights, hierarchy from size + weight alone,
 * blunt voice ("Two faults. Fix them.").
 * D (The Night Console) contributed: the dark console base, the mint
 * signal colour, JetBrains Mono for data, and the "r_" terminal logo.
 *
 * Colours are duplicated in index.css (@theme) so Tailwind classes
 * (bg-paper, text-ink, bg-signal…) stay in sync with these values.
 * The class names are the v0.2 names, remapped to the hybrid values —
 * paper is now the dark console, ink is now the light text.
 */
export const BRAND = {
  console: '#0E1113', // D — page background, the dark console
  panel: '#1C2321', // D — cards / panels
  panelDeep: '#151A18', // D — canvas wells, deeper surface
  paper: '#0E1113', // console background (legacy token name, remapped)
  paperDeep: '#151A18', // deeper surface (legacy token name, remapped)
  card: '#1C2321', // step cards / panels (legacy token name, remapped)
  ink: '#E6EBE8', // D — primary text, light on console
  inkSoft: '#8FA39B', // secondary text, muted sage-grey
  line: '#2E3835', // hairlines, grid lines
  signal: '#3DDC97', // D — mint, the ONE accent: actions, the route, go
  signalDeep: '#1FA36B',
  gold: '#FFB454', // D — warning amber: approvals, warnings, faults
  pine: '#3DDC97', // healthy / go — mint, same as signal by design
  clay: '#FFB454',
  danger: '#FF5C57', // errors — hard red, not a second accent colour
} as const

export const TYPE_COLOURS: Record<string, string> = {
  task: BRAND.ink,
  approval: BRAND.gold,
  decision: BRAND.signal,
  payment: BRAND.gold,
  communication: '#8FA39B',
  automated: BRAND.signal,
} as const
