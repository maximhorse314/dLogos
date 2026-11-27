/**
 * Copied verbatim from `prototypes/vision-2/components/vortexLogic.ts` (the app
 * tree does not import prototypes; see docs/tech-debt.md, "The discourse field
 * exists three times").
 *
 * Pure geometry for a node vortex. No DOM, no React: the layer reads these
 * per frame and writes transforms.
 *
 * Layout is a Fermat (sunflower) spiral: slot i sits at angle i x golden angle
 * and radius sqrt(i / n), which spreads n marks evenly over an annulus with no
 * two adjacent in angle. A vortex opens by sliding every mark from the node's
 * centre out to its slot while the whole field spins, inner marks faster than
 * outer ones.
 */

export type MarkKind = "speaker" | "show" | "fan" | "beneficiary" | "sponsor";

export type SponsorGlyph = "handshake" | "megaphone" | "building" | "tag";

export interface VortexMark {
  kind: MarkKind;
  name: string;
  /** Render-ready URL (already proxied where needed), or null for a glyph mark. */
  image: string | null;
  glyph?: SponsorGlyph;
}

export interface Slot {
  /** Radians. */
  angle: number;
  /** 0..1 radial position on the annulus. */
  rho: number;
  /** Per-slot size multiplier, so the field has depth rather than one size. */
  size: number;
}

export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Innermost slot radius in vortex units: clear of the node's listen ring. */
export const INNER = 0.58;
/** Outermost slot radius in vortex units. */
export const OUTER = 1.02;
/** Where a closed mark rests: at the node, invisible, about to spiral out. */
export const REST = 0.06;

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(u: number): number {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
}

export function spiralSlots(n: number): Slot[] {
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    // (i * 7) % 5 is a fixed pseudo-shuffle of five size steps: deterministic,
    // so server and client render the same field.
    const step = (i * 7) % 5;
    out.push({
      angle: i * GOLDEN_ANGLE,
      rho: Math.sqrt((i + 0.5) / n),
      size: 0.82 + 0.18 * (step / 4),
    });
  }
  return out;
}

export interface MarkFrame {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/**
 * Where mark `index` sits this frame, relative to the vortex centre.
 * @param p     open progress 0..1
 * @param spin  accumulated rotation, radians
 * @param t     time, seconds (breathing)
 * @param S     vortex unit, px (the outermost slot sits at OUTER * S)
 */
export function markFrame(slot: Slot, index: number, n: number, p: number, spin: number, t: number, S: number): MarkFrame {
  // Inner marks lead the opening by a beat, so the field spirals OUT from the
  // node as a wave rather than appearing at once.
  const lead = slot.rho * 0.25;
  const u = clamp01((p * 1.25 - lead) / 1.0);
  const eased = smoothstep(u);
  const slotRadius = INNER + (OUTER - INNER) * slot.rho;
  const breathe = 1 + 0.025 * Math.sin(t * 1.1 + index * 0.7);
  const r = S * (slotRadius * eased + REST * (1 - eased)) * breathe;
  // Differential rotation: inner slots turn ~1.7x, outer ~0.8x.
  const angle = slot.angle + spin * (1.75 - 0.95 * slot.rho);
  return {
    x: Math.cos(angle) * r,
    y: Math.sin(angle) * r,
    scale: (0.3 + 0.7 * eased) * slot.size,
    opacity: eased,
  };
}

/** Frame-rate independent exponential approach. */
export function lerpToward(current: number, target: number, dt: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

/** The vortex unit for a canvas of width W: a phone gets a tighter spiral. */
export function vortexUnit(W: number): number {
  return Math.min(150, Math.max(92, W * 0.105));
}
