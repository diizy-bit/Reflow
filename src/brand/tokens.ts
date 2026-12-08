/**
 * Reflow brand tokens — the single source of truth for look and feel.
 *
 * Character: warm paper, deep ink, one strong signal colour. A process map
 * is a working document, so Reflow looks like a well-made paper tool, not
 * a SaaS dashboard. Deliberately NOT the AI-coded clichés: no purple/blue
 * gradients, no glassmorphism, no Inter-on-white with rounded-everything.
 *
 * Colours are duplicated in index.css (@theme) so Tailwind classes
 * (bg-paper, text-ink, bg-signal…) stay in sync with these values.
 */
export const BRAND = {
  paper: '#F6F1E7', // warm paper — page background
  paperDeep: '#EDE3CE', // deeper paper — canvas / wells
  card: '#FFFDF6', // step cards — near-white, warm
  ink: '#221A12', // deep warm ink — headings, lines
  inkSoft: '#6B5C49', // secondary text
  line: '#D8CCB4', // hairlines, connectors
  signal: '#D14D1F', // vermilion — the one accent: actions, alerts, the route
  signalDeep: '#9E3410',
  gold: '#E3A008', // approvals
  pine: '#2E5A4C', // healthy / go
  clay: '#C96F4A',
  danger: '#B3261E',
} as const

export const TYPE_COLOURS: Record<string, string> = {
  task: BRAND.ink,
  approval: BRAND.gold,
  decision: BRAND.pine,
  payment: BRAND.signal,
  communication: '#7A5C2E',
  automated: '#5B6B5A',
} as const
