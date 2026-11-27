import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";
const GOLD_MID = "#FFCC5F";
const GOLD_END = "#E0C895";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function HeroVisual() {
  const [ref, vis] = useInView();
  return (
    <div ref={ref} className="max-w-[800px] mx-auto rounded-2xl overflow-hidden relative" style={{ aspectRatio: "21/9", background: `linear-gradient(135deg, ${DEEP_PURPLE}, ${BLACK})` }}>
      <svg viewBox="0 0 840 360" width="100%" height="100%" className="block">
        <defs>
          <linearGradient id="wg1" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={VIOLET} stopOpacity="0.15" />
            <stop offset="50%" stopColor={VIOLET} stopOpacity="0.6" />
            <stop offset="100%" stopColor={GOLD_MID} stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="wg2" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={BRIGHT_PURPLE} stopOpacity="0.1" />
            <stop offset="60%" stopColor={VIOLET} stopOpacity="0.4" />
            <stop offset="100%" stopColor={GOLD_END} stopOpacity="0.6" />
          </linearGradient>
          <filter id="glow1"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <filter id="glow2"><feGaussianBlur stdDeviation="8" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {Array.from({ length: 35 }).map((_, i) => {
          const x = 30 + Math.random() * 280;
          const y = 40 + Math.random() * 280;
          const r = 1 + Math.random() * 2.5;
          const o = 0.15 + Math.random() * 0.3;
          const d = 0.5 + Math.random() * 2;
          return <circle key={`p${i}`} cx={x} cy={y} r={r} fill={VIOLET} opacity={vis ? o : 0} style={{ transition: `opacity 1.2s ease ${d}s` }} />;
        })}
        {[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
          const yBase = 100 + i * 22;
          const chaosAmp = 30 + i * 8;
          const points: string[] = [];
          for (let x = 0; x <= 840; x += 4) {
            const t = x / 840;
            const chaos = Math.sin(x * 0.02 + i * 1.7) * chaosAmp * (1 - t) * (1 - t);
            const order = Math.sin(x * 0.008 + i * 0.4) * 12 * t;
            const y = yBase + chaos + order + (Math.random() - 0.5) * 8 * (1 - t);
            points.push(`${x},${y.toFixed(1)}`);
          }
          return (
            <polyline key={`w${i}`} points={points.join(" ")} fill="none" stroke={`url(#wg${i % 2 === 0 ? 1 : 2})`} strokeWidth={1.2 + i * 0.15} filter="url(#glow1)" opacity={vis ? 1 : 0} style={{ transition: `opacity 1s ease ${0.3 + i * 0.12}s` }} />
          );
        })}
        <circle cx="760" cy="180" r={vis ? 40 : 0} fill={GOLD_MID} opacity="0.08" filter="url(#glow2)" style={{ transition: "r 1.5s ease 0.8s" }} />
        <circle cx="760" cy="180" r={vis ? 16 : 0} fill={GOLD_MID} opacity="0.2" filter="url(#glow1)" style={{ transition: "r 1.2s ease 1s" }} />
        <circle cx="760" cy="180" r={vis ? 4 : 0} fill={GOLD_MID} opacity="0.9" style={{ transition: "r 1s ease 1.1s" }} />
      </svg>
      <div className="absolute inset-0 opacity-50" style={{ background: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E")` }} />
    </div>
  );
}
