/**
 * Canvas Share candidates — the delphi primitives every candidate draws with.
 *
 * Paper + arcs + wordmark, the three MARKS (gold-ring circle for a person,
 * violet plate for a show, teal hex for a fan), the BlinkerArrow glyph, the CTA
 * button, chips, and rich (tone-segmented) text. Nothing here decides copy or
 * counts: `copy.ts` does, and `layout.ts` measures. Every image is optional and
 * every mark degrades to initials, so a dead photo never leaves a hole.
 */

import { drawImageCover, roundedRectPath, fillRoundedRect } from "./draw-utils";
import type { CandidatePalette, CtaAlign, CtaStyle } from "./palette";
import { GOLD_RING_STOPS, VIOLET_PLATE_STOPS, HEX_RING_STOPS, HEX_CORE_STOPS, HEX_INITIALS_INK, GOLD_TEXT_MIN_SIZE, CTA_PILL_STOPS, ctaColors } from "./palette";
import { fitSiteLabel, hexChipLabel, initialsOf, resolveCta, resolveSiteLabel, siteLabelFor } from "./copy";
import type { CopySegment, SegmentTone } from "./copy";
import type { CardCta } from "./types";
import { wrapSegments, fitFontSize, fitCtaLabel, ellipsizeNameKeepTail, type Measure, type FontSpec, type RichLine } from "./layout";

export const W = 1200;
export const H = 630;
/** Left/right content inset. */
export const PAD_X = 72;
/** Top inset (the wordmark row). */
export const PAD_TOP = 56;
/** Bottom inset (the footer row's baseline sits above this). */
export const PAD_BOTTOM = 56;
export const CONTENT_W = W - PAD_X * 2;

export type AnyImage = HTMLImageElement | null | undefined;

// ─── Fonts ────────────────────────────────────────────────────────────────

const FAMILY = "\"Author\", \"Iowan Old Style\", Georgia, serif";

/**
 * Weights off the hundreds (the 2026-10 cards set 460 and 540) exist only in
 * Author's variable font, loaded as "AuthorVar" (render.ts). Where that face is
 * missing the stack falls through to the static Author faces, nearest weight.
 */
const VAR_FAMILY = "\"AuthorVar\", ";

export function fontOf(size: number, weight: number): string {
  return `${weight} ${size}px ${weight % 100 === 0 ? "" : VAR_FAMILY}${FAMILY}`;
}

type SpacedContext = CanvasRenderingContext2D & { letterSpacing?: string };

/**
 * A `Measure` for `layout.ts` bound to this context. `letterSpacing` (px) is
 * applied while measuring so a tracked headline lays out with the same widths
 * it is painted with; the property is ignored where a browser lacks it.
 */
export function measureWith(ctx: CanvasRenderingContext2D, letterSpacing = 0): Measure {
  return (text, font) => {
    ctx.save();
    ctx.font = fontOf(font.size, font.weight);
    (ctx as SpacedContext).letterSpacing = `${letterSpacing}px`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  };
}

/**
 * One measurement, optionally WITH tracking.
 *
 * A headline is painted with `letterSpacing`, so it has to be measured with it
 * too: measuring untracked and painting tracked is how a numeral that fits on
 * the ruler runs off the card.
 */
export function measureOne(ctx: CanvasRenderingContext2D, text: string, font: FontSpec & { letterSpacing?: number }): number {
  return measureWith(ctx, font.letterSpacing ?? 0)(text, font);
}

// ─── Paper ────────────────────────────────────────────────────────────────

/**
 * The paper: flat --paper, the explore hero's concentric arcs (gold ink, low
 * alpha) at the top right, and a faint accent wash at the bottom left so the
 * flat field has one warm and one cool corner. Texture, never content.
 */
export function drawPaper(ctx: CanvasRenderingContext2D, p: CandidatePalette, background?: AnyImage): void {
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, W, H);

  // An admin-supplied background photo sits UNDER a paper scrim, so the ink
  // keeps its contrast (the scrim is what makes AA measurable on any photo).
  if (background && (background.naturalWidth || background.width)) {
    drawImageCover(ctx, background, 0, 0, W, H, "center");
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Accent wash, bottom-left.
  const wash = ctx.createRadialGradient(140, H + 40, 0, 140, H + 40, 560);
  wash.addColorStop(0, p.theme === "dark" ? "rgba(130, 107, 255, 0.16)" : "rgba(130, 107, 255, 0.10)");
  wash.addColorStop(1, "rgba(130, 107, 255, 0)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);

  // ArcPattern: rings [110..350] step 48 in a 480 box, centred at (380, 80),
  // which the hero places at top -60 / right -80. Same geometry, scaled to sit
  // in the card's top-right corner.
  ctx.save();
  ctx.strokeStyle = p.goldInk;
  ctx.globalAlpha = p.theme === "dark" ? 0.2 : 0.14;
  ctx.lineWidth = 1.25;
  const cx = W - 60;
  const cy = -30;
  for (const r of [110, 158, 206, 254, 302, 350, 398]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** A hairline rule. */
export function drawRule(ctx: CanvasRenderingContext2D, p: CandidatePalette, x1: number, x2: number, y: number): void {
  ctx.save();
  ctx.strokeStyle = p.hairlineStrong;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y + 0.5);
  ctx.lineTo(x2, y + 0.5);
  ctx.stroke();
  ctx.restore();
}

// ─── Wordmark ─────────────────────────────────────────────────────────────

/** The full "dLogos" lockup (mark + wordmark) at `height`, top-left anchored. Returns width. */
export function drawWordmark(ctx: CanvasRenderingContext2D, img: AnyImage, x: number, y: number, height: number): number {
  if (!img) return 0;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return 0;
  const w = (iw / ih) * height;
  ctx.drawImage(img, x, y, w, height);
  return w;
}

// ─── Text ─────────────────────────────────────────────────────────────────

export function toneColor(p: CandidatePalette, tone: SegmentTone): string {
  switch (tone) {
    case "person":
      return p.nameInk;
    case "show":
      return p.accentStrong;
    case "muted":
      return p.mutedText;
    // Money is gold in TYPE (the pledge families' rule): the same gold a
    // person's name wears on that card, so a figure and a name agree.
    case "money":
      return p.nameInk;
    case "cause":
      return p.causeInk;
    default:
      return p.ink;
  }
}

export interface RichTextOptions {
  x: number;
  /** Baseline of the FIRST line. */
  y: number;
  maxWidth: number;
  maxLines: number;
  maxSize: number;
  minSize: number;
  weight: number;
  /** Line height as a multiple of the font size. */
  lineHeight?: number;
  letterSpacing?: number;
  align?: "left" | "center" | "right";
  /** "top": `y` is the first baseline (default). "bottom": `y` is the LAST baseline, so a block grows upward. */
  anchor?: "top" | "bottom";
}

export interface RichTextResult {
  size: number;
  lines: RichLine[];
  /** Baseline of the last line drawn. */
  lastBaseline: number;
  /** Total height from the first line's ascent-ish top to the last baseline. */
  height: number;
  truncated: boolean;
}

/**
 * Draw tone-segmented copy, shrinking the size until it fits `maxLines`, then
 * ellipsizing at `minSize`. Returns what was drawn so callers can stack below.
 */
export function drawRichText(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  segments: CopySegment[],
  opts: RichTextOptions,
): RichTextResult {
  const measure = measureWith(ctx, opts.letterSpacing ?? 0);
  const size = fitFontSize(segments, measure, {
    maxWidth: opts.maxWidth,
    maxLines: opts.maxLines,
    maxSize: opts.maxSize,
    minSize: opts.minSize,
    weight: opts.weight,
  });
  const font: FontSpec = { size, weight: opts.weight };
  const { lines, truncated } = wrapSegments(segments, measure, { maxWidth: opts.maxWidth, maxLines: opts.maxLines, font });
  const lh = Math.round(size * (opts.lineHeight ?? 1.08));

  ctx.save();
  ctx.font = fontOf(size, opts.weight);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  (ctx as SpacedContext).letterSpacing = `${opts.letterSpacing ?? 0}px`;
  // Gold is AA-large only: when the FITTED size lands below the floor, the
  // person tone paints in ink instead (names keep gold at headline sizes; a
  // line that had to shrink is body text). Layout is unaffected — same font.
  const paintTone = (tone: SegmentTone): SegmentTone =>
    (tone === "person" || tone === "money") && size < GOLD_TEXT_MIN_SIZE ? "ink" : tone;
  const firstBaseline = opts.anchor === "bottom" ? opts.y - lh * (lines.length - 1) : opts.y;
  let baseline = firstBaseline;
  for (const line of lines) {
    const startX =
      opts.align === "center" ? opts.x + (opts.maxWidth - line.width) / 2 : opts.align === "right" ? opts.x + opts.maxWidth - line.width : opts.x;
    for (const tok of line.tokens) {
      ctx.fillStyle = toneColor(p, paintTone(tok.tone));
      ctx.fillText(tok.text, startX + tok.x, baseline);
    }
    baseline += lh;
  }
  ctx.restore();

  const lastBaseline = firstBaseline + lh * (lines.length - 1);
  return { size, lines, lastBaseline, height: lh * (lines.length - 1) + size, truncated };
}

/**
 * The leader line beside a top-3 row: "{name} leads with 1,186 votes". The
 * NAME is ellipsized to whatever the fact leaves it; the fact is never cut,
 * because a sentence that names the person and loses the number says nothing.
 * `tone` inks the name as a person or a show.
 */
export function drawLeaderLine(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  line: { name: string; tail: string },
  tone: Extract<SegmentTone, "person" | "show">,
  x: number,
  baseline: number,
  maxWidth: number,
): void {
  const font: FontSpec = { size: 24, weight: 500 };
  const { name, tail } = ellipsizeNameKeepTail(line.name, line.tail, measureWith(ctx), font, maxWidth);
  const nameW = drawLine(ctx, name, x, baseline, { size: font.size, weight: font.weight, color: toneColor(p, tone) });
  drawLine(ctx, tail, x + nameW, baseline, { size: font.size, weight: font.weight, color: p.ink });
}

/** One line of plain text. Returns its width. */
export function drawLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { size: number; weight: number; color: string; align?: CanvasTextAlign; letterSpacing?: number; maxWidth?: number },
): number {
  ctx.save();
  ctx.font = fontOf(opts.size, opts.weight);
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? "left";
  ctx.textBaseline = "alphabetic";
  (ctx as SpacedContext).letterSpacing = `${opts.letterSpacing ?? 0}px`;
  ctx.fillText(text, x, y, opts.maxWidth);
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

// ─── Marks ────────────────────────────────────────────────────────────────

function ringWidthFor(r: number): number {
  // 6px at r≈115 (the shipped default), scaling with the mark, floor 4.
  return Math.max(4, Math.round(r * 0.052));
}
function spacerWidthFor(r: number): number {
  return Math.max(3, Math.round(r * 0.035));
}

/** Ring + spacer outside a mark of photo radius `r`: the outer edge is `r + markOuterPad(r)`. */
export function markOuterPad(r: number): number {
  return ringWidthFor(r) + spacerWidthFor(r);
}

/**
 * THE INVERSES, because the approved artwork specifies marks by their OUTER
 * size and these draw helpers take the inner one.
 *
 * A design saying "the plate and the ring are both 166" means the outer edges
 * measure 166; `drawPersonCircle` takes the photo radius and `drawShowPlate` the
 * artwork edge, each adding a ring and a spacer outside it. The pad is not a
 * clean ratio — it rounds and has floors — so these settle by stepping rather
 * than dividing, and a caller can write the number the design states instead of
 * a pre-divided constant nobody can check against the artwork.
 */
export function personRadiusForOuter(outer: number): number {
  let r = Math.max(1, Math.round(outer / 2.174));
  while (r > 1 && 2 * (r + markOuterPad(r)) > outer) r -= 1;
  while (2 * (r + 1 + markOuterPad(r + 1)) <= outer) r += 1;
  return r;
}

export function plateSizeForOuter(outer: number): number {
  let s = Math.max(1, Math.round(outer / 1.087));
  while (s > 1 && s + 2 * markOuterPad(s / 2) > outer) s -= 1;
  while (s + 1 + 2 * markOuterPad((s + 1) / 2) <= outer) s += 1;
  return s;
}

function initialsFont(size: number): { size: number; weight: number } {
  return { size: Math.round(size * 0.36), weight: 600 };
}

/**
 * A PERSON: gold gradient ring, paper spacer, the photo cover-fit (top-centre so
 * a portrait keeps its face), or initials on --placeholder when there is no photo.
 * `r` is the photo radius; the ring adds spacer + ring outside it.
 */
export function drawPersonCircle(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: AnyImage,
  name: string,
  cx: number,
  cy: number,
  r: number,
): void {
  const ring = ringWidthFor(r);
  const spacer = spacerWidthFor(r);
  const outerR = r + spacer + ring;

  const grad = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
  grad.addColorStop(0, GOLD_RING_STOPS[0]);
  grad.addColorStop(0.5, GOLD_RING_STOPS[1]);
  grad.addColorStop(1, GOLD_RING_STOPS[2]);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r + spacer, 0, Math.PI * 2);
  ctx.fillStyle = p.paper;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (img && (img.naturalWidth || img.width)) {
    drawImageCover(ctx, img, cx - r, cy - r, r * 2, r * 2, "top center");
  } else {
    ctx.fillStyle = p.placeholder;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    const f = initialsFont(r * 2);
    drawLine(ctx, initialsOf(name), cx, cy + f.size * 0.36, { size: f.size, weight: f.weight, color: p.goldInk, align: "center" });
  }
  ctx.restore();
}

/**
 * A SHOW: violet gradient plate (135deg #a78bfa → #7c3aed → #6d28d9), paper
 * spacer, the artwork cover-fit inside a rounded square; initials on
 * --placeholder in the violet ink when there is no artwork. `size` is the artwork
 * edge; the plate adds spacer + ring outside it.
 */
export function drawShowPlate(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: AnyImage,
  name: string,
  x: number,
  y: number,
  size: number,
): void {
  const r = size / 2;
  const ring = ringWidthFor(r);
  const spacer = spacerWidthFor(r);
  const pad = ring + spacer;
  const corner = Math.max(10, Math.round(size * 0.11));

  const grad = ctx.createLinearGradient(x - pad, y - pad, x + size + pad, y + size + pad);
  grad.addColorStop(0, VIOLET_PLATE_STOPS[0]);
  grad.addColorStop(0.5, VIOLET_PLATE_STOPS[1]);
  grad.addColorStop(1, VIOLET_PLATE_STOPS[2]);

  fillRoundedRect(ctx, x - pad, y - pad, size + pad * 2, size + pad * 2, corner + pad, grad);
  fillRoundedRect(ctx, x - spacer, y - spacer, size + spacer * 2, size + spacer * 2, corner + spacer, p.paper);

  ctx.save();
  roundedRectPath(ctx, x, y, size, size, corner);
  ctx.clip();
  if (img && (img.naturalWidth || img.width)) {
    drawImageCover(ctx, img, x, y, size, size, "center");
  } else {
    ctx.fillStyle = p.placeholder;
    ctx.fillRect(x, y, size, size);
    const f = initialsFont(size);
    drawLine(ctx, initialsOf(name), x + size / 2, y + size / 2 + f.size * 0.36, {
      size: f.size,
      weight: f.weight,
      color: p.accentStrong,
      align: "center",
    });
  }
  ctx.restore();
}

// ─── Fan hexes: the HexagonFanStack molecule's geometry, on canvas ────────
//
// Copied from components/ui/molecules/HexagonFanStack/HexagonFanStack.tsx
// (uncommitted on the main checkout; per Ankit THE default treatment for every
// fan/voter/backer stack app-wide). Converge on the molecule's exported
// constants when it lands on develop — docs/tech-debt.md. The sharp clip
// polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%) at 50x57
// proportions replaces the old rounded HexagonVoterAvatar path; three layers
// per hex: a MAT in the surface colour behind the stack (the "white space"
// the previous hex's edge disappears into), the teal ring, the image/initials
// core. Teal is FANS only (gold is pledge money): the ring never recolours.

export const HEX_HEIGHT_RATIO = 57 / 50;
export const HEX_OVERLAP_RATIO = 14 / 50;
const HEX_MAT_RATIO = 3 / 50;
const HEX_RING_RATIO = 6 / 50;

/** The molecule's sharp hex at (x, y) top-left, `w` wide, `h` tall. */
function sharpHexPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y);
  ctx.lineTo(x + w, y + h * 0.25);
  ctx.lineTo(x + w, y + h * 0.75);
  ctx.lineTo(x + w / 2, y + h);
  ctx.lineTo(x, y + h * 0.75);
  ctx.lineTo(x, y + h * 0.25);
  ctx.closePath();
}

/**
 * A CSS `linear-gradient(angleDeg, ...)` over the box, per the CSS spec's
 * gradient-line (0deg points up, angles run clockwise; canvas y runs down).
 */
function cssAngleGradient(
  ctx: CanvasRenderingContext2D,
  angleDeg: number,
  x: number,
  y: number,
  w: number,
  h: number,
  stops: ReadonlyArray<{ offset: number; color: string }>,
): CanvasGradient {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = ctx.createLinearGradient(cx - (dx * len) / 2, cy - (dy * len) / 2, cx + (dx * len) / 2, cy + (dy * len) / 2);
  for (const s of stops) g.addColorStop(s.offset, s.color);
  return g;
}

/**
 * The surface colour under (x, y), read off the canvas BEFORE the stack paints
 * (the paper carries a wash gradient, so a flat --paper mat would read as a
 * stray cream outline where the wash tints it — the molecule's own
 * `--fan-stack-gap` rule). Null when the canvas cannot be read.
 */
export function sampleCanvasColor(ctx: CanvasRenderingContext2D, x: number, y: number): string | null {
  try {
    const d = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    return `rgb(${d[0]}, ${d[1]}, ${d[2]})`;
  } catch {
    return null;
  }
}

interface FanHexOptions {
  /** The surface behind the hex; defaults to --paper. A stack samples the render. */
  matColor?: string;
  /** Draw "+N" instead of an image/initials (the overflow chip). */
  overflowLabel?: string;
  /**
   * Override the ring gradient. TEAL IS THE DEFAULT AND MEANS A FAN WHO VOTED;
   * the only other value in use is the component's own GOLD pledge variant,
   * which means a fan who put money down. A ring is identity, so this is not a
   * styling hook: a card passing a colour that means nothing is a card whose
   * shapes have stopped saying what kind of person they are.
   */
  ringStops?: ReadonlyArray<{ offset: number; color: string }>;
}

/**
 * A FAN: the molecule's hex. `w` is the hex WIDTH (height follows at 57/50);
 * mat (3/50, surface colour), teal ring (6/50, 165deg), then the photo or the
 * initials core (150deg teal-ink field, near-white initials).
 */
export function drawFanHex(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: AnyImage,
  name: string,
  cx: number,
  cy: number,
  w: number,
  opts?: FanHexOptions,
): void {
  const h = Math.round(w * HEX_HEIGHT_RATIO);
  const x = cx - w / 2;
  const y = cy - h / 2;
  const mat = Math.max(2, Math.round(w * HEX_MAT_RATIO));
  const ring = Math.max(4, Math.round(w * HEX_RING_RATIO));

  ctx.save();
  // Mat: a full-size hex in the surface colour.
  sharpHexPath(ctx, x, y, w, h);
  ctx.fillStyle = opts?.matColor ?? p.paper;
  ctx.fill();
  // Ring: inset by the mat.
  sharpHexPath(ctx, x + mat, y + mat, w - mat * 2, h - mat * 2);
  ctx.fillStyle = cssAngleGradient(ctx, 165, x + mat, y + mat, w - mat * 2, h - mat * 2, opts?.ringStops ?? HEX_RING_STOPS);
  ctx.fill();
  // Core: inset by the ring.
  const cw = w - ring * 2;
  const ch = h - ring * 2;
  sharpHexPath(ctx, x + ring, y + ring, cw, ch);
  ctx.clip();
  const label = opts?.overflowLabel;
  if (!label && img && (img.naturalWidth || img.width)) {
    drawImageCover(ctx, img, x + ring, y + ring, cw, ch, "top center");
  } else {
    ctx.fillStyle = cssAngleGradient(ctx, 150, x + ring, y + ring, cw, ch, [
      { offset: 0, color: HEX_CORE_STOPS[0] },
      { offset: 1, color: HEX_CORE_STOPS[1] },
    ]);
    ctx.fillRect(x + ring, y + ring, cw, ch);
    // The molecule sets initials at 12/50 of the width; a card renders ~2x the
    // DOM size and is read downscaled, so the canvas uses 0.3 for legibility
    // (geometry parity, not type-size parity). An overflow chip label steps a
    // size down from five glyphs and then shrinks to FIT the core — "+1,036"
    // must never clip at the hex edges (review round 3, cross-cutting 1).
    const text = label ?? initialsOf(name);
    let size = Math.max(10, Math.round(w * (label && label.length >= 5 ? 0.24 : 0.3)));
    if (label) {
      const fitW = cw - 4;
      while (size > 9 && measureOne(ctx, text, { size, weight: 700 }) + size * 0.04 * (text.length - 1) > fitW) size -= 1;
    }
    drawLine(ctx, text, cx, cy + size * 0.36, { size, weight: 700, color: HEX_INITIALS_INK, align: "center", letterSpacing: size * 0.04 });
  }
  ctx.restore();
}

export interface FanStackFan {
  img: AnyImage;
  name: string;
}

/**
 * The molecule's STACK: first fan leftmost, each next one overlapping it by
 * 14/50 of the width, every mat sampled off the canvas at its own centre so
 * the cut-out gap matches the wash-tinted paper exactly. `totalCount` (when
 * the caller holds more fans than it drew, e.g. a vote count) drives a "+N"
 * hex in the same geometry. Returns the width drawn.
 */
export function drawFanHexStack(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { fans: FanStackFan[]; x: number; cy: number; width: number; totalCount?: number; max?: number },
): number {
  const { fans, x, cy, width } = args;
  const visible = typeof args.max === "number" && args.max > 0 ? fans.slice(0, args.max) : fans;
  const total = typeof args.totalCount === "number" ? args.totalCount : fans.length;
  const overflow = Math.max(0, total - visible.length);
  const count = visible.length + (overflow > 0 ? 1 : 0);
  if (count === 0) return 0;
  const step = width - Math.round(width * HEX_OVERLAP_RATIO);
  const centers = Array.from({ length: count }, (_, i) => x + width / 2 + i * step);
  // Sample every mat BEFORE the first hex paints: an overlapped neighbour's
  // ring must never be what a later mat reads as "the surface".
  const mats = centers.map((cx) => sampleCanvasColor(ctx, cx, cy) ?? p.paper);
  visible.forEach((fan, i) => drawFanHex(ctx, p, fan.img, fan.name, centers[i], cy, width, { matColor: mats[i] }));
  if (overflow > 0) {
    drawFanHex(ctx, p, null, "", centers[count - 1], cy, width, { matColor: mats[count - 1], overflowLabel: hexChipLabel(overflow) });
  }
  return width + (count - 1) * step;
}

/**
 * A 16:9 MEDIA PLATE: the show-artwork recipe (violet gradient border, paper
 * spacer) stretched to video proportions, with a play glyph over the middle.
 * `w` is the media width; height follows at 9/16. A missing thumb draws the
 * bare placeholder field under the glyph — never initials (the disc would
 * paint over their middle, review round 3 E1) and never a stock frame: a play
 * disc on the plate field is an honest empty thumb.
 */
export function drawVideoPlate(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: AnyImage,
  x: number,
  y: number,
  w: number,
): void {
  const h = Math.round((w * 9) / 16);
  const r = h / 2;
  const ring = Math.max(4, Math.round(r * 0.052));
  const spacer = Math.max(3, Math.round(r * 0.035));
  const pad = ring + spacer;
  const corner = Math.max(10, Math.round(h * 0.08));

  const grad = ctx.createLinearGradient(x - pad, y - pad, x + w + pad, y + h + pad);
  grad.addColorStop(0, VIOLET_PLATE_STOPS[0]);
  grad.addColorStop(0.5, VIOLET_PLATE_STOPS[1]);
  grad.addColorStop(1, VIOLET_PLATE_STOPS[2]);
  fillRoundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, corner + pad, grad);
  fillRoundedRect(ctx, x - spacer, y - spacer, w + spacer * 2, h + spacer * 2, corner + spacer, p.paper);

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, corner);
  ctx.clip();
  if (img && (img.naturalWidth || img.width)) {
    drawImageCover(ctx, img, x, y, w, h, "center");
  } else {
    ctx.fillStyle = p.placeholder;
    ctx.fillRect(x, y, w, h);
  }
  // Play glyph: an ink disc under a paper triangle, centred. Artwork, not text,
  // so it reads at feed size in both themes.
  const cx = x + w / 2;
  const cy = y + h / 2;
  const disc = Math.round(h * 0.19);
  ctx.beginPath();
  ctx.arc(cx, cy, disc, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(14, 11, 22, 0.72)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, disc, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(251, 246, 240, 0.9)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const t = disc * 0.52;
  ctx.beginPath();
  ctx.moveTo(cx - t * 0.6, cy - t);
  ctx.lineTo(cx + t, cy);
  ctx.lineTo(cx - t * 0.6, cy + t);
  ctx.closePath();
  ctx.fillStyle = "#fbf6f0";
  ctx.fill();
  ctx.restore();
}

/**
 * The BlinkerArrow glyph: two lucide ChevronRight strokes overlapping (the atom
 * overlaps by ~40% of the size), round caps and joins, in gold ink. Static
 * (no swoosh on a still image). `x` is the left edge, `cy` the vertical centre.
 * Returns the glyph width.
 */
export function drawBlinker(ctx: CanvasRenderingContext2D, p: CandidatePalette, x: number, cy: number, size: number): number {
  const stroke = Math.max(3, size / 9);
  const overlap = size * 0.42;
  const chevron = (left: number) => {
    // lucide ChevronRight: m9 18 6-6-6-6 in a 24-box → x 9..15, y 6..18
    const s = size / 24;
    ctx.beginPath();
    ctx.moveTo(left + 9 * s, cy - 6 * s);
    ctx.lineTo(left + 15 * s, cy);
    ctx.lineTo(left + 9 * s, cy + 6 * s);
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = p.theme === "dark" ? "#ffcc5f" : p.goldInk;
  ctx.lineWidth = stroke;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  chevron(x);
  chevron(x + size - overlap);
  ctx.restore();
  return size * 2 - overlap;
}

/** The width `drawPair` will draw at `markSize`, for centring / right-aligning. */
export function pairWidth(markSize: number): number {
  const r = markSize / 2;
  const pad = markOuterPad(r);
  const gap = Math.round(markSize * 0.16);
  const arrowSize = Math.round(markSize * 0.3);
  const arrowW = arrowSize * 2 - arrowSize * 0.42;
  return markSize * 2 + pad * 4 + gap * 2 + arrowW;
}

/** The blinker turned down: two overlapping lucide ChevronDown strokes. */
export function drawBlinkerDown(ctx: CanvasRenderingContext2D, p: CandidatePalette, cx: number, y: number, size: number): number {
  const stroke = Math.max(3, size / 9);
  const overlap = size * 0.42;
  const s = size / 24;
  const chevron = (top: number) => {
    // lucide ChevronDown: m6 9 6 6 6-6 → x 6..18, y 9..15
    ctx.beginPath();
    ctx.moveTo(cx - 6 * s, top + 9 * s);
    ctx.lineTo(cx, top + 15 * s);
    ctx.lineTo(cx + 6 * s, top + 9 * s);
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = p.theme === "dark" ? "#ffcc5f" : p.goldInk;
  ctx.lineWidth = stroke;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  chevron(y);
  chevron(y + size - overlap);
  ctx.restore();
  return size * 2 - overlap;
}

/**
 * The person » show pair, horizontally centred on `cy` starting at `x`, with
 * the blinker between. `markSize` is the photo diameter / artwork edge (the
 * rings sit outside it). Returns the total width drawn.
 */
export function drawPair(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { person: { img: AnyImage; name: string }; show: { img: AnyImage; name: string }; x: number; cy: number; markSize: number; gap?: number },
): number {
  const { person, show, x, cy, markSize } = args;
  const r = markSize / 2;
  const pad = markOuterPad(r);
  const gap = args.gap ?? Math.round(markSize * 0.16);
  const arrowSize = Math.round(markSize * 0.3);
  const arrowW = arrowSize * 2 - arrowSize * 0.42;

  let cursor = x + pad;
  drawPersonCircle(ctx, p, person.img, person.name, cursor + r, cy, r);
  cursor += markSize + pad + gap;
  drawBlinker(ctx, p, cursor, cy, arrowSize);
  cursor += arrowW + gap + pad;
  drawShowPlate(ctx, p, show.img, show.name, cursor, cy - r, markSize);
  cursor += markSize + pad;
  return cursor - x;
}

// ─── Buttons and chips ────────────────────────────────────────────────────

/** The pill stops growing here; past it the label steps down once, then ellipsizes. */
export const CTA_MAX_W = 420;

export interface CtaSpec {
  label: string;
  style: CtaStyle;
  /** Top-left (or top-right with `align: "right"`). */
  x: number;
  y: number;
  size?: number;
  height?: number;
  /** `center` treats `x` as the button's own axis. */
  align?: "left" | "right" | "center";
  /**
   * The vote card's button (vote-card-3): fully rounded, and in the primary
   * style a top-to-bottom violet ramp with a soft drop shadow instead of the
   * flat fill and glow. Geometry only; the style an admin picks still decides
   * the colours of every other style.
   */
  pill?: boolean;
  /** The pill never narrows below this, so a short label keeps the button's size. */
  minWidth?: number;
}

/**
 * THE card button: every family's footer draws through this one helper, so a
 * style is one value in the data, never per-family button code. The colour
 * half comes from `ctaColors` (palette.ts, theme-aware, test-pinned); here is
 * only geometry:
 *
 * - primary: 14px radius (the app's 12 at ~1.2x), the register's soft
 *   accent glow ≈10;
 * - gold: fully rounded (the marketing pill), no glow (self-contained artwork);
 * - goldOutline: 14px box, 1.5px border, no fill in light;
 * - secondary: the app's own 12px radius, kept verbatim;
 * - none: draws nothing, returns 0 (the region simply stays empty).
 *
 * The pill grows with the label to CTA_MAX_W, then the text steps down once
 * (26 -> 21) before it is ellipsized (`fitCtaLabel`). Returns the width drawn.
 */
export function drawCta(ctx: CanvasRenderingContext2D, p: CandidatePalette, spec: CtaSpec): number {
  if (spec.style === "none") return 0;
  const base = spec.size ?? 26;
  const height = spec.height ?? Math.round(base * 2.15);
  const padX = Math.round(base * 1.35);
  const fit = fitCtaLabel(spec.label, measureWith(ctx), { size: base, stepSize: Math.round(base * 0.8), weight: 600, padX, maxWidth: CTA_MAX_W });
  const w = Math.max(fit.width, spec.minWidth ?? 0);
  const left = spec.align === "right" ? spec.x - w : spec.align === "center" ? spec.x - w / 2 : spec.x;
  const c = ctaColors(p, spec.style);
  const radius = spec.pill || spec.style === "gold" ? height / 2 : spec.style === "secondary" ? 12 : 14;
  const pillPrimary = spec.pill && spec.style === "primary";

  let fill: string | CanvasGradient | null;
  if (pillPrimary) {
    const grad = ctx.createLinearGradient(0, spec.y, 0, spec.y + height);
    grad.addColorStop(0, CTA_PILL_STOPS[0]);
    grad.addColorStop(1, CTA_PILL_STOPS[1]);
    fill = grad;
  } else if (typeof c.fill === "string" || c.fill === null) {
    fill = c.fill;
  } else {
    const stops = c.fill;
    const grad = ctx.createLinearGradient(left, spec.y, left + w, spec.y + height);
    stops.forEach((stop, i) => grad.addColorStop(i / (stops.length - 1), stop));
    fill = grad;
  }
  if (fill) {
    ctx.save();
    if (pillPrimary) {
      // vote-card-3's `0 10px 26px rgba(115,89,240,0.36)`.
      ctx.shadowColor = "rgba(115, 89, 240, 0.36)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 10;
    } else if (spec.style === "primary") {
      // The register's `0 0 8px var(--accent-glow)` at card scale (~1.2x): a
      // static image needs no affordance halo beyond that.
      ctx.shadowColor = p.accentGlow;
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }
    fillRoundedRect(ctx, left, spec.y, w, height, radius, fill);
    ctx.restore();
  }
  if (c.border) {
    ctx.save();
    roundedRectPath(ctx, left + 0.75, spec.y + 0.75, w - 1.5, height - 1.5, Math.max(4, radius - 0.75));
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }
  drawLine(ctx, fit.label, left + w / 2, spec.y + height / 2 + fit.size * 0.36, { size: fit.size, weight: 600, color: c.label, align: "center" });
  return w;
}

/** A small filled chip (gold fill, ink text by default). Returns its width. */
export function drawChip(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  opts: { fill: string; color: string; size?: number; align?: "left" | "right"; stroke?: string },
): number {
  const size = opts.size ?? 20;
  const height = Math.round(size * 1.9);
  const padX = Math.round(size * 0.9);
  const textW = measureOne(ctx, label, { size, weight: 600 });
  const w = Math.round(textW + padX * 2);
  const left = opts.align === "right" ? x - w : x;
  fillRoundedRect(ctx, left, y, w, height, height / 2, opts.fill);
  if (opts.stroke) {
    ctx.save();
    roundedRectPath(ctx, left + 0.5, y + 0.5, w - 1, height - 1, height / 2);
    ctx.strokeStyle = opts.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
  drawLine(ctx, label, left + w / 2, y + height / 2 + size * 0.36, { size, weight: 600, color: opts.color, align: "center" });
  return w;
}

/**
 * The footer's site label, right-aligned in muted ink.
 *
 * `halo` paints a soft paper glow behind it first. The two BLEED families draw
 * a photograph to the card's right edge, which is where this label lives, and
 * muted ink on a photograph is unreadable — the approved design solved it the
 * same way (a `text-shadow` in the paper colour), so the label keeps its
 * position and its weight rather than moving or turning white.
 */
export function drawSiteLabel(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  text: string,
  rightX: number,
  baseline: number,
  opts?: { halo?: boolean },
): void {
  const font = { ...SITE_LABEL_FONT, color: p.mutedText, align: "right" as const };
  if (opts?.halo) {
    ctx.save();
    ctx.shadowColor = p.paper;
    ctx.shadowBlur = 10;
    // Three passes: one blur is not enough to lift 20px type off a busy field.
    for (let i = 0; i < 3; i += 1) drawLine(ctx, text, rightX, baseline, { ...font, color: p.paper });
    ctx.restore();
  }
  drawLine(ctx, text, rightX, baseline, font);
}

/** The footer label's type, shared by the draw and the fit check. */
const SITE_LABEL_FONT = { size: 20, weight: 500, letterSpacing: 0.4 } as const;
/** Clear space between the button's right edge and the label's left edge. */
export const SITE_LABEL_GAP = 32;

/**
 * The label a right-aligned footer can hold, given where the button (or other
 * artwork) ends: the card's share link when it fits, else the configured URL,
 * else `dlogos.xyz`. Measuring against the button's real edge is what keeps a
 * long link off a centred button.
 */
export function footerSiteLabel(ctx: CanvasRenderingContext2D, cta: CardCta | null | undefined, leftEdge: number): string {
  const room = W - PAD_X - leftEdge - SITE_LABEL_GAP;
  return fitSiteLabel(resolveSiteLabel(cta), (t) => measureOne(ctx, t, SITE_LABEL_FONT), room, siteLabelFor(cta));
}

/** The footer row every card ends with: CTA bottom-left, `dlogos.xyz` bottom-right. */
export const CTA_H = 56;
/** The y the footer band starts at (the CTA's top edge). */
export const FOOTER_TOP = H - PAD_BOTTOM - CTA_H;

/**
 * The CTA half of the footer, on its own.
 *
 * The podium composition puts its plinths where the footer band is and moves
 * the site label to the top edge, so it needs the button without the label. It
 * is a SPLIT rather than a flag because that is the only difference, and a
 * boolean called `showSiteLabel` on the shared footer would be a second rule
 * every other family has to read past.
 */
export function drawFooterCta(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  defaultLabel: string,
  cta?: CardCta | null,
  defaultStyle: CtaStyle = "primary",
  defaultAlign: CtaAlign = "left",
  place?: FooterCtaPlace,
): number | null {
  const resolved = resolveCta(cta, defaultLabel, defaultStyle, defaultAlign);
  if (resolved.style === "none") return null;
  const centred = resolved.align === "center";
  const x = centred ? W / 2 : place?.leftX ?? PAD_X;
  const w = drawCta(ctx, p, {
    label: resolved.label,
    style: resolved.style,
    x,
    y: place?.y ?? FOOTER_TOP,
    size: place?.size ?? 26,
    height: place?.height ?? CTA_H,
    align: centred ? "center" : "left",
    pill: place?.pill,
    minWidth: place?.minWidth,
  });
  // Where the button ends, so the footer knows how much room its label has.
  return centred ? x + w / 2 : x + w;
}

/** Where a composition that is not the standard footer row puts its button. */
export interface FooterCtaPlace {
  y: number;
  height: number;
  size: number;
  /** Where an admin "left" override puts the button. */
  leftX: number;
  pill?: boolean;
  minWidth?: number;
}

/**
 * The vote card's ending (vote-card-3): the button on the card's axis, and the
 * site label centred below it between two short hairlines. The CTA resolves
 * exactly as `drawFooter`'s does (the admin's label, style, "none" and "left"
 * all apply); only the geometry differs, so it still draws through the one
 * `drawCta`. The colours are the composition's, passed in.
 */
export function drawStackedFooter(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  defaultLabel: string,
  cta: CardCta | null | undefined,
  geo: { cta: FooterCtaPlace; labelTop: number; labelSize: number; labelInk: string; hairline: string },
): void {
  drawFooterCta(ctx, p, defaultLabel, cta, "primary", "center", geo.cta);

  const size = geo.labelSize;
  const spacing = Math.round(size * 0.012 * 100) / 100;
  // Centred between two 56px hairlines 14px off the label, inside the page gutters.
  const room = W - 2 * (PAD_X + 14 + 56);
  const label = fitSiteLabel(resolveSiteLabel(cta), (t) => measureOne(ctx, t, { size, weight: 500, letterSpacing: spacing }), room, siteLabelFor(cta));
  ctx.save();
  ctx.font = fontOf(size, 500);
  const m = ctx.measureText(label);
  ctx.restore();
  const asc = m.fontBoundingBoxAscent || size * 0.8;
  const desc = m.fontBoundingBoxDescent || size * 0.25;
  const textW = measureOne(ctx, label, { size, weight: 500, letterSpacing: spacing });
  drawLine(ctx, label, W / 2, geo.labelTop + asc, { size, weight: 500, color: geo.labelInk, align: "center", letterSpacing: spacing });

  // 56px hairlines, 14px off the label, fading out away from it.
  const mid = Math.round(geo.labelTop + (asc + desc) / 2) + 0.5;
  const half = textW / 2;
  drawFadingRule(ctx, W / 2 - half - 14 - 56, W / 2 - half - 14, mid, geo.hairline, true);
  drawFadingRule(ctx, W / 2 + half + 14, W / 2 + half + 14 + 56, mid, geo.hairline, false);
}

/** A 1px horizontal rule fading to nothing at one end (solid at the end nearer the label). */
function drawFadingRule(ctx: CanvasRenderingContext2D, x1: number, x2: number, y: number, color: string, solidAtEnd: boolean): void {
  const g = ctx.createLinearGradient(x1, 0, x2, 0);
  g.addColorStop(0, solidAtEnd ? "rgba(0, 0, 0, 0)" : color);
  g.addColorStop(1, solidAtEnd ? color : "rgba(0, 0, 0, 0)");
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

/**
 * ONE footer rule for all six cards: the CTA at the left inset, the site label
 * at the right inset on the CTA's midline. `defaultLabel` is the family's own
 * verb; `cta` is the admin override from the card data (`resolveCta` decides).
 * A "none" style leaves the button region empty; the site label always draws.
 */
export function drawFooter(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  defaultLabel: string,
  cta?: CardCta | null,
  defaultStyle: CtaStyle = "primary",
  defaultAlign: CtaAlign = "left",
  opts?: { haloSiteLabel?: boolean },
): void {
  // Centre is measured from the card's own axis, not from the content inset, so
  // a centred button sits under a centred composition rather than under the left
  // column. The site label never moves: it is the card's footer signature, and a
  // centred button that pushed it around would leave the bottom edge reading
  // differently on every family.
  const ctaRight = drawFooterCta(ctx, p, defaultLabel, cta, defaultStyle, defaultAlign);
  const label = footerSiteLabel(ctx, cta, ctaRight ?? PAD_X);
  drawSiteLabel(ctx, p, label, W - PAD_X, FOOTER_TOP + CTA_H / 2 + 7, { halo: opts?.haloSiteLabel });
}
