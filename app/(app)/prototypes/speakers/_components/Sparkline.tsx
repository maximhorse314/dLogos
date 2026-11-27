import { sparklinePoints } from "../_lib/derive";
import s from "./endgame.module.css";

/**
 * An eight-week series as an inline SVG line, its area, and a dot on the latest week (spec §4:
 * the Requested instrument). Server markup; the label carries the numbers for a screen reader.
 */
export function Sparkline({
  series,
  label,
  width = 96,
  height = 30,
}: {
  series: number[];
  label: string;
  width?: number;
  height?: number;
}) {
  const points = sparklinePoints(series, width, height);
  const coords = points.split(" ");
  const [lastX, lastY] = coords[coords.length - 1].split(",").map(Number);
  const floor = height - 2;
  return (
    <svg className={s.spark} viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}>
      <polygon className={s.sparkArea} points={`2,${floor} ${points} ${lastX},${floor}`} />
      <polyline className={s.sparkLine} points={points} />
      <circle className={s.sparkDot} cx={lastX} cy={lastY} r={2.6} />
    </svg>
  );
}
