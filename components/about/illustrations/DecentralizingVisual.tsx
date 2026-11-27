import { useMemo } from "react";
import { useInView } from "../primitives/Fade";

const VIOLET = "#826BFF";
const GOLD_MID = "#FFCC5F";
const DEEP_PURPLE = "#1E1252";
const BLACK = "#000000";

interface Node { x: number; y: number; r: number; delay: number; }

export function DecentralizingVisual() {
  const [ref, vis] = useInView();
  const nodes = useMemo(() => {
    const central = { x: 350, y: 60, r: 8 };
    const distributed: Node[] = [];
    for (let row = 0; row < 4; row++) {
      const count = 4 + row * 2;
      for (let col = 0; col < count; col++) {
        const x = 100 + (col / (count - 1)) * 500;
        const y = 140 + row * 65 + (Math.random() - 0.5) * 20;
        distributed.push({ x, y, r: 3 + Math.random() * 3, delay: 0.4 + row * 0.2 + col * 0.05 });
      }
    }
    return { central, distributed };
  }, []);

  return (
    <div ref={ref} className="rounded-2xl overflow-hidden relative max-h-[280px] md:max-h-none" style={{ aspectRatio: "16/10", background: `linear-gradient(180deg, ${DEEP_PURPLE}88, ${BLACK})` }}>
      <svg viewBox="0 0 700 400" width="100%" height="100%" className="block">
        <defs>
          <filter id="nglow"><feGaussianBlur stdDeviation="3" /><feMerge><feMergeNode /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {nodes.distributed.map((n, i) => (
          <line key={`ln${i}`} x1={nodes.central.x} y1={nodes.central.y} x2={n.x} y2={n.y} stroke={VIOLET} strokeWidth="0.5" opacity={vis ? 0.15 : 0} style={{ transition: `opacity 0.8s ease ${n.delay}s` }} />
        ))}
        {nodes.distributed.map((n, i) => {
          const next = nodes.distributed[i + 1];
          if (!next || Math.abs(n.y - next.y) > 40) return null;
          return <line key={`c${i}`} x1={n.x} y1={n.y} x2={next.x} y2={next.y} stroke={VIOLET} strokeWidth="0.4" opacity={vis ? 0.2 : 0} style={{ transition: `opacity 1s ease ${n.delay + 0.3}s` }} />;
        })}
        <circle cx={nodes.central.x} cy={nodes.central.y} r={vis ? 20 : 0} fill={GOLD_MID} opacity="0.1" filter="url(#nglow)" style={{ transition: "r 0.8s ease 0.2s" }} />
        <circle cx={nodes.central.x} cy={nodes.central.y} r={vis ? nodes.central.r : 0} fill={GOLD_MID} filter="url(#nglow)" style={{ transition: "r 0.6s ease 0.3s" }} />
        {nodes.distributed.map((n, i) => {
          const hexR = n.r;
          const hex = Array.from({ length: 6 }).map((_, j) => {
            const a = (Math.PI / 3) * j - Math.PI / 6;
            return `${n.x + hexR * Math.cos(a)},${n.y + hexR * Math.sin(a)}`;
          }).join(" ");
          return <polygon key={`h${i}`} points={hex} fill={VIOLET} opacity={vis ? 0.5 + Math.random() * 0.3 : 0} filter="url(#nglow)" style={{ transition: `opacity 0.6s ease ${n.delay}s` }} />;
        })}
        <text x="350" y="35" textAnchor="middle" fill={GOLD_MID} opacity={vis ? 0.5 : 0} style={{ fontSize: 9, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5, transition: "opacity 1s ease 0.5s" }}>CENTRALIZED</text>
        <text x="350" y="390" textAnchor="middle" fill={VIOLET} opacity={vis ? 0.4 : 0} style={{ fontSize: 9, fontFamily: "'Space Mono', monospace", letterSpacing: 1.5, transition: "opacity 1s ease 1.2s" }}>DISTRIBUTED</text>
      </svg>
    </div>
  );
}
