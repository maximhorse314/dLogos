/**
 * The screenprint primitives the v3 card set is built from.
 *
 * `draw-shared.ts` holds the delphi register: paper, marks, CTA, footer, rich
 * text. This module holds the PRINT layer that sits over it — the moves the
 * approved art direction is made of, and nothing else:
 *
 *   grain          a fine monochrome noise over the whole card, the paper stock
 *   rays           a radiating line field, masked to an annulus
 *   dotfield       a regular halftone dot grid, for an ink block's texture
 *   bigNumeral     a display figure with its second pull a few pixels off
 *   plinth         an ink pedestal with a lit top edge, and its front rim
 *   wash           the card's own paper laid back over a busy field
 *   framedPhoto    a white-bordered print sitting on the paper with a shadow
 *   orgTile        a white tile carrying a beneficiary's logo, or its initials
 *   diagonalBlock  a full-bleed ink or gold field cut on a hard diagonal
 *
 * Everything here is TEXTURE OR FRAME: nothing decides copy, and nothing states
 * a figure. Colours come from the palette or from the two mark recipes, never
 * from a new value — the art direction's own rule was that the energy comes
 * from scale, crop, contrast and depth rather than from more colours.
 */

import type { CandidatePalette } from "./palette";
import { GOLD_FILL, GOLD_RING_STOPS } from "./palette";
import { drawEllipticalGradient, fillRoundedRect, hexToRgba, roundedRectPath } from "./draw-utils";
import { CTA_H, FOOTER_TOP, PAD_X, drawLine, measureOne, W, H } from "./draw-shared";
import { organizationInitials } from "@/lib/pledging/organizationLogo";
import { createScratchCanvas } from "./scratch";
import type { AnyImage } from "./draw-shared";

/**
 * PRINT GRAIN over the whole card.
 *
 * Drawn as a tiled ImageData rather than as thousands of rects: at 1200x630 a
 * per-pixel loop over a 160px tile is one small buffer, and the tile then
 * repeats through a pattern. Deterministic by default (a seeded LCG), because a
 * share image is regenerated on edit and a card whose noise reshuffles between
 * two otherwise identical renders is a diff nobody can review.
 */
let grainTile: { canvas: HTMLCanvasElement; alpha: number } | null = null;

export function drawGrain(ctx: CanvasRenderingContext2D, p: CandidatePalette, alpha = 0.055): void {
  const size = 160;
  if (!grainTile || grainTile.alpha !== alpha) {
    const tile = createScratchCanvas(size, size);
    if (!tile) return;
    const tctx = tile.getContext("2d");
    if (!tctx) return;
    const data = tctx.createImageData(size, size);
    let seed = 0x5eed1;
    for (let i = 0; i < size * size; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = seed % 256;
      const q = i * 4;
      data.data[q] = v;
      data.data[q + 1] = v;
      data.data[q + 2] = v;
      data.data[q + 3] = 255;
    }
    tctx.putImageData(data, 0, 0);
    grainTile = { canvas: tile, alpha };
  }
  const pattern = ctx.createPattern(grainTile.canvas, "repeat");
  if (!pattern) return;
  ctx.save();
  // Overlay keeps the paper's own colour and only disturbs its value, which is
  // what a grain is; multiply would darken the whole card.
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = p.theme === "dark" ? alpha * 0.75 : alpha;
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

export interface RayFieldArgs {
  /** The origin the lines radiate from, in card pixels. */
  cx: number;
  cy: number;
  color: string;
  /** Inner and outer radius of the annulus the field is visible inside. */
  inner: number;
  outer: number;
  /** Degrees between lines. */
  step?: number;
  alpha?: number;
}

/** A radiating line field, faded in and out across an annulus. */
export function drawRayField(ctx: CanvasRenderingContext2D, args: RayFieldArgs): void {
  const { cx, cy, color, inner, outer } = args;
  const step = args.step ?? 2.4;
  ctx.save();
  ctx.globalAlpha = args.alpha ?? 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  const fade = ctx.createRadialGradient(cx, cy, inner * 0.2, cx, cy, outer);
  fade.addColorStop(0, "rgba(0,0,0,0)");
  fade.addColorStop(0.22, "rgba(0,0,0,1)");
  fade.addColorStop(0.62, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  // Paint the rays onto a scratch surface so the annulus fade can be composited
  // as alpha; a canvas gradient cannot mask strokes in place.
  const scratch = createScratchCanvas(W, H);
  const sc = scratch?.getContext("2d");
  if (!scratch || !sc) {
    ctx.restore();
    return;
  }
  sc.strokeStyle = color;
  sc.lineWidth = 1.6;
  for (let a = 0; a < 360; a += step) {
    const r = (a * Math.PI) / 180;
    sc.beginPath();
    sc.moveTo(cx + Math.cos(r) * inner, cy + Math.sin(r) * inner);
    sc.lineTo(cx + Math.cos(r) * outer, cy + Math.sin(r) * outer);
    sc.stroke();
  }
  sc.globalCompositeOperation = "destination-in";
  sc.fillStyle = fade;
  sc.fillRect(0, 0, W, H);
  ctx.drawImage(scratch, 0, 0);
  ctx.restore();
}

/** Concentric engraved arcs, the explore hero's own motif at print weight. */
export function drawArcField(
  ctx: CanvasRenderingContext2D,
  args: { cx: number; cy: number; color: string; from: number; to: number; gap?: number; alpha?: number },
): void {
  const gap = args.gap ?? 47;
  ctx.save();
  ctx.globalAlpha = args.alpha ?? 1;
  ctx.strokeStyle = args.color;
  ctx.lineWidth = 1.2;
  for (let r = args.from; r <= args.to; r += gap) {
    ctx.beginPath();
    ctx.arc(args.cx, args.cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A regular halftone dot grid inside a rect. */
export function drawDotField(
  ctx: CanvasRenderingContext2D,
  args: { x: number; y: number; w: number; h: number; color: string; pitch?: number; radius?: number },
): void {
  const pitch = args.pitch ?? 13;
  const radius = args.radius ?? 1.35;
  ctx.save();
  ctx.beginPath();
  ctx.rect(args.x, args.y, args.w, args.h);
  ctx.clip();
  ctx.fillStyle = args.color;
  for (let y = args.y; y < args.y + args.h; y += pitch) {
    for (let x = args.x; x < args.x + args.w; x += pitch) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export interface BigNumeralArgs {
  text: string;
  x: number;
  /** The BASELINE, as every other text helper here takes. */
  baseline: number;
  size: number;
  color: string;
  /** The off-register second pull. */
  misColor: string;
  align?: "left" | "center";
  /** How far the second pull sits down and right. */
  offset?: number;
  letterSpacing?: number;
}

/**
 * A display figure printed twice: the off-register pull first, the true pull
 * over it. The misregistration is the art direction's signature and it is a few
 * pixels at 1200x630, so it survives a feed thumbnail as a slight colour fringe
 * rather than as a visible double.
 *
 * IT NEVER CLIPS. The caller states the size it wants and a `maxWidth`; the
 * numeral steps down until it fits, because the widest plausible value for one
 * of these figures ("$12,345", "12,486") is far wider than the fixture's and a
 * hero numeral that runs off its own card is the defect this set was reviewed
 * for.
 */
export function drawBigNumeral(ctx: CanvasRenderingContext2D, args: BigNumeralArgs & { maxWidth: number }): number {
  const tracking = args.letterSpacing ?? -0.045;
  let size = args.size;
  const spacingFor = (s: number) => s * tracking;
  while (size > 24) {
    const w = measureOne(ctx, args.text, { size, weight: 700, letterSpacing: spacingFor(size) });
    if (w <= args.maxWidth) break;
    size -= 2;
  }
  const offset = args.offset ?? Math.max(3, Math.round(size * 0.03));
  const opts = { size, weight: 700, align: args.align ?? ("left" as const), letterSpacing: spacingFor(size) };
  ctx.save();
  ctx.globalAlpha = 0.42;
  drawLine(ctx, args.text, args.x + offset, args.baseline + offset, { ...opts, color: args.misColor });
  ctx.restore();
  drawLine(ctx, args.text, args.x, args.baseline, { ...opts, color: args.color });
  return size;
}

/** The width `drawBigNumeral` will paint at, for laying out beside it. */
export function bigNumeralWidth(ctx: CanvasRenderingContext2D, text: string, size: number, letterSpacing = -0.045): number {
  return measureOne(ctx, text, { size, weight: 700, letterSpacing: size * letterSpacing });
}

/** The lit rule along a pedestal's top edge: the lip of the surface. */
const PLINTH_TOP_RULE = 3;

/** The pedestal's ink, shared by its body and its rim so the two cannot drift apart. */
function plinthFill(p: CandidatePalette): string {
  return p.theme === "dark" ? p.surface2 : p.ink;
}

/**
 * An ink pedestal. The top edge carries a paper-tinted rule so the block reads
 * as a lit surface rather than as a hole in the card, and the face takes a dot
 * field so it prints rather than fills.
 *
 * `contact` pools a shadow on the face where a figure meets the top edge. It is
 * CLIPPED to the plinth with its ellipse rising `rise` above that edge, so the
 * pool starts hard at the edge line instead of fading in somewhere down the
 * face. That is the point of it: the shadow IS the contact, and a contact that
 * begins below the edge is what read as a figure hovering over the block.
 *
 * It hangs from BELOW the lit top rule, not from the block's outer edge: the
 * rule is the lit lip of the surface and nothing pools on top of it.
 */
export function drawPlinth(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { x: number; y: number; w: number; h: number; contact?: { w: number; h: number; rise: number } },
): void {
  const { x, y, w, h, contact } = args;
  ctx.save();
  ctx.fillStyle = plinthFill(p);
  ctx.fillRect(x, y, w, h);
  drawDotField(ctx, { x, y, w, h, color: "rgba(251,246,240,0.09)", pitch: 13, radius: 1.35 });
  if (contact) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    drawEllipticalGradient(ctx, x + w / 2, y + PLINTH_TOP_RULE - contact.rise + contact.h / 2, contact.w / 2, contact.h / 2, [
      [0, "rgba(0,0,0,0.65)"],
      [0.72, "rgba(0,0,0,0)"],
    ]);
    ctx.restore();
  }
  ctx.fillStyle = "rgba(251,246,240,0.16)";
  ctx.fillRect(x, y, w, PLINTH_TOP_RULE);
  ctx.restore();
}

/**
 * THE PODIUM'S FRONT RIM: the lip of the pedestal's top surface, painted OVER
 * the figures standing on it.
 *
 * This thin strip is the entire seating mechanism on the podium card, and it
 * exists because both simpler answers failed review. A figure drawn wholly in
 * FRONT of the block keeps an unbroken outline and reads as floating before it;
 * a figure drawn BEHIND loses its base to the block and reads as cut off. The
 * rim is the third answer: the figure stands in front of the plinth BODY, and
 * only this strip crosses the very base of the ring, so the podium's own edge
 * line runs unbroken in front of the figure while almost none of it is lost.
 */
export function drawPlinthRim(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { x: number; y: number; w: number; h: number },
): void {
  const { x, y, w, h } = args;
  ctx.save();
  ctx.fillStyle = plinthFill(p);
  ctx.fillRect(x, y, w, h);
  // Brighter than the body's own top rule (0.16): at feed-thumbnail size this
  // line is the only thing that says "standing on" rather than "in front of".
  ctx.fillStyle = "rgba(251,246,240,0.30)";
  ctx.fillRect(x, y, w, PLINTH_TOP_RULE);
  ctx.restore();
}

/**
 * A white print with a border, sitting on the paper with a real shadow.
 *
 * IT DOES NOT TILT, and there is no knob to make it. The v3 set treated
 * portraits as tilted physical objects; the designer rejected that outright in
 * v5 ("Everything is structured straight, not tilted"), so depth here is the
 * shadow and the white border, and a caller cannot reintroduce the lean by
 * passing an angle. `x`/`y` are the OUTER top-left of the white frame.
 */
export function drawFramedPhoto(
  ctx: CanvasRenderingContext2D,
  args: { img: AnyImage; x: number; y: number; w: number; h: number; pad?: number; placeholder: string },
): void {
  const pad = args.pad ?? 12;
  ctx.save();
  ctx.translate(args.x + args.w / 2 + pad, args.y + args.h / 2 + pad);
  ctx.shadowColor = "rgba(37,22,51,0.32)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-args.w / 2 - pad, -args.h / 2 - pad, args.w + pad * 2, args.h + pad * 2);
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const img = args.img;
  if (img && (img.naturalWidth || img.width)) {
    ctx.drawImage(img, -args.w / 2, -args.h / 2, args.w, args.h);
  } else {
    ctx.fillStyle = args.placeholder;
    ctx.fillRect(-args.w / 2, -args.h / 2, args.w, args.h);
  }
  ctx.restore();
}

/**
 * A STACK ON A MODULAR SCALE: the two conversions a vertical rhythm needs.
 *
 * The approved compositions state their spacing as the GAP between one row's
 * box and the next, the way a stylesheet does. Canvas has no boxes — every
 * helper here takes a baseline — so a card that wants a stated rhythm has to
 * convert once, and doing it inline turns a five-step scale into five magic
 * baselines nobody can check against the design.
 *
 * The ratios are the browser's own for this face: a normal line box is ~1.16em
 * with the baseline ~0.87em down it, and a display numeral set at line-height
 * 0.8 keeps that baseline while its box closes at 0.8em.
 */
export const BASELINE_RATIO = 0.87;
const NORMAL_LINE_HEIGHT = 1.16;

/** The baseline of a line whose box starts at `top`. */
export function baselineFromTop(top: number, size: number): number {
  return top + size * BASELINE_RATIO;
}

/** Where a line's box closes, so the next row's gap can start from it. */
export function lineBoxBottom(baseline: number, size: number, lineHeight = NORMAL_LINE_HEIGHT): number {
  return baseline + size * (lineHeight - BASELINE_RATIO);
}

/** The same, for a display numeral drawn through `drawBigNumeral`. */
export function numeralBoxBottom(baseline: number, size: number): number {
  return baseline + size * (0.8 - 0.795);
}

/** The baseline of a display numeral whose box starts at `top`. */
export function numeralBaselineFromTop(top: number, size: number): number {
  return top + size * 0.795;
}

/**
 * THE DESIGN SYSTEM'S OWN DoubleRightArrow, drawn at print scale.
 *
 * The v3 set drew a hand-made double chevron between a person and a show. v4
 * replaced every one of them with the atom the app already ships
 * (`components/ui/atoms/blinker-arrow`): the same 24-box, the same path, the
 * same 1.5 stroke with round caps and joins, and the same four-stop gold ramp
 * ending in white — so the mark between a pair reads identically on a card and
 * on a page.
 *
 * WHY THIS IS NOT `drawBlinker`. That helper is the production register's
 * chevron and eight shipped families draw it (`draw-nomination`, `-generic`,
 * `-invitation`, `-outcome`, `-voices`, `-question`, `-catalyst`, `-milestone`).
 * It is built from lucide ChevronRight in flat gold ink, which is a different
 * mark; changing it would restyle every default card this set is not allowed to
 * touch. So the print layer gets its own, and the two live side by side on
 * purpose.
 *
 * `direction: "down"` is the SAME glyph turned a quarter turn, and the artwork
 * states it as a pre-rotated path with the ramp turned vertical rather than as a
 * canvas rotation — which is what keeps the round caps landing on the pixel grid
 * the same way in both orientations.
 */
const SYSTEM_ARROW_STOPS = [
  { offset: 0, color: "#947845" },
  { offset: 0.4, color: "#ffcc5f" },
  { offset: 0.7, color: "#e0c995" },
  { offset: 0.9, color: "#ffffff" },
] as const;

export function drawSystemArrow(
  ctx: CanvasRenderingContext2D,
  args: { cx: number; cy: number; size: number; direction?: "right" | "down" },
): void {
  const { cx, cy, size } = args;
  const down = args.direction === "down";
  const s = size / 24;
  // The atom's own gradient runs 3.033 -> 20.567 in the 24-box, along the axis
  // the arrow points.
  const from = 3.033 * s;
  const to = 20.567 * s;
  const left = cx - size / 2;
  const top = cy - size / 2;
  const grad = down
    ? ctx.createLinearGradient(cx, top + from, cx, top + to)
    : ctx.createLinearGradient(left + from, cy, left + to, cy);
  for (const stop of SYSTEM_ARROW_STOPS) grad.addColorStop(stop.offset, stop.color);

  ctx.save();
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1.5 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (down) {
    // m7 6 5 5 5-5 m-10 7 5 5 5-5
    ctx.moveTo(left + 7 * s, top + 6 * s);
    ctx.lineTo(left + 12 * s, top + 11 * s);
    ctx.lineTo(left + 17 * s, top + 6 * s);
    ctx.moveTo(left + 7 * s, top + 13 * s);
    ctx.lineTo(left + 12 * s, top + 18 * s);
    ctx.lineTo(left + 17 * s, top + 13 * s);
  } else {
    // m6 17 5-5-5-5 m7 10 5-5-5-5
    ctx.moveTo(left + 6 * s, top + 17 * s);
    ctx.lineTo(left + 11 * s, top + 12 * s);
    ctx.lineTo(left + 6 * s, top + 7 * s);
    ctx.moveTo(left + 13 * s, top + 17 * s);
    ctx.lineTo(left + 18 * s, top + 12 * s);
    ctx.lineTo(left + 13 * s, top + 7 * s);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * A beneficiary's logo on a white tile.
 *
 * WHITE ON PURPOSE, in both themes: an every.org logo is artwork drawn for a
 * white ground and a charity's mark is not ours to recolour. A missing logo
 * draws `organizationInitials` — the same fallback the fan-facing beneficiary
 * card uses — and never another entity's picture.
 */
export function drawOrgTile(
  ctx: CanvasRenderingContext2D,
  args: { img: AnyImage; name: string; x: number; y: number; size: number },
): void {
  const { x, y, size } = args;
  ctx.save();
  ctx.shadowColor = "rgba(37,22,51,0.20)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 12;
  fillRoundedRect(ctx, x, y, size, size, Math.round(size * 0.2), "#ffffff");
  ctx.restore();
  const inset = Math.round(size * 0.115);
  const inner = size - inset * 2;
  const img = args.img;
  if (img && (img.naturalWidth || img.width)) {
    ctx.save();
    roundedRectPath(ctx, x + inset, y + inset, inner, inner, Math.round(inner * 0.14));
    ctx.clip();
    // CONTAIN, not cover: a charity's mark cropped to fill a square is a
    // different mark. Letterboxing inside the white tile is invisible.
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    const scale = Math.min(inner / nw, inner / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    ctx.drawImage(img, x + inset + (inner - dw) / 2, y + inset + (inner - dh) / 2, dw, dh);
    ctx.restore();
  } else {
    drawLine(ctx, organizationInitials(args.name), x + size / 2, y + size / 2 + size * 0.15, {
      size: Math.round(size * 0.4),
      weight: 700,
      color: "#251633",
      align: "center",
    });
  }
}

/**
 * A full-bleed field cut on a hard diagonal, from the left edge.
 *
 * `topX` and `bottomX` are where the cut meets the top and bottom edges, so the
 * lean is stated rather than derived from an angle nobody can picture.
 */
export function diagonalBlockPath(ctx: CanvasRenderingContext2D, topX: number, bottomX: number): void {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(topX, 0);
  ctx.lineTo(bottomX, H);
  ctx.lineTo(0, H);
  ctx.closePath();
}

export function drawDiagonalBlock(
  ctx: CanvasRenderingContext2D,
  args: { topX: number; bottomX: number; fill: string | CanvasGradient; dotColor?: string },
): void {
  ctx.save();
  diagonalBlockPath(ctx, args.topX, args.bottomX);
  ctx.clip();
  ctx.fillStyle = args.fill;
  ctx.fillRect(0, 0, W, H);
  if (args.dotColor) drawDotField(ctx, { x: 0, y: 0, w: Math.max(args.topX, args.bottomX), h: H, color: args.dotColor });
  ctx.restore();
}

/** The gold pill the mockup chips its counts into. Returns its width. */
export function drawGoldChip(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { label: string; x: number; y: number; size?: number; align?: "left" | "center" },
): number {
  const size = args.size ?? 21;
  const height = Math.round(size * 1.9);
  const padX = Math.round(size * 0.86);
  const w = Math.round(measureOne(ctx, args.label, { size, weight: 600 }) + padX * 2);
  const left = args.align === "center" ? args.x - w / 2 : args.x;
  ctx.save();
  ctx.shadowColor = "rgba(148,120,69,0.30)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  fillRoundedRect(ctx, left, args.y, w, height, height / 2, GOLD_FILL);
  ctx.restore();
  drawLine(ctx, args.label, left + w / 2, args.y + height / 2 + size * 0.36, {
    size,
    weight: 600,
    color: "#251633",
    align: "center",
  });
  return w;
}

/** The gold gradient as a fill over a box, for a pill or a rule. */
export function goldGradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): CanvasGradient {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, GOLD_RING_STOPS[0]);
  g.addColorStop(0.52, GOLD_RING_STOPS[1]);
  g.addColorStop(1, GOLD_RING_STOPS[2]);
  return g;
}

/** An object shadow under whatever the callback paints. */
export function withObjectShadow(ctx: CanvasRenderingContext2D, draw: () => void): void {
  ctx.save();
  ctx.shadowColor = "rgba(37,22,51,0.30)";
  ctx.shadowBlur = 52;
  ctx.shadowOffsetY = 26;
  draw();
  ctx.restore();
}

/**
 * A TIGHT shadow directly under an object RESTING on a surface.
 *
 * `withObjectShadow` puts 52px of blur 26px below the mark, which is the right
 * cue for a print lying on the card and the wrong one for a figure standing on
 * a pedestal: a soft blob displaced that far reads as distance from whatever is
 * underneath. This one hugs, so the object and its shadow share a ground.
 */
export function withGroundedShadow(ctx: CanvasRenderingContext2D, draw: () => void): void {
  ctx.save();
  ctx.shadowColor = "rgba(37,22,51,0.32)";
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 10;
  draw();
  ctx.restore();
}

/**
 * A CLEARING WASH: the card's own paper laid back over a busy field, so type
 * printed on it has clean ground.
 *
 * Both callers set small type over a duotone portrait, where the pull's dither
 * is dense enough at the edges to swallow a 20px line. Haloing the glyphs was
 * not enough — the ink is thin and the dust sits at the same value — so the
 * GROUND is cleared instead. Solid paper at the middle and gone by the edge, so
 * the wash has no boundary of its own for the eye to find.
 *
 * `color` is the card's paper. It fades to the same colour at zero alpha rather
 * than to `transparent`, which is transparent BLACK and would grey the ramp.
 */
function drawRadialWash(
  ctx: CanvasRenderingContext2D,
  args: { cx: number; cy: number; rx: number; ry: number; color: string; solid?: number },
): void {
  const solid = args.solid ?? 0.45;
  drawEllipticalGradient(ctx, args.cx, args.cy, args.rx, args.ry, [
    [0, args.color],
    [solid, args.color],
    [1, hexToRgba(args.color, 0)],
  ]);
}

/**
 * The wash the footer's right end needs on the two cards whose portrait bleeds
 * into it: the tally's gold pull and the board's violet one both run their
 * dither straight through where `dlogos.xyz` sits. Centred a few pixels above
 * the site label's baseline and wide enough that its own edge falls off the
 * card, so the label reads on paper while the pull still reaches the corner.
 */
export function drawSiteLabelWash(ctx: CanvasRenderingContext2D, p: CandidatePalette): void {
  drawRadialWash(ctx, { cx: W - PAD_X - 44, cy: FOOTER_TOP + CTA_H / 2 + 2, rx: 140, ry: 70, color: p.paper });
}

/** The same wash as a band, fading along x from the `x` edge. */
export function drawEdgeWash(
  ctx: CanvasRenderingContext2D,
  args: { x: number; y: number; w: number; h: number; color: string; solid?: number },
): void {
  const solid = args.solid ?? 0.45;
  ctx.save();
  const grad = ctx.createLinearGradient(args.x, 0, args.x + args.w, 0);
  grad.addColorStop(0, args.color);
  grad.addColorStop(solid, args.color);
  grad.addColorStop(1, hexToRgba(args.color, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(args.x, args.y, args.w, args.h);
  ctx.restore();
}

/**
 * One line that is ALLOWED TO SHRINK and then to be cut, rather than squeezed.
 *
 * `drawLine`'s `maxWidth` forwards to `fillText`, which SCALES the glyphs
 * horizontally to fit — a name set that way reads as a condensed typeface
 * nobody chose. Here the size steps down first, and only a name still too long
 * at the floor is ellipsized. Returns the width painted.
 */
export function drawFittedLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  opts: {
    size: number;
    minSize?: number;
    weight: number;
    color: string;
    maxWidth: number;
    align?: "left" | "center" | "right";
    letterSpacing?: number;
  },
): number {
  const min = opts.minSize ?? Math.max(12, Math.round(opts.size * 0.6));
  let size = opts.size;
  const spacing = opts.letterSpacing ?? 0;
  while (size > min && measureOne(ctx, text, { size, weight: opts.weight, letterSpacing: spacing }) > opts.maxWidth) size -= 1;
  let label = text;
  if (measureOne(ctx, label, { size, weight: opts.weight, letterSpacing: spacing }) > opts.maxWidth) {
    while (label.length > 1 && measureOne(ctx, `${label}…`, { size, weight: opts.weight, letterSpacing: spacing }) > opts.maxWidth) {
      label = label.slice(0, -1);
    }
    label = `${label}…`;
  }
  return drawLine(ctx, label, x, baseline, {
    size,
    weight: opts.weight,
    color: opts.color,
    align: opts.align ?? "left",
    letterSpacing: spacing,
  });
}
