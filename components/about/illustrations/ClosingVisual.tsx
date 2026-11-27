import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const GOLD_START = "#947845";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function ClosingVisual() {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} className="max-w-[640px] mx-auto rounded-2xl overflow-hidden relative" style={{ aspectRatio: "21/9", background: `linear-gradient(180deg, ${BLACK}, ${DEEP_PURPLE}88)` }}>
      <svg viewBox="0 0 840 360" width="100%" height="100%" className="block">
        <defs>
          <radialGradient id="dawn" cx="0.5" cy="0.35" r="0.35">
            <stop offset="0%" stopColor={GOLD_MID} stopOpacity="0.5" />
            <stop offset="50%" stopColor={GOLD_START} stopOpacity="0.15" />
            <stop offset="100%" stopColor={GOLD_START} stopOpacity="0" />
          </radialGradient>
          <filter id="cg"><feGaussianBlur stdDeviation="3" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <ellipse cx="420" cy="130" rx={vis ? 200 : 40} ry={vis ? 100 : 20} fill="url(#dawn)" style={{ transition: "all 1.5s ease 0.3s" }} />
        {Array.from({ length: 20 }).map((_, i) => {
          const startX = i * 44;
          const startY = 340 + (Math.random() - 0.5) * 30;
          return (
            <line key={`cl${i}`} x1={startX} y1={startY} x2={420} y2={130 + Math.random() * 20} stroke={VIOLET} strokeWidth={0.6 + Math.random() * 0.4} opacity={vis ? 0.12 + Math.random() * 0.12 : 0} filter="url(#cg)" style={{ transition: `opacity 1s ease ${0.5 + i * 0.06}s` }} />
          );
        })}
        <circle cx="420" cy="130" r={vis ? 12 : 0} fill={GOLD_MID} opacity="0.15" filter="url(#cg)" style={{ transition: "r 1.2s ease 0.8s" }} />
        <circle cx="420" cy="130" r={vis ? 4 : 0} fill={GOLD_MID} opacity="0.6" style={{ transition: "r 1s ease 1s" }} />
        <path d="M0 300 Q100 280 200 290 Q300 270 420 260 Q540 270 640 290 Q740 280 840 300 L840 360 L0 360 Z" fill={DEEP_PURPLE} opacity={vis ? 0.4 : 0} style={{ transition: "opacity 1s ease 0.4s" }} />
      </svg>
    </div>
  );
}
