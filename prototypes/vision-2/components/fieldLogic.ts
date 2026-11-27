/**
 * Pure rules for the five-node dialogue field. The canvas engine reads these;
 * nothing here touches the DOM.
 */

import type { FieldNodeKey } from "./copy";

export type RGB = readonly [number, number, number];

export interface FieldNodeDef {
  key: FieldNodeKey;
  /** Brand mark colour on the dark canvas. */
  c: RGB;
  /** The live caption while this node has the floor. */
  caption: string;
  /** The orb's accessible name. */
  label: string;
}

/**
 * Order matters: index is the reveal order, and it is the same order the page
 * copy introduces the participants. Speaker gold, show violet, fans teal,
 * beneficiary blue (moved off green 2026-09-04: too close to the fan teal),
 * sponsor coral (see data.ts for why coral).
 */
export const FIELD_NODES: FieldNodeDef[] = [
  { key: "speaker", c: [255, 204, 95], caption: "the speaker is talking", label: "Speakers" },
  { key: "show", c: [130, 107, 255], caption: "the show is asking", label: "Shows" },
  { key: "fans", c: [94, 234, 212], caption: "the fans are answering back", label: "Fans" },
  { key: "beneficiary", c: [71, 160, 255], caption: "the beneficiary is receiving", label: "Beneficiaries" },
  { key: "sponsor", c: [255, 138, 107], caption: "the sponsor is backing the room", label: "Sponsors" },
];

export const NODE_INDEX: Record<FieldNodeKey, number> = {
  speaker: 0,
  show: 1,
  fans: 2,
  beneficiary: 3,
  sponsor: 4,
};

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(u: number): number {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
}

/**
 * How lit node `i` should be at scroll progress `p`, where p is viewport
 * heights scrolled into the field section (0 = section top at viewport top).
 *
 * The field carries six scrolled steps: the hero (0), the pair (1), then one
 * step per joining node. The first two nodes are always on. Node i joins over
 * p in [i - 0.55, i + 0.05], which lands its arrival as step i's copy settles
 * on screen (the card for step k is on screen for p roughly in (k - 0.5, k + 0.5)).
 */
export function nodeOn(i: number, p: number): number {
  if (i < 2) return 1;
  return smoothstep((p - (i - 0.55)) / 0.6);
}

/**
 * How visible the orbs themselves are. Above the fold the field is only the
 * gold and violet aura; the two founding orbs fade in over p in [0.55, 1.15],
 * as the "two nodes" step arrives, so nothing is named before it is introduced.
 */
export function orbAlpha(p: number): number {
  return smoothstep((p - 0.55) / 0.6);
}

export function reveal(p: number): number[] {
  return FIELD_NODES.map((_, i) => nodeOn(i, p));
}

/** Brightness floor for an orb that is not the current step's subject. */
export const DIM = 0.5;

/**
 * Per-orb focus at scroll progress `p`: on the steps that introduce fans (2),
 * the beneficiary (3) and the sponsor (4), that orb is at 1 and every other
 * lit orb dims to DIM so the eye lands on the newcomer. The hero, the pair
 * step and the closing step light everything (Brian, 2026-09-02).
 */
export function focusAt(p: number): number[] {
  const step = Math.round(p);
  const single = step >= 2 && step <= 4;
  return FIELD_NODES.map((_, i) => (single && i !== step ? DIM : 1));
}

/**
 * The low-res field buffer: 1/8 of the canvas in each axis, floored so a tiny
 * viewport still gets a buffer with some structure.
 */
export function fieldBufferSize(W: number, H: number): { fw: number; fh: number } {
  return { fw: Math.max(60, Math.round(W / 8)), fh: Math.max(40, Math.round(H / 8)) };
}

/**
 * Particle count scales with area so a phone does not push a desktop budget
 * through a 6x smaller GPU. Bounded both ways.
 */
export function particleBudget(W: number, H: number): number {
  const area = W * H;
  return Math.round(Math.min(220, Math.max(70, area / 6000)));
}

/**
 * The eyebrow above a field step accumulates: by the fans step it carries the
 * speaker and show dots as well, and so on down the page (Ankit, 2026-09-04).
 * Dots follow FIELD_NODES order; the label joins every legend so far, except
 * the closing step, which keeps its own.
 */
export function cumulativeLegend(
  steps: readonly { nodes: readonly FieldNodeKey[]; legend: string }[],
  index: number,
): { nodes: FieldNodeKey[]; label: string } {
  const seen = new Set<FieldNodeKey>();
  for (const step of steps.slice(0, index + 1)) step.nodes.forEach((k) => seen.add(k));
  const nodes = FIELD_NODES.map((n) => n.key).filter((k) => seen.has(k));
  const last = steps[index];
  const complete = last.nodes.length === FIELD_NODES.length;
  const label = complete ? last.legend : steps.slice(0, index + 1).map((st) => st.legend).join(" · ");
  return { nodes, label };
}
