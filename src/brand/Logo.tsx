/** Reflow logo mark — Direction D's mark, adapted to the hybrid.
 * A terminal prompt: mint "r_" on a graphite square tile. Square corners
 * (Direction C's discipline), no rounding, no gradient. The underscore is
 * the cursor — the map is always ready for the next command. */
export default function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      role="img"
      aria-label="Reflow logo"
      className="shrink-0"
    >
      <rect x="1" y="1" width="34" height="34" fill="#1C2321" stroke="#3DDC97" strokeWidth="2" />
      <text
        x="7"
        y="25"
        fill="#3DDC97"
        fontFamily="'JetBrains Mono', ui-monospace, Menlo, monospace"
        fontSize="17"
        fontWeight="700"
      >
        r_
      </text>
    </svg>
  )
}
