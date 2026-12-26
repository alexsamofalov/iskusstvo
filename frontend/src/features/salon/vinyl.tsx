/** A record whose label carries the composer and a second line; it turns while playing. */
export function Vinyl({
  label,
  sublabel,
  spinning,
}: {
  label?: string;
  sublabel?: string;
  spinning: boolean;
}) {
  const grooves = Array.from({ length: 20 }, (_, i) => 118 - i * 3.5);
  return (
    <svg width="240" height="240" viewBox="0 0 240 240" aria-hidden="true" className="flex-none">
      <g
        className={spinning ? "animate-spin motion-reduce:animate-none" : undefined}
        style={{ animationDuration: "7s", transformOrigin: "120px 120px" }}
      >
        <circle cx="120" cy="120" r="119" fill="var(--ink)" stroke="var(--ink-soft)" />
        {grooves.map((r) => (
          <circle key={r} cx="120" cy="120" r={r} fill="none" stroke="var(--ink-2)" strokeWidth="1" />
        ))}
        <circle cx="120" cy="120" r="44" fill="var(--chip)" />
        <line x1="120" y1="80" x2="120" y2="92" stroke="var(--stone)" strokeWidth="2" />
        <text
          x="120"
          y="112"
          textAnchor="middle"
          fill="var(--ink)"
          className="font-display"
          fontSize="15"
          fontWeight="600"
        >
          {label}
        </text>
        <text x="120" y="141" textAnchor="middle" fill="var(--muted)" className="font-display" fontSize="11">
          {sublabel}
        </text>
        <circle cx="120" cy="120" r="3" fill="var(--ink)" />
      </g>
    </svg>
  );
}
