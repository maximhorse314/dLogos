/**
 * Pure geometry for the chaos-to-order demo: where each scattered ask sits,
 * how it drifts, and how it spirals into the centre when the reader asks for
 * sense. Deterministic (a hash, never Math.random), so SSR and client agree.
 */

export interface ScatterSlot {
  /** 0..1 of the stage width and height. */
  x: number;
  y: number;
  /** Seconds, for the idle drift phase. */
  driftDur: number;
  driftDelay: number;
  /** Degrees. */
  tilt: number;
}

function hash(i: number, salt: number): number {
  // A small LCG-style scramble that returns 0..1 and is stable across runs.
  let h = (i + 1) * 2654435761 + salt * 40503;
  h = (h ^ (h >>> 15)) * 2246822519;
  h = (h ^ (h >>> 13)) * 3266489917;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * A blue-noise-ish scatter: golden-angle around the centre with radius
 * spread across the stage, jittered, so no two asks land on each other
 * and nothing sits dead centre where the button lives.
 */
export function scatterSlots(n: number): ScatterSlot[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out: ScatterSlot[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * golden + (hash(i, 1) - 0.5) * 0.22;
    const r = 0.32 + 0.6 * Math.sqrt((i + 0.5) / n);
    out.push({
      x: 0.5 + Math.cos(a) * r * 0.5,
      y: 0.5 + Math.sin(a) * r * 0.5,
      driftDur: 7 + hash(i, 2) * 6,
      driftDelay: -hash(i, 3) * 8,
      tilt: (hash(i, 4) - 0.5) * 8,
    });
  }
  return out;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeInOut(t: number): number {
  const u = clamp01(t);
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

export interface ConvergeFrame {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  rot: number;
}

/**
 * Where fragment `i` sits at convergence progress `p` (0 = scattered,
 * 1 = swallowed by the centre): it spirals inward, spinning faster as it
 * nears the middle, and fades in the last third. Stage coordinates 0..1.
 */
export function convergeFrame(slot: ScatterSlot, i: number, p: number): ConvergeFrame {
  const e = easeInOut(p);
  const dx = slot.x - 0.5;
  const dy = slot.y - 0.5;
  const r0 = Math.hypot(dx, dy);
  const a0 = Math.atan2(dy, dx);
  const r = r0 * (1 - e);
  const a = a0 + e * (2.2 + 0.4 * ((i * 7) % 5)) * (i % 2 ? -1 : 1);
  return {
    x: 0.5 + Math.cos(a) * r,
    y: 0.5 + Math.sin(a) * r,
    scale: 1 - 0.7 * e,
    opacity: 1 - clamp01((p - 0.62) / 0.3),
    rot: (a - a0) * 22,
  };
}

/** How long the convergence runs, seconds. */
export const CONVERGE_S = 1.35;
