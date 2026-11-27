import type { ShowRef } from "./schema";

/** Ring radii as a fraction of the orbit plane's side: outer, middle, inner. Plates ride the outer one. */
export const ORBIT_RINGS = [0.5, 0.385, 0.27] as const;

/** Where the first plate starts, so none begins dead centre in front of the portrait. */
const PHASE = 0.35;

export type OrbitRider = { key: string; show: ShowRef; ring: number; left: string; top: string; delayMs: number };

/**
 * Up to `max` distinct shows evenly spaced on the hero's outer ring, as percentages of the orbit
 * plane. One ring and equal spacing: the whole plane turns, so plates keep their spacing forever and
 * never meet; the inner rings would carry plates across the portrait (they stay as drawn lines).
 * Pure, so the server draws the orbit and tests can pin it.
 */
export function orbitRiders(shows: ShowRef[], max = 8): OrbitRider[] {
  const distinct: ShowRef[] = [];
  for (const show of shows) if (!distinct.some((d) => d.name === show.name)) distinct.push(show);
  const picked = distinct.slice(0, max);
  const r = ORBIT_RINGS[0] * 100;

  return picked.map((show, i) => {
    const angle = PHASE + (2 * Math.PI * i) / picked.length;
    return {
      key: `${i}-${show.name}`,
      show,
      ring: 0,
      left: `${(50 + r * Math.cos(angle)).toFixed(2)}%`,
      top: `${(50 + r * Math.sin(angle)).toFixed(2)}%`,
      // After the rings have drawn in (about 0.9 s), one plate every 140 ms.
      delayMs: 900 + i * 140,
    };
  });
}
