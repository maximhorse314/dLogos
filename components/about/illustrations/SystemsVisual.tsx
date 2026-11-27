import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

export function SystemsVisual() {
  const [ref, vis] = useInView();
  const layers = [
    { y: 280, label: "SCATTERED SIGNALS", color: VIOLET + "22" },
    { y: 210, label: "STRUCTURED DEMAND", color: VIOLET + "33" },
    { y: 140, label: "INTELLIGENCE", color: VIOLET + "44" },
    { y: 70, label: "ACTION", color: GOLD_MID + "22" },
  ];

  return (
    <div ref={ref} className="rounded-2xl overflow-hidden relative max-h-[280px] md:max-h-none" style={{ aspectRatio: "16/10", background: `linear-gradient(180deg, ${DEEP_PURPLE}66, ${BLACK})` }}>
      <svg viewBox="0 0 700 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="syglow"><feGaussianBlur stdDeviation="4" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {layers.map((l, i) => (
          <g key={i} opacity={vis ? 1 : 0} style={{ transition: `opacity 0.7s ease ${0.3 + i * 0.2}s` }}>
            <path d={`M100 ${l.y} L350 ${l.y - 30} L600 ${l.y} L350 ${l.y + 30} Z`} fill={l.color} stroke={VIOLET} strokeWidth="0.5" opacity="0.6" />
            <text x="350" y={l.y + 4} textAnchor="middle" fill={i === 3 ? GOLD_MID : VIOLET} opacity="0.4" style={{ fontSize: 8, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5 }}>{l.label}</text>
          </g>
        ))}
        {Array.from({ length: 18 }).map((_, i) => {
          const x = 160 + Math.random() * 380;
          const y = 265 + Math.random() * 40;
          return <circle key={`sd${i}`} cx={x} cy={y} r={1.5} fill={VIOLET} opacity={vis ? 0.3 : 0} style={{ transition: `opacity 0.5s ease ${0.6 + i * 0.04}s` }} />;
        })}
        {Array.from({ length: 6 }).map((_, i) => {
          const x = 200 + i * 60;
          return <line key={`ol${i}`} x1={x} y1={225} x2={x} y2={195} stroke={VIOLET} strokeWidth="0.8" opacity={vis ? 0.25 : 0} style={{ transition: `opacity 0.6s ease ${0.8 + i * 0.08}s` }} />;
        })}
        {[0,1,2].map(i => (
          <path key={`arc${i}`} d={`M${220+i*80} 150 Q350 ${125-i*8} ${480-i*80} 150`} fill="none" stroke={VIOLET} strokeWidth="0.6" opacity={vis ? 0.2 : 0} filter="url(#syglow)" style={{ transition: `opacity 0.7s ease ${1 + i * 0.15}s` }} />
        ))}
        {[[280,62],[350,55],[420,62]].map(([cx,cy],i) => (
          <g key={`an${i}`} opacity={vis ? 1 : 0} style={{ transition: `opacity 0.6s ease ${1.2 + i * 0.15}s` }}>
            <circle cx={cx} cy={cy} r="10" fill={GOLD_MID} opacity="0.08" filter="url(#syglow)" />
            <circle cx={cx} cy={cy} r="4" fill={GOLD_MID} opacity="0.4" />
          </g>
        ))}
        {[0,1,2].map(i => {
          const x = 280 + i * 70;
          return (
            <g key={`va${i}`} opacity={vis ? 0.2 : 0} style={{ transition: `opacity 0.8s ease ${0.5 + i * 0.1}s` }}>
              <line x1={x} y1={290} x2={x} y2={85} stroke={VIOLET} strokeWidth="0.5" strokeDasharray="3 4" />
              <path d={`M${x-3} 90 L${x} 82 L${x+3} 90`} fill="none" stroke={VIOLET} strokeWidth="0.5" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
