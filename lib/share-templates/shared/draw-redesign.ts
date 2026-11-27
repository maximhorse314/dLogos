/**
 * Shared pieces of the 2026-10 share card redesign (the designer's HTML
 * templates ported to canvas), for every nomination family except the vote
 * card, which carries its own copy in draw-nomination-vote.ts.
 *
 * The templates share one grammar: a full-bleed field (the cream art, or the
 * dark field drawn here), the wordmark at (48, 48) 36px tall, gold-ring person
 * marks and violet show plates with a white (or dark) spacer, the two-chevron
 * arrow, teal fan hexes, and the share link bottom-right at 18px. No template
 * draws a call-to-action button, so nothing here does either.
 *
 * Text follows CSS: a line box of `size * lineHeight`, the font's content area
 * centred in it. `lineBaseline` turns a box top into a canvas baseline so a
 * measured template position lands where the browser put it.
 */

import type { CandidatePalette } from "./palette";
import type { CardCta } from "./types";
import type { CandidateImages } from "./images";
import { fitSiteLabel, initialsOf, resolveSiteLabel, siteLabelFor, type CopySegment, type SegmentTone } from "./copy";
import { wrapSegments, type RichLine } from "./layout";
import { W, H, fontOf, measureWith, drawWordmark, type AnyImage } from "./draw-shared";
import { drawImageCover, roundedRectPath } from "./draw-utils";
import { createScratchCanvas } from "./scratch";

export { W, H };

export const EDGE = 48;

// ─── Ink ─────────────────────────────────────────────────────────────────

export interface Ink {
  dark: boolean;
  /** The flat ground under the art (or the whole dark field). */
  base: string;
  ink: string;
  gold: string;
  violet: string;
  muted: string;
  /** The ring between the gradient and the photo. */
  spacer: string;
  /** A mark with no photo: this field and the initials. */
  markField: string;
  hexCore: string;
  hexInitials: string;
  /** The offset shadow behind display numerals (text-shadow 5px 5px 0). */
  numeralShadow: string;
  hairline: string;
  markShadow: string;
}

const DARK: Ink = {
  dark: true,
  base: "#0D0A14",
  ink: "#F5F1FA",
  gold: "#F2C66D",
  violet: "#A58CFF",
  muted: "#A9A1BA",
  spacer: "#0D0A14",
  markField: "#2A2433",
  hexCore: "#3A3444",
  hexInitials: "#DCD5E6",
  numeralShadow: "#46358F",
  hairline: "rgba(255, 255, 255, 0.10)",
  markShadow: "rgba(0, 0, 0, 0.35)",
};

/**
 * The cream templates come in two hands: most set gold #8E6419 / muted #665D74
 * on a #FBF6EC ground ("warm"); the count-led ones (milestone, next rung,
 * voters, supporter quote) set #946A1E / #6A6178 on #FBF8F2 ("cool").
 */
const CREAM_WARM: Ink = {
  dark: false,
  base: "#FBF6EC",
  ink: "#1C1429",
  gold: "#8E6419",
  violet: "#5A3ED4",
  muted: "#665D74",
  spacer: "#FFFFFF",
  markField: "#EFE9DF",
  hexCore: "#E6DDD0",
  hexInitials: "#5B4E6B",
  numeralShadow: "#D5C8FF",
  hairline: "rgba(28, 20, 41, 0.10)",
  markShadow: "rgba(28, 20, 41, 0.14)",
};

const CREAM_COOL: Ink = { ...CREAM_WARM, base: "#FBF8F2", gold: "#946A1E", muted: "#6A6178" };

export function inkFor(p: CandidatePalette, hand: "warm" | "cool" = "warm"): Ink {
  if (p.theme === "dark") return DARK;
  return hand === "cool" ? CREAM_COOL : CREAM_WARM;
}

export function toneInk(ink: Ink, tone: SegmentTone): string {
  switch (tone) {
    case "person":
      return ink.gold;
    case "show":
      return ink.violet;
    case "muted":
      return ink.muted;
    default:
      return ink.ink;
  }
}

// ─── Ground ──────────────────────────────────────────────────────────────

function usable(i: AnyImage): i is HTMLImageElement {
  return !!i && !!(i.naturalWidth || i.width);
}

/**
 * The field: the cream art (light), or the dark field. `pool` adds the gold
 * pool some dark templates lay under their centre. An admin background photo
 * goes under a scrim of the base so the ink keeps its contrast.
 */
export function drawGround(ctx: CanvasRenderingContext2D, ink: Ink, img: CandidateImages, opts: { pool?: boolean } = {}): void {
  ctx.fillStyle = ink.base;
  ctx.fillRect(0, 0, W, H);
  if (usable(img.background)) {
    drawImageCover(ctx, img.background, 0, 0, W, H, "center");
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = ink.base;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (!ink.dark && usable(img.cardArt)) {
    drawImageCover(ctx, img.cardArt, 0, 0, W, H, "center");
  }
  if (ink.dark) drawDarkField(ctx, !!opts.pool);
}

export function drawLogo(ctx: CanvasRenderingContext2D, img: CandidateImages): void {
  drawWordmark(ctx, img.wordmark, EDGE, EDGE, 36);
}

/**
 * The dark template field, layer by layer (the same layers as the vote card's):
 * the violet bowl rising from the bottom, the faint violet horizon glow, the
 * optional gold pool, the violet haze top-left. The horizon's gold ring and
 * second arc sit outside the element's border box, where its mask clips them,
 * so only the inset glow renders. Blurs go through a scratch layer; without
 * one (no DOM) the layer is skipped.
 */
function drawDarkField(ctx: CanvasRenderingContext2D, pool: boolean): void {
  blurred(ctx, 30, (l) => {
    l.beginPath();
    l.ellipse(600, 820, 700, 350, 0, 0, Math.PI * 2);
    l.clip();
    const g = l.createRadialGradient(600, 470, 0, 600, 470, 990);
    g.addColorStop(0, "rgba(123, 92, 250, 0.30)");
    g.addColorStop(0.35, "rgba(123, 92, 250, 0.10)");
    g.addColorStop(0.65, "rgba(123, 92, 250, 0)");
    l.fillStyle = g;
    l.fillRect(0, 0, W, H);
  });

  const cx = 600;
  const cy = 1400;
  const r = 880;
  blurred(ctx, 40, (l) => {
    l.beginPath();
    l.rect(0, 0, W, H);
    l.arc(cx, cy, r, 0, Math.PI * 2, true);
    l.fillStyle = "rgba(123, 92, 250, 0.18)";
    l.fill();
  }, (l) => {
    l.globalCompositeOperation = "destination-in";
    l.beginPath();
    l.arc(cx, cy, r, 0, Math.PI * 2);
    l.fill();
    const m = l.createLinearGradient(cx - r, 0, cx + r, 0);
    m.addColorStop(0.08, "rgba(0, 0, 0, 0)");
    m.addColorStop(0.35, "rgba(0, 0, 0, 1)");
    m.addColorStop(0.65, "rgba(0, 0, 0, 1)");
    m.addColorStop(0.92, "rgba(0, 0, 0, 0)");
    l.fillStyle = m;
    l.fillRect(0, 0, W, H);
  });

  if (pool) {
    // 520x120 at (340, 488), blurred 14.
    blurred(ctx, 14, (l) => {
      l.beginPath();
      l.ellipse(600, 548, 260, 60, 0, 0, Math.PI * 2);
      l.clip();
      l.translate(600, 548);
      l.scale(1, 60 / 260);
      const g = l.createRadialGradient(0, 0, 0, 0, 0, 260 * Math.SQRT2);
      g.addColorStop(0, "rgba(242, 198, 109, 0.22)");
      g.addColorStop(0.45, "rgba(242, 198, 109, 0.06)");
      g.addColorStop(0.7, "rgba(242, 198, 109, 0)");
      l.fillStyle = g;
      l.fillRect(-600, -2400, 1200, 4800);
    });
  }

  blurred(ctx, 80, (l) => {
    l.beginPath();
    l.ellipse(110, -50, 450, 210, 0, 0, Math.PI * 2);
    l.fillStyle = "rgba(123, 92, 250, 0.12)";
    l.fill();
  });
}

/** Draw `paint` on a layer, optionally post-process it (`after`), then lay it on the card blurred by `blur` px. */
export function blurred(
  ctx: CanvasRenderingContext2D,
  blur: number,
  paint: (l: CanvasRenderingContext2D) => void,
  after?: (l: CanvasRenderingContext2D) => void,
): void {
  const soft = createScratchCanvas(W, H);
  const softCtx = soft?.getContext("2d");
  if (!soft || !softCtx) return;
  softCtx.save();
  paint(softCtx);
  softCtx.restore();
  if (!after) {
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(soft, 0, 0);
    ctx.restore();
    return;
  }
  const out = createScratchCanvas(W, H);
  const outCtx = out?.getContext("2d");
  if (!out || !outCtx) return;
  outCtx.filter = `blur(${blur}px)`;
  outCtx.drawImage(soft, 0, 0);
  outCtx.filter = "none";
  outCtx.save();
  after(outCtx);
  outCtx.restore();
  ctx.drawImage(out, 0, 0);
}

/** A soft round glow (radial-gradient(circle, colour 0%, transparent 65%)) of diameter `d` centred on (cx, cy). */
export function drawGlow(ctx: CanvasRenderingContext2D, cx: number, cy: number, d: number, color: string): void {
  // CSS circle farthest-corner on a square box: radius = d/2 * sqrt(2).
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, (d / 2) * Math.SQRT2);
  g.addColorStop(0, color);
  g.addColorStop(0.65, color.replace(/[\d.]+\)$/, "0)"));
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

// ─── Marks ───────────────────────────────────────────────────────────────

const PERSON_RING = [[0, "#C8922E"], [0.45, "#E9B949"], [1, "#FCD77A"]] as const;
const SHOW_RING = [[0, "#A58CFF"], [0.5, "#7B5CFA"], [1, "#6440E8"]] as const;
const HEX_RING = [[0, "#5EEAD4"], [0.5, "#14B8A6"], [1, "#0D9488"]] as const;
const ARROW_STOPS = [[0, "#947845"], [0.4, "#FFCC5F"], [0.7, "#E0C995"], [0.9, "#FFFFFF"]] as const;

export interface MarkShadow {
  color: string;
  blur: number;
  y: number;
}

export interface MarkSpec {
  size: number;
  ring: number;
  spacer: number;
  /** The show plate's corners: outer, spacer box, photo. Ignored for a person. */
  radii?: [number, number, number];
  shadow?: MarkShadow | null;
}

/** A gradient ring, the spacer, then the photo (or initials on a quiet field). `x, y` is the top-left. */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  kind: "person" | "show",
  image: AnyImage,
  name: string,
  x: number,
  y: number,
  spec: MarkSpec,
): void {
  const person = kind === "person";
  const s = spec.size;
  const radii = spec.radii ?? [s * 0.14, s * 0.14 - spec.ring, s * 0.14 - spec.ring - spec.spacer];

  ctx.save();
  if (spec.shadow) {
    ctx.shadowColor = spec.shadow.color;
    ctx.shadowBlur = spec.shadow.blur;
    ctx.shadowOffsetY = spec.shadow.y;
  }
  markPath(ctx, person, x, y, s, 0, radii[0]);
  const ringFill = cssLinear(ctx, 135, x, y, s, s);
  for (const [o, c] of person ? PERSON_RING : SHOW_RING) ringFill.addColorStop(o, c);
  ctx.fillStyle = ringFill;
  ctx.fill();
  ctx.restore();

  ctx.save();
  markPath(ctx, person, x, y, s, spec.ring, radii[1]);
  ctx.fillStyle = ink.spacer;
  ctx.fill();
  const inset = spec.ring + spec.spacer;
  markPath(ctx, person, x, y, s, inset, radii[2]);
  ctx.clip();
  const is = s - inset * 2;
  if (usable(image)) {
    drawImageCover(ctx, image, x + inset, y + inset, is, is, person ? "top center" : "center");
  } else {
    ctx.fillStyle = ink.markField;
    ctx.fillRect(x + inset, y + inset, is, is);
    const size = Math.round(is * 0.32);
    paintText(ctx, initialsOf(name), x + s / 2, y + s / 2 + size * 0.36, { size, weight: 600, color: person ? ink.gold : ink.violet, align: "center" });
  }
  ctx.restore();
}

/** Inputs passed explicitly, not closed over (g115: the minifier once half-renamed such a closure). */
function markPath(ctx: CanvasRenderingContext2D, person: boolean, x: number, y: number, s: number, inset: number, radius: number): void {
  if (person) {
    ctx.beginPath();
    ctx.arc(x + s / 2, y + s / 2, s / 2 - inset, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, x + inset, y + inset, s - inset * 2, s - inset * 2, Math.max(0, radius));
  }
}

/** arrow-clean.svg redrawn: two open chevrons, a gold-to-white ramp left to right (53px art at `size`). */
export function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size / 53;
  const g = ctx.createLinearGradient(x + 6.651 * s, 0, x + 45.0978 * s, 0);
  for (const [o, c] of ARROW_STOPS) g.addColorStop(o, c);
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.28918 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [a, b] of [[13.1562, 24.1202], [28.5057, 39.4697]]) {
    ctx.moveTo(x + a * s, y + 37.2773 * s);
    ctx.lineTo(x + b * s, y + 26.3134 * s);
    ctx.lineTo(x + a * s, y + 15.3495 * s);
  }
  ctx.stroke();
  ctx.restore();
}

export interface PairSpec extends MarkSpec {
  gap: number;
  arrow: number;
}

export function pairWidth(spec: PairSpec): number {
  return spec.size * 2 + spec.arrow + spec.gap * 2;
}

/** person, arrow, show in a row; `x` is the left edge, `y` the marks' top. */
export function drawPairRow(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  img: CandidateImages,
  names: { guest: string; podcast: string },
  x: number,
  y: number,
  spec: PairSpec,
): void {
  drawMark(ctx, ink, "person", img.person, names.guest, x, y, spec);
  drawArrow(ctx, x + spec.size + spec.gap, y + spec.size / 2 - spec.arrow / 2, spec.arrow);
  drawMark(ctx, ink, "show", img.show, names.podcast, x + spec.size + spec.gap * 2 + spec.arrow, y, spec);
}

/** The template's rounded hex (100x100 art, stretched to w x h). */
export function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const X = (v: number) => x + (v / 100) * w;
  const Y = (v: number) => y + (v / 100) * h;
  ctx.beginPath();
  ctx.moveTo(X(42), Y(4));
  ctx.quadraticCurveTo(X(50), Y(0), X(58), Y(4));
  ctx.lineTo(X(92), Y(21));
  ctx.quadraticCurveTo(X(100), Y(25), X(100), Y(33));
  ctx.lineTo(X(100), Y(67));
  ctx.quadraticCurveTo(X(100), Y(75), X(92), Y(79));
  ctx.lineTo(X(58), Y(96));
  ctx.quadraticCurveTo(X(50), Y(100), X(42), Y(96));
  ctx.lineTo(X(8), Y(79));
  ctx.quadraticCurveTo(X(0), Y(75), X(0), Y(67));
  ctx.lineTo(X(0), Y(33));
  ctx.quadraticCurveTo(X(0), Y(25), X(8), Y(21));
  ctx.closePath();
}

export interface HexSpec {
  w: number;
  h: number;
  coreW: number;
  coreH: number;
  font: number;
  weight?: number;
}

/** A fan: the teal hex (w x h) with the photo or initials core centred in it. `x, y` is the top-left. */
export function drawFanHex(ctx: CanvasRenderingContext2D, ink: Ink, image: AnyImage, name: string, x: number, y: number, spec: HexSpec): void {
  ctx.save();
  hexPath(ctx, x, y, spec.w, spec.h);
  const teal = cssLinear(ctx, 135, x, y, spec.w, spec.h);
  for (const [o, c] of HEX_RING) teal.addColorStop(o, c);
  ctx.fillStyle = teal;
  ctx.fill();
  const cx = x + (spec.w - spec.coreW) / 2;
  const cy = y + (spec.h - spec.coreH) / 2;
  hexPath(ctx, cx, cy, spec.coreW, spec.coreH);
  ctx.clip();
  if (usable(image)) {
    drawImageCover(ctx, image, cx, cy, spec.coreW, spec.coreH, "top center");
  } else {
    ctx.fillStyle = ink.hexCore;
    ctx.fillRect(cx, cy, spec.coreW, spec.coreH);
    const weight = spec.weight ?? 600;
    paintText(ctx, initialsOf(name), x + spec.w / 2, centredBaseline(ctx, y, spec.h, spec.font, weight), {
      size: spec.font,
      weight,
      color: ink.hexInitials,
      align: "center",
      letterSpacing: spec.font * 0.02,
    });
  }
  ctx.restore();
}

// ─── Text ────────────────────────────────────────────────────────────────

type SpacedContext = CanvasRenderingContext2D & { letterSpacing?: string };

/** The font's own content area, so a canvas line sits in a CSS line box the way the browser's does. */
export function fontBox(ctx: CanvasRenderingContext2D, size: number, weight: number): { asc: number; desc: number } {
  ctx.save();
  ctx.font = fontOf(size, weight);
  const m = ctx.measureText("Hg");
  ctx.restore();
  return { asc: m.fontBoundingBoxAscent || size * 0.8, desc: m.fontBoundingBoxDescent || size * 0.25 };
}

/** Baseline of a line whose content area is centred in a box (a CSS line box, or a flex row of height `h`). */
export function centredBaseline(ctx: CanvasRenderingContext2D, top: number, h: number, size: number, weight: number): number {
  const { asc, desc } = fontBox(ctx, size, weight);
  return top + (h - (asc + desc)) / 2 + asc;
}

/** Baseline of the first line of a block whose top is `top`, at `lineHeight` (a multiple of size). */
export function lineBaseline(ctx: CanvasRenderingContext2D, top: number, size: number, weight: number, lineHeight: number): number {
  return centredBaseline(ctx, top, size * lineHeight, size, weight);
}

export interface TextOpts {
  size: number;
  weight: number;
  color: string;
  align?: CanvasTextAlign;
  letterSpacing?: number;
}

export function paintText(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, o: TextOpts): void {
  ctx.save();
  ctx.font = fontOf(o.size, o.weight);
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? "left";
  ctx.textBaseline = "alphabetic";
  (ctx as SpacedContext).letterSpacing = `${o.letterSpacing ?? 0}px`;
  ctx.fillText(text, x, baseline);
  ctx.restore();
}

export function textWidth(ctx: CanvasRenderingContext2D, text: string, size: number, weight: number, letterSpacing = 0): number {
  ctx.save();
  ctx.font = fontOf(size, weight);
  (ctx as SpacedContext).letterSpacing = `${letterSpacing}px`;
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

/** One run of a single-line sentence: its own colour and weight (the templates set names heavier than the words around them). */
export interface Span {
  text: string;
  color: string;
  weight?: number;
  /** A name: the part shortened (with an ellipsis) when the line cannot fit at its smallest size. */
  name?: boolean;
}

export interface SpanLine {
  size: number;
  weight: number;
  letterSpacing?: (size: number) => number;
}

function spansWidth(ctx: CanvasRenderingContext2D, spans: Span[], size: number, weight: number, ls: number): number {
  return spans.reduce((w, s) => w + textWidth(ctx, s.text, size, s.weight ?? weight, ls), 0);
}

/**
 * A single line of spans (the templates' white-space: nowrap rows), fitted to
 * `maxW`: shrink by 2px down to `minSize`, then shorten the longest name with
 * an ellipsis. Returns the size and the (possibly shortened) spans.
 */
export function fitSpans(ctx: CanvasRenderingContext2D, spans: Span[], maxW: number, line: SpanLine, minSize: number): { size: number; spans: Span[]; width: number } {
  const lsFor = line.letterSpacing ?? (() => 0);
  let size = line.size;
  while (size > minSize && spansWidth(ctx, spans, size, line.weight, lsFor(size)) > maxW) size -= 2;
  size = Math.max(size, minSize);
  const out = spans.map((s) => ({ ...s }));
  const ls = lsFor(size);
  let width = spansWidth(ctx, out, size, line.weight, ls);
  let guard = 400;
  while (width > maxW && guard-- > 0) {
    const names = out.filter((s) => s.name && s.text.replace(/…$/, "").length > 1);
    if (names.length === 0) break;
    const longest = names.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    const base = longest.text.replace(/…$/, "").trimEnd();
    longest.text = `${base.slice(0, -1).trimEnd()}…`;
    width = spansWidth(ctx, out, size, line.weight, ls);
  }
  return { size, spans: out, width };
}

/** Paint a fitted span line; `x` is the left edge, or the centre / right edge per `align`. */
export function paintSpans(
  ctx: CanvasRenderingContext2D,
  spans: Span[],
  x: number,
  baseline: number,
  size: number,
  weight: number,
  opts: { align?: "left" | "center" | "right"; letterSpacing?: number } = {},
): number {
  const ls = opts.letterSpacing ?? 0;
  const w = spansWidth(ctx, spans, size, weight, ls);
  let cx = opts.align === "center" ? x - w / 2 : opts.align === "right" ? x - w : x;
  for (const s of spans) {
    const sw = s.weight ?? weight;
    paintText(ctx, s.text, cx, baseline, { size, weight: sw, color: s.color, letterSpacing: ls });
    cx += textWidth(ctx, s.text, size, sw, ls);
  }
  return w;
}

export interface Block {
  size: number;
  weight: number;
  /** Line height as a multiple of size. */
  lineHeight: number;
  /** Letter spacing in em (the templates' units). */
  em?: number;
}

/**
 * Wrap tone segments to at most `maxLines` lines of `maxW`. `balance` mimics
 * text-wrap: balance, taking the narrowest measure that keeps the line count.
 */
export function wrapBlock(ctx: CanvasRenderingContext2D, segs: CopySegment[], maxW: number, maxLines: number, b: Block, balance = false): { lines: RichLine[]; truncated: boolean } {
  const measure = measureWith(ctx, (b.em ?? 0) * b.size);
  const font = { size: b.size, weight: b.weight };
  const first = wrapSegments(segs, measure, { maxWidth: maxW, maxLines, font });
  if (!balance || first.truncated || first.lines.length < 2) return first;
  let lo = maxW / first.lines.length;
  let hi = maxW;
  let best = first;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const r = wrapSegments(segs, measure, { maxWidth: mid, maxLines, font });
    if (!r.truncated && r.lines.length === first.lines.length) {
      best = r;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

/**
 * Fit a block: the largest size from `b.size` down to `minSize` (step 2) at
 * which the copy wraps into `maxLines` untruncated; at the floor it ellipsizes.
 */
export function fitBlock(ctx: CanvasRenderingContext2D, segs: CopySegment[], maxW: number, maxLines: number, b: Block, minSize: number, balance = false): { block: Block; lines: RichLine[]; truncated: boolean } {
  for (let size = b.size; size >= minSize; size -= 2) {
    const bb = { ...b, size };
    const r = wrapBlock(ctx, segs, maxW, maxLines, bb, balance);
    if (!r.truncated) return { block: bb, ...r };
  }
  const bb = { ...b, size: minSize };
  return { block: bb, ...wrapBlock(ctx, segs, maxW, maxLines, bb, balance) };
}

/** Paint wrapped lines whose block top is `top`; returns the block's height. `x` is the left edge of a `maxW` measure. */
export function paintBlock(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  lines: RichLine[],
  b: Block,
  x: number,
  top: number,
  maxW: number,
  align: "left" | "center" = "left",
  colorFor: (tone: SegmentTone) => string = (t) => toneInk(ink, t),
): number {
  const lh = b.size * b.lineHeight;
  const first = lineBaseline(ctx, top, b.size, b.weight, b.lineHeight);
  ctx.save();
  ctx.font = fontOf(b.size, b.weight);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  (ctx as SpacedContext).letterSpacing = `${(b.em ?? 0) * b.size}px`;
  lines.forEach((line, i) => {
    const sx = align === "center" ? x + (maxW - line.width) / 2 : x;
    for (const tok of line.tokens) {
      ctx.fillStyle = colorFor(tok.tone);
      ctx.fillText(tok.text, sx + tok.x, first + i * lh);
    }
  });
  ctx.restore();
  return lines.length * lh;
}

// ─── Footer ──────────────────────────────────────────────────────────────

const LINK = { size: 18, weight: 460, letterSpacing: 0.18 };

/** The share link bottom-right on the 48px edges (else dlogos.xyz). Returns its width, so a left line can stop short of it. */
export function drawShareLink(ctx: CanvasRenderingContext2D, ink: Ink, cta: CardCta | null | undefined): number {
  const label = fitSiteLabel(resolveSiteLabel(cta), (t) => textWidth(ctx, t, LINK.size, LINK.weight, LINK.letterSpacing), W - EDGE * 2, siteLabelFor(cta));
  paintText(ctx, label, W - EDGE, centredBaseline(ctx, H - EDGE - 24, 24, LINK.size, LINK.weight), { ...LINK, color: ink.muted, align: "right" });
  return textWidth(ctx, label, LINK.size, LINK.weight, LINK.letterSpacing);
}

/**
 * The bottom-left sentence some templates set beside the link ("Backing
 * {guest} on {podcast}", 20px, names at 460): fitted to the room the link
 * leaves, 24px clear of it.
 */
export function drawFootLine(ctx: CanvasRenderingContext2D, spans: Span[], linkWidth: number): void {
  const room = W - EDGE * 2 - linkWidth - 24;
  const fit = fitSpans(ctx, spans, room, { size: 20, weight: 400 }, 16);
  paintSpans(ctx, fit.spans, EDGE, centredBaseline(ctx, H - EDGE - 24, 24, fit.size, 400), fit.size, 400);
}

/** "{lead} {guest} {mid} {podcast}" as spans: names gold / violet at `nameWeight`, the words muted. */
export function pairSpans(ink: Ink, lead: string, guest: string, mid: string, podcast: string, nameWeight: number, tail = ""): Span[] {
  const spans: Span[] = [];
  if (lead) spans.push({ text: lead, color: ink.muted });
  spans.push({ text: guest, color: ink.gold, weight: nameWeight, name: true });
  spans.push({ text: mid, color: ink.muted });
  spans.push({ text: podcast, color: ink.violet, weight: nameWeight, name: true });
  if (tail) spans.push({ text: tail, color: ink.muted });
  return spans;
}

// ─── Utility ─────────────────────────────────────────────────────────────

/** A CSS `linear-gradient(<deg>)` across a box: the same angle and gradient-line length. */
export function cssLinear(ctx: CanvasRenderingContext2D, deg: number, x: number, y: number, w: number, h: number): CanvasGradient {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
}

/** The first name, for a label under a fan hex. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

// ─── The centred stack ───────────────────────────────────────────────────

/** The 152px pair the centred-stack templates share (invitation, generic, founding pledge, first movers). */
export function stackPair(ink: Ink): PairSpec {
  return {
    size: 152,
    ring: 4.5,
    spacer: 3,
    radii: [31, 26.5, 24],
    gap: 52,
    arrow: 52,
    shadow: { color: ink.dark ? "rgba(0, 0, 0, 0.35)" : ink.markShadow, blur: 36, y: 16 },
  };
}

/**
 * The pair centred over a text block of height `textH`, the two 40px apart and
 * centred together between 84 and H - 60 (the templates' flex column).
 * Returns the text block's top.
 */
export function drawPairStack(ctx: CanvasRenderingContext2D, ink: Ink, img: CandidateImages, names: { guest: string; podcast: string }, textH: number): number {
  const spec = stackPair(ink);
  const top = 84;
  const bottom = H - 60;
  const colH = spec.size + 40 + textH;
  const y = top + (bottom - top - colH) / 2;
  drawPairRow(ctx, ink, img, names, (W - pairWidth(spec)) / 2, y, spec);
  return y + spec.size + 40;
}

export interface RowsFit {
  block: Block;
  rows: RichLine[][];
}

/**
 * Centred headline rows (the templates' white-space: nowrap lines), one size
 * for all. First every row on one line, down to 40px; then the last row may
 * take two lines, down to `minSize`, so a long name wraps rather than shrinks
 * to fine print. At the floor it ellipsizes.
 */
export function fitRows(ctx: CanvasRenderingContext2D, rows: CopySegment[][], maxW: number, b: Block, minSize: number): RowsFit {
  const budgets = [rows.map(() => 1), rows.map((_, i) => (i === rows.length - 1 ? 2 : 1))];
  for (let pass = 0; pass < budgets.length; pass += 1) {
    const floor = pass === 0 ? Math.max(40, minSize) : minSize;
    for (let size = b.size; size >= floor; size -= 2) {
      const bb = { ...b, size };
      const wraps = rows.map((row, i) => wrapBlock(ctx, row, maxW, budgets[pass][i], bb));
      if (wraps.every((w) => !w.truncated)) return { block: bb, rows: wraps.map((w) => w.lines) };
    }
  }
  const bb = { ...b, size: minSize };
  return { block: bb, rows: rows.map((row, i) => wrapBlock(ctx, row, maxW, budgets[1][i], bb).lines) };
}

export function rowsHeight(fit: RowsFit, rowGap: number): number {
  const lines = fit.rows.reduce((n, r) => n + r.length, 0);
  return lines * fit.block.size * fit.block.lineHeight + rowGap * (fit.rows.length - 1);
}

/** Paint fitted rows centred on the card, the first row's box at `top`. Returns the height painted. */
export function paintRows(ctx: CanvasRenderingContext2D, ink: Ink, fit: RowsFit, maxW: number, top: number, rowGap: number): number {
  let y = top;
  fit.rows.forEach((lines, i) => {
    y += paintBlock(ctx, ink, lines, fit.block, (W - maxW) / 2, y, maxW, "center");
    if (i < fit.rows.length - 1) y += rowGap;
  });
  return y - top;
}

// ─── Speaker and podcast families ────────────────────────────────────────

/** A gold-ring person mark of `size` (the templates' padding = ring, then the spacer), with the template's drop shadow when `shadow`. */
export function personSpec(ink: Ink, size: number, ring: number, spacer: number, shadow?: { blur: number; y: number }): MarkSpec {
  return { size, ring, spacer, shadow: shadow ? { color: ink.markShadow, blur: shadow.blur, y: shadow.y } : null };
}

/** A violet show plate: outer radius `r`, the spacer box and the photo inset by the ring and the spacer. */
export function showSpec(ink: Ink, size: number, ring: number, spacer: number, r: number, shadow?: { blur: number; y: number }): MarkSpec {
  return {
    size,
    ring,
    spacer,
    radii: [r, r - ring, r - ring - spacer],
    shadow: shadow ? { color: ink.markShadow, blur: shadow.blur, y: shadow.y } : null,
  };
}

export interface NumeralSpec {
  size: number;
  weight: number;
  /** Letter spacing in em. */
  em: number;
  /** The text-shadow offset (x and y) in the numeral shadow ink. */
  shadow: number;
}

/** A display numeral with its offset violet shadow (text-shadow Npx Npx 0). */
export function paintNumeral(ctx: CanvasRenderingContext2D, ink: Ink, text: string, x: number, baseline: number, n: NumeralSpec, align: CanvasTextAlign = "left"): void {
  const ls = n.em * n.size;
  paintText(ctx, text, x + n.shadow, baseline + n.shadow, { size: n.size, weight: n.weight, color: ink.numeralShadow, letterSpacing: ls, align });
  paintText(ctx, text, x, baseline, { size: n.size, weight: n.weight, color: ink.ink, letterSpacing: ls, align });
}

/** The largest numeral size from `n.size` down (step 4, floor `min`) that fits `maxW`. */
export function fitNumeral(ctx: CanvasRenderingContext2D, text: string, n: NumeralSpec, maxW: number, min: number): NumeralSpec {
  let size = n.size;
  while (size > min && textWidth(ctx, text, size, n.weight, n.em * size) > maxW) size -= 4;
  return { ...n, size: Math.max(size, min) };
}

/** One string fitted to `maxW` (shrink by 2px to `min`, then an ellipsis): the size and the text to paint. */
export function fitLine(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: number, min: number, em = 0): { size: number; text: string } {
  const fit = fitSpans(ctx, [{ text, color: "", name: true }], maxW, { size, weight, letterSpacing: (s) => em * s }, min);
  return { size: fit.size, text: fit.spans[0].text };
}

/**
 * A count and its unit on one baseline ("1,123 votes"): the numeral at
 * `count`, the word muted after a `gap`. `x` is the left edge, or the centre
 * with `center`. Returns the pair's width.
 */
export function paintCountUnit(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  count: string,
  unit: string,
  x: number,
  baseline: number,
  o: { count: TextOpts; unitSize: number; gap: number; center?: boolean },
): number {
  const cw = textWidth(ctx, count, o.count.size, o.count.weight, o.count.letterSpacing ?? 0);
  const uw = textWidth(ctx, unit, o.unitSize, 400);
  const w = cw + o.gap + uw;
  const left = o.center ? x - w / 2 : x;
  paintText(ctx, count, left, baseline, { ...o.count, align: "left" });
  paintText(ctx, unit, left + cw + o.gap, baseline, { size: o.unitSize, weight: 400, color: ink.muted });
  return w;
}

/** The top of a column of height `h` centred between `top` and `bottom` (the templates' flex centring). */
export function centredTop(top: number, bottom: number, h: number): number {
  return top + (bottom - top - h) / 2;
}
