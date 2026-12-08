/** Reflow logo mark — a route that re-routes. A straight line hits a block
 *  and bends around it, then carries on with an arrowhead. No emoji, no
 *  generic sparkle. Ink line, vermilion start dot and arrowhead. */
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
      <rect x="1.5" y="1.5" width="33" height="33" rx="8" fill="#221A12" />
      <circle cx="9" cy="24" r="3" fill="#D14D1F" />
      <path
        d="M12 24 H17 a5 5 0 0 0 5-5 V13 a5 5 0 0 1 5-5 H29"
        fill="none"
        stroke="#F6F1E7"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path d="M25.5 5.5 L29.5 8 L25.5 10.5 Z" fill="#D14D1F" />
      <rect x="15" y="14.5" width="6" height="6" rx="1.5" fill="#E3A008" />
    </svg>
  )
}
