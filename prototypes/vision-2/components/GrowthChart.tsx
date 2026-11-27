import { useReveal } from "@/prototypes/delphi-landing/components/hooks";
import s from "./vision.module.css";
import { MARKET } from "./copy";

/**
 * The $30B to $130B curve, drawn in the orb language: a violet glow under the
 * line, an orb at each end, the line drawing itself in once on reveal.
 */
export function GrowthChart() {
  const [ref, inView] = useReveal<HTMLDivElement>(0.3);
  const W = 720;
  const H = 300;
  const padL = 56;
  const padR = 72;
  const padT = 36;
  const padB = 44;
  const pts = MARKET.series;
  const maxV = pts[pts.length - 1].value;
  const x = (i: number) => padL + (i / (pts.length - 1)) * (W - padL - padR);
  const y = (v: number) => H - padB - (v / maxV) * (H - padT - padB);
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts.length - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`;
  const first = pts[0];
  const last = pts[pts.length - 1];
  return (
    <div ref={ref} className={`${s.growth} ${inView ? s.growthIn : ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className={s.growthSvg} role="img" aria-label={`Podcast market, $${first.value}B in ${first.year} to $${last.value}B in ${last.year}`}>
        <defs>
          <linearGradient id="vision-growth-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#826bff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#826bff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="vision-growth-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffcc5f" />
            <stop offset="1" stopColor="#a594ff" />
          </linearGradient>
        </defs>
        {pts.map((p, i) => (
          <text key={p.year} x={x(i)} y={H - 14} textAnchor="middle" className={s.growthYear}>
            {p.year}
          </text>
        ))}
        <path d={area} fill="url(#vision-growth-area)" className={s.growthArea} />
        <path d={line} fill="none" stroke="url(#vision-growth-line)" strokeWidth="2.5" strokeLinecap="round" className={s.growthLine} pathLength={1} />
        <circle cx={x(0)} cy={y(first.value)} r="7" className={s.growthOrbGold} />
        <circle cx={x(pts.length - 1)} cy={y(last.value)} r="9" className={s.growthOrbViolet} />
        <text x={x(0)} y={y(first.value) - 18} textAnchor="middle" className={s.growthValue}>
          ${first.value}B
        </text>
        <text x={x(pts.length - 1)} y={y(last.value) - 20} textAnchor="middle" className={s.growthValue}>
          ${last.value}B
        </text>
        <text x={x(3)} y={y(pts[3].value) - 40} textAnchor="middle" className={s.growthNote}>
          27% a year
        </text>
      </svg>
    </div>
  );
}
