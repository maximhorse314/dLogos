import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const SITE_PURPLE_DARK = "#201358";

export function TimelineMural() {
  const [ref, vis] = useInView();
  const eras = [
    { label: "ATHENS", icon: (o: number) => <><rect x="10" y="50" width="6" height="40" rx="2" fill={VIOLET} opacity={o} /><rect x="26" y="45" width="6" height="45" rx="2" fill={VIOLET} opacity={o*0.8} /><rect x="42" y="50" width="6" height="40" rx="2" fill={VIOLET} opacity={o} /><path d="M6 48 L52 48" stroke={VIOLET} strokeWidth="2" opacity={o} /><path d="M6 44 L52 44 L30 28 Z" fill={VIOLET} opacity={o*0.4} /></> },
    { label: "PRESS", icon: (o: number) => <><rect x="14" y="40" width="30" height="38" rx="3" fill="none" stroke={VIOLET} strokeWidth="1.5" opacity={o} />{[0,1,2,3,4].map(j => <rect key={j} x={18+j*6} y={46+j*5} width={4} height={1} fill={VIOLET} opacity={o*0.6} />)}<circle cx="29" cy="78" r="5" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o*0.4} /></> },
    { label: "COFFEE", icon: (o: number) => <><path d="M16 55 Q16 80 20 82 L38 82 Q42 80 42 55 Z" fill="none" stroke={VIOLET} strokeWidth="1.5" opacity={o} /><path d="M42 60 Q52 60 52 68 Q52 76 42 76" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o*0.6} />{[0,1,2].map(j => <path key={j} d={`M${24+j*5} 50 Q${26+j*5} 42 ${24+j*5} 34`} fill="none" stroke={GOLD_MID} strokeWidth="1" opacity={o*0.3} />)}</> },
    { label: "PODCASTS", icon: (o: number) => <>{[12,8,4].map((r,j) => <circle key={j} cx="29" cy="65" r={r} fill="none" stroke={VIOLET} strokeWidth="1.2" opacity={o*(0.3+j*0.2)} />)}<rect x="26" y="62" width="6" height="12" rx="3" fill={VIOLET} opacity={o} /></> },
    { label: "NOW", icon: (o: number) => <>{Array.from({length:7}).map((_,j) => { const a=j*(Math.PI*2/7)-Math.PI/2; const x=29+14*Math.cos(a); const y=62+14*Math.sin(a); const hex=Array.from({length:6}).map((_,k)=>{const aa=k*Math.PI/3-Math.PI/6; return `${x+4*Math.cos(aa)},${y+4*Math.sin(aa)}`;}).join(" "); return <polygon key={j} points={hex} fill={j===0?GOLD_MID:VIOLET} opacity={o*(0.5+j*0.07)} />; })}<circle cx="29" cy="62" r="3" fill={GOLD_MID} opacity={o} /></> },
  ];

  return (
    <div ref={ref} className="max-w-[720px] rounded-[14px] overflow-hidden relative" style={{ background: `linear-gradient(90deg, ${DEEP_PURPLE}88, ${SITE_PURPLE_DARK}66, ${DEEP_PURPLE}44)`, border: `1px solid ${VIOLET}15` }}>
      <div className="flex">
        {eras.map((era, i) => (
          <div key={era.label} className="flex-1 text-center relative" style={{ padding: "20px 8px 16px", opacity: vis ? 1 : 0, transition: `opacity 0.6s ease ${0.3 + i * 0.15}s` }}>
            {i < eras.length - 1 && <div className="absolute right-0 top-[20%] h-[60%] w-px" style={{ background: `${VIOLET}18` }} />}
            <svg viewBox="0 0 58 100" width="58" height="80" className="block mx-auto mb-1.5">{era.icon(vis ? 1 : 0)}</svg>
            <span className="block font-mono text-[8px] tracking-[1.5px]" style={{ color: i === eras.length - 1 ? GOLD_MID : VIOLET + "88" }}>{era.label}</span>
            {i < eras.length - 1 && (
              <svg viewBox="0 0 20 10" width="16" height="8" className="absolute -right-2 top-1/2 -translate-y-1/2">
                <path d="M0 5 L14 5 M10 1 L14 5 L10 9" stroke={VIOLET} strokeWidth="1" opacity="0.3" fill="none" />
              </svg>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
