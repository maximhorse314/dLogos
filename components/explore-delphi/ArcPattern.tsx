/**
 * The brand PATTERN assets (thin concentric arcs) redrawn as inline SVG —
 * spec D4: recreate, no asset files. Stroke colour comes from the parent's
 * `color`, so each surface tints its own copy; the low stroke opacity keeps it
 * texture, never content.
 */
export function ArcPattern({ size = 480, className }: { size?: number; className?: string }) {
  const rings = [110, 158, 206, 254, 302, 350];
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 480 480"
      fill="none"
      aria-hidden="true"
    >
      {rings.map((r) => (
        <circle
          key={r}
          cx="380"
          cy="80"
          r={r}
          stroke="currentColor"
          strokeOpacity={0.16}
          strokeWidth={1}
        />
      ))}
    </svg>
  );
}
