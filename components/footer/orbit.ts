/**
 * Geometry for the footer's constellation: speakers and shows riding tilted
 * elliptical orbits around the dLogos wordmark, in a 640 x 440 design box that the
 * component scales as one. Pure, so the layout is testable without a browser.
 *
 * An orbit is drawn as a flattened ellipse, which reads as a ring seen at an
 * angle: a rider at the bottom of its ellipse is at the FRONT (nearest, drawn
 * largest and brightest), one at the top is at the BACK.
 */
export const SKY = {
  w: 640,
  h: 440,
  cx: 320,
  cy: 220,
  /** The plane of the orbits, tilted so the system rises to the right. */
  tiltDeg: -8,
} as const;

const TILT = (SKY.tiltDeg * Math.PI) / 180;

export interface Orbit {
  rx: number;
  ry: number;
  /** Seconds per turn. Outer orbits turn slower. */
  period: number;
}

export const ORBITS: readonly Orbit[] = [
  { rx: 136, ry: 66, period: 120 },
  { rx: 206, ry: 94, period: 170 },
  { rx: 276, ry: 126, period: 240 },
];

export type RiderKind = "face" | "show";

export interface Rider {
  orbit: number;
  /** Starting angle in degrees. 90 is the front of the orbit. */
  phase: number;
  /** Diameter in design units, before depth scaling. */
  d: number;
  kind: RiderKind;
}

/** Seven people, seven shows, evenly spaced on each orbit so no two on one orbit ever touch. */
export const RIDERS: readonly Rider[] = [
  { orbit: 0, phase: 0, d: 48, kind: "face" },
  { orbit: 0, phase: 120, d: 45, kind: "show" },
  { orbit: 0, phase: 240, d: 42, kind: "face" },
  { orbit: 1, phase: 36, d: 64, kind: "show" },
  { orbit: 1, phase: 108, d: 60, kind: "face" },
  { orbit: 1, phase: 180, d: 56, kind: "show" },
  { orbit: 1, phase: 252, d: 58, kind: "face" },
  { orbit: 1, phase: 324, d: 52, kind: "show" },
  { orbit: 2, phase: 0, d: 74, kind: "face" },
  { orbit: 2, phase: 60, d: 66, kind: "show" },
  { orbit: 2, phase: 120, d: 70, kind: "face" },
  { orbit: 2, phase: 180, d: 62, kind: "show" },
  { orbit: 2, phase: 240, d: 64, kind: "face" },
  { orbit: 2, phase: 300, d: 60, kind: "show" },
];

export const DEPTH_SCALE = { back: 0.8, front: 1.1 } as const;
export const DEPTH_OPACITY = { back: 0.5, front: 1 } as const;

/** 1 at the front of an orbit, 0 at the back. */
export function depthAt(angle: number): number {
  return (Math.sin(angle) + 1) / 2;
}

export function scaleAt(depth: number): number {
  return DEPTH_SCALE.back + (DEPTH_SCALE.front - DEPTH_SCALE.back) * depth;
}

export function opacityAt(depth: number): number {
  return DEPTH_OPACITY.back + (DEPTH_OPACITY.front - DEPTH_OPACITY.back) * depth;
}

/** Where a rider sits, in design units, at a given angle on its orbit. */
export function riderPoint(orbit: Orbit, angle: number): { x: number; y: number; depth: number } {
  const ex = orbit.rx * Math.cos(angle);
  const ey = orbit.ry * Math.sin(angle);
  const c = Math.cos(TILT);
  const s = Math.sin(TILT);
  return { x: SKY.cx + ex * c - ey * s, y: SKY.cy + ex * s + ey * c, depth: depthAt(angle) };
}

export function radiansPerSecond(orbit: Orbit): number {
  return (2 * Math.PI) / orbit.period;
}

export function phaseRadians(rider: Rider): number {
  return (rider.phase * Math.PI) / 180;
}
