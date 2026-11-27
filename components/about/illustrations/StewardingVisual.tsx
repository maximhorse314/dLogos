import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function StewardingVisual() {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} className="rounded-2xl overflow-hidden relative" style={{ aspectRatio: "4/5", background: `linear-gradient(180deg, ${DEEP_PURPLE}, ${BLACK})` }}>
      <svg viewBox="0 0 320 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="sg1"><feGaussianBlur stdDeviation="6" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <linearGradient id="flowGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={VIOLET} />
            <stop offset="50%" stopColor={GOLD_MID} />
            <stop offset="100%" stopColor={VIOLET} />
          </linearGradient>
          <radialGradient id="lightPool" cx="0.5" cy="0.6" r="0.4">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.15" />
            <stop offset="100%" stopColor={VIOLET} stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="160" cy="260" rx={vis ? 130 : 40} ry={vis ? 80 : 20} fill="url(#lightPool)" style={{ transition: "all 1.2s ease 0.3s" }} />
        {Array.from({ length: 40 }).map((_, i) => {
          const side = i < 20 ? "left" : "right";
          const x = side === "left" ? 10 + Math.random() * 60 : 250 + Math.random() * 60;
          const y = 50 + Math.random() * 300;
          return <rect key={`n${i}`} x={x} y={y} width={2 + Math.random() * 8} height={1} fill={VIOLET} opacity={vis ? 0.08 + Math.random() * 0.08 : 0} style={{ transition: `opacity 1s ease ${0.5 + Math.random()}s` }} transform={`rotate(${Math.random() * 360} ${x} ${y})`} />;
        })}
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.5s" }}>
          <circle cx="105" cy="200" r="14" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="1" opacity="0.7" />
          <path d="M90 220 Q90 270 100 290 L110 290 Q120 270 120 220 Z" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity="0.5" />
        </g>
        <g opacity={vis ? 1 : 0} style={{ transition: "opacity 0.8s ease 0.7s" }}>
          <circle cx="215" cy="200" r="14" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="1" opacity="0.7" />
          <path d="M200 220 Q200 270 210 290 L220 290 Q230 270 230 220 Z" fill={DEEP_PURPLE} stroke={VIOLET} strokeWidth="0.8" opacity="0.5" />
        </g>
        {[0, 1, 2, 3, 4].map(i => {
          const y = 210 + i * 12;
          return <path key={`fl${i}`} d={`M120 ${y} Q160 ${y - 15 + i * 6} 200 ${y}`} fill="none" stroke="url(#flowGrad)" strokeWidth={1.5 - i * 0.2} opacity={vis ? 0.3 + i * 0.05 : 0} filter="url(#sg1)" style={{ transition: `opacity 0.8s ease ${0.8 + i * 0.15}s` }} />;
        })}
        <circle cx="160" cy="225" r={vis ? 8 : 0} fill={GOLD_MID} opacity="0.2" filter="url(#sg1)" style={{ transition: "r 1s ease 1s" }} />
        <circle cx="160" cy="225" r={vis ? 3 : 0} fill={GOLD_MID} opacity="0.6" style={{ transition: "r 0.8s ease 1.1s" }} />
        <text x="160" y="360" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ fontSize: 8, fontFamily: "'Space Mono', monospace", letterSpacing: 2, transition: "opacity 1s ease 1.2s" }}>MEANING FLOWING THROUGH</text>
      </svg>
    </div>
  );
}
