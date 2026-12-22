/**
 * CareerNode brandmark — connected nodes ascending a path.
 * Reads as "career progression" (upward) + "node" (a network point).
 * Sharp-cornered tile to match the Field Manual design system.
 *
 *   tone="ink"     → solid ink tile, cream glyph   (light backgrounds: sidebar, login)
 *   tone="outline" → transparent tile, cream glyph (dark backgrounds: the boot screen)
 */
export default function Logo({ size = 34, tone = "ink" }) {
  const INK = "#16140E"
  const CREAM = "#F3EFE6"
  const SIGNAL = "#D8482E"

  const tile = tone === "ink" ? INK : "transparent"
  const tileStroke = tone === "outline" ? CREAM : "none"
  const glyph = CREAM

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-label="CareerNode"
      style={{ display: "block", flex: "none" }}
    >
      {/* tile */}
      <rect
        x={tone === "outline" ? 1 : 0}
        y={tone === "outline" ? 1 : 0}
        width={tone === "outline" ? 30 : 32}
        height={tone === "outline" ? 30 : 32}
        fill={tile}
        stroke={tileStroke}
        strokeWidth="1.6"
      />
      {/* ascending path */}
      <path
        d="M8.5 23.5 L15.5 14.5 L23.5 8.5"
        stroke={glyph}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* nodes — start & mid are outlined, the summit node is the signal accent */}
      <circle cx="8.5" cy="23.5" r="2.5" fill={tone === "ink" ? INK : "#141210"} stroke={glyph} strokeWidth="1.8" />
      <circle cx="15.5" cy="14.5" r="2.5" fill={tone === "ink" ? INK : "#141210"} stroke={glyph} strokeWidth="1.8" />
      <circle cx="23.5" cy="8.5" r="3.1" fill={SIGNAL} />
    </svg>
  )
}
