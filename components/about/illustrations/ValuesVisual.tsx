import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const BRIGHT_PURPLE = "#6450C3";
const GOLD_MID = "#FFCC5F";

export function ValuesVisual() {
  const [ref, vis] = useInView();
  const vals = [
    { label: "POTLUCKING", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <ellipse cx="60" cy="40" rx="50" ry="30" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        {[[35,28,8],[50,25,6],[68,30,7],[42,42,5],[60,45,9],[75,38,6],[55,34,4]].map(([cx,cy,r],i) => (
          <circle key={i} cx={cx} cy={cy} r={r} fill={i%3===0?GOLD_MID:i%3===1?VIOLET:BRIGHT_PURPLE} opacity={o * (0.2 + i * 0.06)} />
        ))}
      </svg>
    )},
    { label: "HUMILITY", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <circle cx="60" cy="40" r="28" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        {[0,90,180,270].map((a,i) => {
          const rad = a * Math.PI / 180;
          return <line key={i} x1={60+24*Math.cos(rad)} y1={40+24*Math.sin(rad)} x2={60+28*Math.cos(rad)} y2={40+28*Math.sin(rad)} stroke={VIOLET} strokeWidth="1" opacity={o*0.5} />;
        })}
        <line x1="60" y1="40" x2="54" y2="16" stroke={GOLD_MID} strokeWidth="1.5" opacity={o * 0.8} />
        <line x1="60" y1="40" x2="64" y2="60" stroke={VIOLET} strokeWidth="1" opacity={o * 0.4} />
        <circle cx="60" cy="40" r="3" fill={GOLD_MID} opacity={o * 0.6} />
        <text x="60" y="11" textAnchor="middle" fill={VIOLET} opacity={o*0.25} style={{fontSize:5}}>?</text>
      </svg>
    )},
    { label: "FREE SPEECH", render: (o: number) => (
      <svg viewBox="0 0 120 80" width="120" height="80">
        <path d="M30 50 Q30 35 42 35 L52 35 Q58 35 58 42 L58 50 Q58 56 52 56 L44 56 L38 62 L40 56 L42 56 Q30 56 30 50 Z" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.5} />
        <path d="M62 45 L72 45" stroke={GOLD_MID} strokeWidth="0.8" opacity={o * 0.4} />
        <path d="M69 42 L72 45 L69 48" fill="none" stroke={GOLD_MID} strokeWidth="0.8" opacity={o * 0.4} />
        <path d="M80 35 Q92 35 92 48 Q92 58 84 60 Q80 60 80 55 Q83 55 85 50 Q87 45 84 40 Q80 38 80 35 Z" fill="none" stroke={VIOLET} strokeWidth="1" opacity={o * 0.5} />
      </svg>
    )},
  ];

  return (
    <div ref={ref} className="flex gap-5 justify-center flex-wrap">
      {vals.map((v, i) => (
        <div key={v.label} className="text-center" style={{ opacity: vis ? 1 : 0, transition: `opacity 0.6s ease ${0.3 + i * 0.15}s` }}>
          {v.render(vis ? 1 : 0)}
          <span className="block font-mono text-[8px] tracking-[1.5px] mt-1" style={{ color: VIOLET + "66" }}>{v.label}</span>
        </div>
      ))}
    </div>
  );
}
