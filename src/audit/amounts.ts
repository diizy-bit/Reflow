/**
 * Money-amount parsing for the smart audit.
 *
 * Understands: "$100,000", "100,000", "$50k", "50k", "100000 dollars",
 * "$25,000 refund". Amounts are the trigger for high-value checks — the
 * audit must notice money even when the step has an owner.
 */

export interface ParsedAmount {
  value: number
  raw: string
}

const AMOUNT_RE =
  /\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|K|m|M)?\s*(?:dollars|usd|gbp|eur)?/g

export function parseAmounts(text: string): ParsedAmount[] {
  const out: ParsedAmount[] = []
  // Only treat a bare number as money when it carries a marker ($, k/m,
  // "dollars", or a thousands comma) — otherwise "step 2" would be $2.
  const moneyRe =
    /(?:\$\s*(\d[\d,]*)(?:\.(\d{1,2}))?\s*(k|K|m|M)?)|(?:(\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?\s*(k|K|m|M)?\s*(?:dollars|usd)?)|(?:(\d[\d,]*)(?:\.(\d{1,2}))?\s*(k|K)\b)|(?:(\d[\d,]*)(?:\.(\d{1,2}))?\s+dollars\b)/g
  for (const m of text.matchAll(moneyRe)) {
    const raw = m[0].trim()
    const digits = (m[1] ?? m[4] ?? m[7] ?? m[10] ?? '').replace(/,/g, '')
    const cents = m[2] ?? m[5] ?? m[8] ?? m[11] ?? ''
    const suffix = (m[3] ?? m[6] ?? m[9] ?? '').toLowerCase()
    let value = Number(digits)
    if (cents) value += Number(`0.${cents}`)
    if (suffix === 'k') value *= 1_000
    if (suffix === 'm') value *= 1_000_000
    if (Number.isFinite(value) && value > 0) out.push({ value, raw })
  }
  return out
}

export function largestAmount(text: string): ParsedAmount | null {
  const amounts = parseAmounts(text)
  if (amounts.length === 0) return null
  return amounts.reduce((a, b) => (b.value > a.value ? b : a))
}

export function formatAmount(value: number): string {
  return `$${value.toLocaleString('en-US')}`
}

// Keep AMOUNT_RE exported for callers that only need a presence check.
export { AMOUNT_RE }
