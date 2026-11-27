import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const GOLD_START = "#947845";
const DEEP_PURPLE = "#1E1252";
const ROYAL_PURPLE = "#311C83";
const BLACK = "#000000";

export function ZeitgeistDJVisual() {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} className="rounded-2xl overflow-hidden relative" style={{ aspectRatio: "4/5", background: `radial-gradient(ellipse at 50% 60%, ${ROYAL_PURPLE}44, ${BLACK})` }}>
      <svg viewBox="0 0 320 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="djglow"><feGaussianBlur stdDeviation="5" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <linearGradient id="robeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ROYAL_PURPLE} />
            <stop offset="100%" stopColor={DEEP_PURPLE} />
          </linearGradient>
          <radialGradient id="vinylPurple" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.8" />
            <stop offset="100%" stopColor={DEEP_PURPLE} stopOpacity="0.4" />
          </radialGradient>
          <radialGradient id="vinylGold" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor={GOLD_MID} stopOpacity="0.7" />
            <stop offset="100%" stopColor={GOLD_START} stopOpacity="0.3" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="180" r={vis ? 100 : 30} fill={VIOLET} opacity="0.06" filter="url(#djglow)" style={{ transition: "r 1.5s ease 0.2s" }} />
        <rect x="60" y="260" width="200" height="12" rx="4" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity={vis ? 0.6 : 0} style={{ transition: "opacity 0.8s ease 0.3s" }} />
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.5s" }}>
          <circle cx="110" cy="255" r="32" fill="url(#vinylPurple)" />
          {[24, 20, 16, 12].map((r, i) => <circle key={i} cx="110" cy="255" r={r} fill="none" stroke={VIOLET} strokeWidth="0.3" opacity="0.3" />)}
          <circle cx="110" cy="255" r="4" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.5" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.6s" }}>
          <circle cx="210" cy="255" r="32" fill="url(#vinylGold)" />
          {[24, 20, 16, 12].map((r, i) => <circle key={i} cx="210" cy="255" r={r} fill="none" stroke={GOLD_MID} strokeWidth="0.3" opacity="0.3" />)}
          <circle cx="210" cy="255" r="4" fill={DEEP_PURPLE} stroke={GOLD_MID} strokeWidth="0.5" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.4s" }}>
          <path d="M130 180 Q120 220 110 260 L210 260 Q200 220 190 180 Q175 170 160 168 Q145 170 130 180 Z" fill="url(#robeGrad)" opacity="0.7" />
          <path d="M140 178 Q140 148 160 140 Q180 148 180 178 Q170 172 160 170 Q150 172 140 178 Z" fill={ROYAL_PURPLE} opacity="0.8" />
          <ellipse cx="160" cy="164" rx="10" ry="12" fill={DEEP_PURPLE} opacity="0.6" />
          <circle cx="155" cy="162" r="1.5" fill={VIOLET} opacity="0.7" filter="url(#djglow)" />
          <circle cx="165" cy="162" r="1.5" fill={VIOLET} opacity="0.7" filter="url(#djglow)" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.6s ease 0.7s" }}>
          <path d="M138 155 Q138 130 160 128 Q182 130 182 155" fill="none" stroke={GOLD_MID} strokeWidth="2.5" opacity="0.7" />
          <rect x="133" y="152" width="10" height="14" rx="4" fill={GOLD_MID} opacity="0.5" />
          <rect x="177" y="152" width="10" height="14" rx="4" fill={GOLD_MID} opacity="0.5" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.6s ease 0.8s" }}>
          <line x1="160" y1="178" x2="160" y2="198" stroke={GOLD_MID} strokeWidth="0.5" opacity="0.5" />
          <circle cx="160" cy="202" r="6" fill="none" stroke={GOLD_MID} strokeWidth="1" opacity="0.6" />
          <line x1="160" y1="202" x2="160" y2="198" stroke={GOLD_MID} strokeWidth="0.6" opacity="0.5" />
          <line x1="160" y1="202" x2="163" y2="203" stroke={GOLD_MID} strokeWidth="0.6" opacity="0.5" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.7s ease 0.6s" }}>
          <line x1="190" y1="210" x2="230" y2="180" stroke={GOLD_MID} strokeWidth="1.5" opacity="0.5" />
          {Array.from({ length: 8 }).map((_, i) => {
            const angle = (i / 8) * Math.PI * 0.8 - Math.PI * 0.4;
            const dist = 15 + i * 4;
            const px = 230 + Math.cos(angle) * dist;
            const py = 180 + Math.sin(angle) * dist - i * 3;
            return <circle key={i} cx={px} cy={py} r={2 - i * 0.15} fill={VIOLET} opacity={vis ? 0.4 - i * 0.03 : 0} filter="url(#djglow)" style={{ transition: `opacity 0.5s ease ${1 + i * 0.1}s` }} />;
          })}
        </g>
        {[[130, 120, 8], [180, 100, 6], [150, 80, 5], [195, 70, 4], [165, 50, 3]].map(([x, y, r], i) => (
          <g key={`cb${i}`} opacity={vis ? 0.2 + i * 0.03 : 0} style={{ transition: `opacity 0.6s ease ${1.2 + i * 0.15}s` }}>
            <circle cx={x} cy={y} r={r} fill="none" stroke={VIOLET} strokeWidth="0.6" />
            {r > 5 && <circle cx={x} cy={y} r={1} fill={VIOLET} opacity="0.3" />}
          </g>
        ))}
        <text x="110" y="300" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ fontSize: 7, fontFamily: "'Space Mono', monospace", letterSpacing: 1, transition: "opacity 1s ease 1s" }}>SIDE A</text>
        <text x="210" y="300" textAnchor="middle" fill={GOLD_MID} opacity={vis ? 0.3 : 0} style={{ fontSize: 7, fontFamily: "'Space Mono', monospace", letterSpacing: 1, transition: "opacity 1s ease 1s" }}>SIDE B</text>
      </svg>
    </div>
  );
}
