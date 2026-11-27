/** The brand pattern (thin concentric arcs) as inline SVG — a copy of
 *  `components/explore-delphi/ArcPattern.tsx`. Stroke colour comes from the
 *  parent's `color`. */
export function ArcPattern({ size = 480, className }: { size?: number; className?: string }) {
  const rings = [110, 158, 206, 254, 302, 350];
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 480 480" fill="none" aria-hidden="true">
      {rings.map((r) => (
        <circle key={r} cx="380" cy="80" r={r} stroke="currentColor" strokeOpacity={0.16} strokeWidth={1} />
      ))}
    </svg>
  );
}
