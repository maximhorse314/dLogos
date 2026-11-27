/**
 * The nomination vote card, 2026-10 redesign: the designer's HTML templates
 * ported to canvas. Covers the default, rally, casual and hype tones (gd / gr /
 * gc / gh); the thoughtful tone still draws the older vote-card-3 artwork in
 * draw-nomination.ts until the designer settles it.
 *
 * Two compositions, both 1200x630 on a full-bleed background (the cream art,
 * or the dark field with its glows and arcs drawn here):
 *
 *   "vote"  (default, rally): 184px pair, a chip top-right with up to three fan
 *           hexes and the vote count. From nomination-default-{default,rally}-tone.
 *   "spin"  (casual, hype): 152px pair, no chip. From the spin who-else and
 *           make-it-happen designs, the only casual and hype cards delivered.
 *
 * Every number below is measured off the templates (Playwright, 1200x630).
 * No CTA button: the designs have none, so the admin CTA setting does not apply
 * here. The footer prints the card's share link (`cta.siteLabel`, the
 * dlogos.xyz/d/<alias> short link) or plain dlogos.xyz.
 *
 * Type is set at the designs' weights (460 headline, 540 count). Those are
 * variable-font weights; fontOf routes them to the "AuthorVar" face, and where
 * that face is not loaded the browser picks the nearest static Author weight.
 */

import type { CandidatePalette } from "../shared/palette";
import type { FanMark, NominationCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { fitSiteLabel, formatCount, heroCount, initialsOf, nominationToneHeadline, resolveSiteLabel, siteLabelFor, type CopySegment } from "../shared/copy";
import { wrapSegments } from "../shared/layout";
import { W, H, fontOf, measureWith, measureOne, drawRichText, drawLine, drawWordmark, type AnyImage } from "../shared/draw-shared";
import { drawImageCover, roundedRectPath, fillRoundedRect } from "../shared/draw-utils";
import { createScratchCanvas } from "../shared/scratch";

type Layout = "vote" | "spin";

// ─── Geometry (the templates' numbers) ───────────────────────────────────

const EDGE = 48;
const LOGO_H = 36;
const ARROW = 52;
const PAIR_GAP = 52;
const STACK_GAP = 40;

const HEADLINE_MAX = 52;
const HEADLINE_MIN = 32;
const HEADLINE_LH = 1.1;
const HEADLINE_WEIGHT = 460;
/** The headline's measure: the content box (48px edges) less a small gutter, so a near-fit line never touches the frame. */
const HEADLINE_W = W - 2 * 80;

const GEO: Record<Layout, { mark: number; boxTop: number; boxBottom: number; showRadii: [number, number, number] }> = {
  // Content box top 96 / bottom 64; the show plate's corners 26 / 21.5 / 19.
  vote: { mark: 184, boxTop: 96, boxBottom: H - 64, showRadii: [26, 21.5, 19] },
  // Content box top 84 / bottom 60; corners 31 / 26.5 / 24.
  spin: { mark: 152, boxTop: 84, boxBottom: H - 60, showRadii: [31, 26.5, 24] },
};

const RING = 4.5;
const SPACER = 3;

// ─── Colour, per theme ───────────────────────────────────────────────────

interface Ink {
  base: string;
  ink: string;
  gold: string;
  spinGold: string;
  violet: string;
  muted: string;
  spinMuted: string;
  spacer: string;
  markField: string;
  chipFill: string;
  chipBorder: string;
  chipShadow: string;
  hexMat: string;
  hexCore: string;
  hexInitials: string;
}

const LIGHT: Ink = {
  base: "#FBF8F2",
  ink: "#1C1429",
  gold: "#946A1E",
  spinGold: "#8E6419",
  violet: "#5A3ED4",
  muted: "#6A6178",
  spinMuted: "#665D74",
  spacer: "#FFFFFF",
  markField: "#EFE9DF",
  chipFill: "#FFFFFF",
  chipBorder: "rgba(148, 106, 30, 0.22)",
  chipShadow: "rgba(28, 20, 41, 0.08)",
  hexMat: "#FFFFFF",
  hexCore: "#E6DDD0",
  hexInitials: "#5B4E6B",
};

const DARK: Ink = {
  base: "#0D0A14",
  ink: "#F5F1FA",
  gold: "#F2C66D",
  spinGold: "#F2C66D",
  violet: "#A58CFF",
  muted: "#A9A1BA",
  spinMuted: "#A9A1BA",
  spacer: "#0D0A14",
  markField: "#2A2335",
  chipFill: "#1A1524",
  chipBorder: "rgba(242, 198, 109, 0.22)",
  chipShadow: "rgba(0, 0, 0, 0.35)",
  hexMat: "#1A1524",
  hexCore: "#3A3444",
  hexInitials: "#DCD5E6",
};

const PERSON_RING = [[0, "#C8922E"], [0.45, "#E9B949"], [1, "#FCD77A"]] as const;
const SHOW_RING = [[0, "#A58CFF"], [0.5, "#7B5CFA"], [1, "#6440E8"]] as const;
const HEX_RING = [[0, "#5EEAD4"], [0.5, "#14B8A6"], [1, "#0D9488"]] as const;
const ARROW_STOPS = [[0, "#947845"], [0.4, "#FFCC5F"], [0.7, "#E0C995"], [0.9, "#FFFFFF"]] as const;

// ─── The card ────────────────────────────────────────────────────────────

export function drawNominationVote(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  d: NominationCardData,
  img: CandidateImages,
): void {
  const ink = p.theme === "dark" ? DARK : LIGHT;
  const tone = d.tone ?? "default";
  const layout: Layout = tone === "casual" || tone === "hype" ? "spin" : "vote";
  const gold = layout === "spin" ? ink.spinGold : ink.gold;
  // The headline's tones read from the palette; this card's inks go in.
  const cp: CandidatePalette = { ...p, ink: ink.ink, nameInk: gold, accentStrong: ink.violet };

  drawBackground(ctx, ink, p.theme === "dark", layout, img);
  drawWordmark(ctx, img.wordmark, EDGE, EDGE, LOGO_H);

  const g = GEO[layout];
  const segments = nominationToneHeadline(d);
  const rows = splitHeadline(segments, tone === "rally");
  const plan = planHeadline(ctx, rows);
  const counts = rowLineCounts(ctx, rows, plan);
  const lh = plan.size * HEADLINE_LH;
  const lineCount = counts.reduce((a, b) => a + b, 0);

  // The column (pair, gap, headline) is centred in the content box, as the flex column is.
  const colH = g.mark + STACK_GAP + lineCount * lh;
  const top = g.boxTop + (g.boxBottom - g.boxTop - colH) / 2;

  drawPair(ctx, ink, layout, img, d, top);
  drawHeadline(ctx, cp, rows, plan, counts, top + g.mark + STACK_GAP);

  if (layout === "vote") {
    const votes = heroCount(d.votes);
    // Below the small-count floor no chip is drawn: a launch card carries no number.
    if (votes !== null) drawVoteChip(ctx, ink, formatCount(votes), (d.recentVoters ?? []).slice(0, 3), img.fans ?? []);
  }

  drawSiteLabel(ctx, d, layout === "spin" ? ink.spinMuted : ink.muted);
}

// ─── Background ──────────────────────────────────────────────────────────

function usable(i: AnyImage): i is HTMLImageElement {
  return !!i && !!(i.naturalWidth || i.width);
}

function drawBackground(ctx: CanvasRenderingContext2D, ink: Ink, dark: boolean, layout: Layout, img: CandidateImages): void {
  ctx.fillStyle = dark ? ink.base : layout === "spin" ? "#FBF6EC" : ink.base;
  ctx.fillRect(0, 0, W, H);

  if (usable(img.background)) {
    // An admin background photo under a scrim of the card's base, so the ink keeps its contrast.
    drawImageCover(ctx, img.background, 0, 0, W, H, "center");
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = ink.base;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (!dark && usable(img.cardArt)) {
    drawImageCover(ctx, img.cardArt, 0, 0, W, H, "center");
  }

  if (dark) drawDarkField(ctx, layout);
}

/**
 * The dark template's field, layer by layer: the violet bowl rising from the
 * bottom, the faint violet horizon glow, the violet haze top-left, and (spin
 * designs) a gold pool under the headline.
 * Blurs go through a scratch layer; without one (no DOM) the layer is skipped.
 */
function drawDarkField(ctx: CanvasRenderingContext2D, layout: Layout): void {
  // Violet bowl: a 1400x700 ellipse at (-100, 470), radial from its top centre, blurred 30.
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

  // The horizon: a 1760 circle centred (600, 1400). The template also gives it a
  // gold ring and glow (box-shadow) and a second 1px violet arc, but both sit
  // outside the element's border box and its horizontal mask-image clips them
  // away, so what renders is the inset violet glow, faded at both ends.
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
    // An inset shadow paints only inside its element, then the mask:
    // transparent 8%, opaque 35% to 65%, transparent 92% across the 1760px box.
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

  // Spin designs: a gold pool, 520x120 at (340, 488), blurred 14.
  if (layout === "spin") {
    blurred(ctx, 14, (l) => {
      l.beginPath();
      l.ellipse(600, 548, 260, 60, 0, 0, Math.PI * 2);
      l.clip();
      // CSS ellipse farthest-corner: the 260:60 ellipse through the box corner.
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

  // Violet haze top-left: a 900x420 ellipse at (-340, -260), blurred 80.
  blurred(ctx, 80, (l) => {
    l.beginPath();
    l.ellipse(110, -50, 450, 210, 0, 0, Math.PI * 2);
    l.fillStyle = "rgba(123, 92, 250, 0.12)";
    l.fill();
  });
}

/** Draw `paint` on a layer, optionally post-process it (`after`), then lay it on the card blurred by `blur` px. */
function blurred(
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
  // The blur has to happen before the clip-out, so it takes a second layer.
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

// ─── The pair ────────────────────────────────────────────────────────────

function drawPair(ctx: CanvasRenderingContext2D, ink: Ink, layout: Layout, img: CandidateImages, d: NominationCardData, top: number): void {
  const { mark } = GEO[layout];
  const left = W / 2 - (mark * 2 + ARROW + PAIR_GAP * 2) / 2;
  drawMark(ctx, ink, layout, "person", img.person, d.guest.name, left, top);
  drawArrow(ctx, left + mark + PAIR_GAP, top + mark / 2 - ARROW / 2);
  drawMark(ctx, ink, layout, "show", img.show, d.podcast.name, left + mark + PAIR_GAP * 2 + ARROW, top);
}

/** 4.5px gradient ring, 3px spacer, then the photo (or the mark's initials on a quiet field). */
function drawMark(
  ctx: CanvasRenderingContext2D,
  ink: Ink,
  layout: Layout,
  kind: "person" | "show",
  image: AnyImage,
  name: string,
  x: number,
  y: number,
): void {
  const person = kind === "person";
  const { mark: s, showRadii } = GEO[layout];

  // The shadow: vote cards 0 18 40 black 22%; spin cards 0 16 36, plum 14% on cream, black 35% on dark.
  ctx.save();
  if (layout === "vote") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
  } else {
    ctx.shadowColor = ink === DARK ? "rgba(0, 0, 0, 0.35)" : "rgba(28, 20, 41, 0.14)";
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 16;
  }
  markPath(ctx, person, x, y, s, 0, showRadii[0]);
  const ringFill = cssLinear(ctx, 135, x, y, s, s);
  for (const [o, c] of person ? PERSON_RING : SHOW_RING) ringFill.addColorStop(o, c);
  ctx.fillStyle = ringFill;
  ctx.fill();
  ctx.restore();

  ctx.save();
  markPath(ctx, person, x, y, s, RING, showRadii[1]);
  ctx.fillStyle = ink.spacer;
  ctx.fill();
  const inset = RING + SPACER;
  markPath(ctx, person, x, y, s, inset, showRadii[2]);
  ctx.clip();
  const is = s - inset * 2;
  if (image && (image.naturalWidth || image.width)) {
    drawImageCover(ctx, image, x + inset, y + inset, is, is, person ? "top center" : "center");
  } else {
    ctx.fillStyle = ink.markField;
    ctx.fillRect(x + inset, y + inset, is, is);
    const size = Math.round(is * 0.32);
    drawLine(ctx, initialsOf(name), x + s / 2, y + s / 2 + size * 0.36, {
      size,
      weight: 600,
      color: person ? ink.gold : ink.violet,
      align: "center",
    });
  }
  ctx.restore();
}

/**
 * A mark's outline inset by `inset`: the circle for a person, the plate (corner
 * `radius`) for a show. Inputs passed explicitly, not closed over (g115: the
 * minifier once half-renamed a closure over parameters called more than once).
 */
function markPath(ctx: CanvasRenderingContext2D, person: boolean, x: number, y: number, s: number, inset: number, radius: number): void {
  if (person) {
    ctx.beginPath();
    ctx.arc(x + s / 2, y + s / 2, s / 2 - inset, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, x + inset, y + inset, s - inset * 2, s - inset * 2, radius);
  }
}

/** arrow-clean.svg: two open chevrons, 3.29 stroke, a gold-to-white ramp left to right (53px art drawn at 52). */
function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const s = ARROW / 53;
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

// ─── Headline ────────────────────────────────────────────────────────────

/**
 * Two centred rows. Rally breaks after its lead-in ("The fans are speaking:" /
 * "{guest} on {podcast}"); every other tone breaks before the show. An admin
 * title, which names no show, is one row wrapped to at most two lines.
 */
function splitHeadline(segments: CopySegment[], afterLeadIn: boolean): CopySegment[][] {
  const at = segments.findIndex((s) => s.tone === (afterLeadIn ? "person" : "show"));
  if (at <= 0) return [segments];
  const head = segments
    .slice(0, at)
    .map((s, j, arr) => (j === arr.length - 1 ? { ...s, text: s.text.replace(/\s+$/, "") } : s))
    .filter((s) => s.text.length > 0);
  return [head, segments.slice(at)];
}

const spacing = (size: number) => -0.02 * size;

/** Below this a one-line-per-row headline reads too small; the last row may wrap to two instead. */
const HEADLINE_SINGLE_MIN = 40;

interface HeadlinePlan {
  size: number;
  /** How many lines each row may take, aligned with the rows. */
  maxLines: number[];
}

/**
 * The size (one for every line, 52 down) and line budget at which the headline
 * fits. First each row on one line down to 40px; then the last row (the show,
 * or the pair after rally's lead-in) may take two lines, down to 32px, so a long
 * name wraps rather than shrinks to fine print. An admin title, one row, always
 * has two lines.
 */
function planHeadline(ctx: CanvasRenderingContext2D, rows: CopySegment[][]): HeadlinePlan {
  const budgets = rows.length === 1 ? [[2]] : [rows.map(() => 1), rows.map((_, i) => (i === rows.length - 1 ? 2 : 1))];
  for (let pass = 0; pass < budgets.length; pass += 1) {
    const maxLines = budgets[pass];
    const floor = pass === 0 && budgets.length > 1 ? HEADLINE_SINGLE_MIN : HEADLINE_MIN;
    for (let size = HEADLINE_MAX; size >= floor; size -= 2) {
      if (rows.every((row, i) => !wrapRow(ctx, row, size, maxLines[i]).truncated)) return { size, maxLines };
    }
  }
  return { size: HEADLINE_MIN, maxLines: budgets[budgets.length - 1] };
}

function wrapRow(ctx: CanvasRenderingContext2D, row: CopySegment[], size: number, maxLines: number) {
  return wrapSegments(row, measureWith(ctx, spacing(size)), { maxWidth: HEADLINE_W, maxLines, font: { size, weight: HEADLINE_WEIGHT } });
}

/** How many lines each row actually takes under the plan. */
function rowLineCounts(ctx: CanvasRenderingContext2D, rows: CopySegment[][], plan: HeadlinePlan): number[] {
  return rows.map((row, i) => wrapRow(ctx, row, plan.size, plan.maxLines[i]).lines.length);
}

function drawHeadline(ctx: CanvasRenderingContext2D, p: CandidatePalette, rows: CopySegment[][], plan: HeadlinePlan, counts: number[], top: number): void {
  const { size } = plan;
  const lh = size * HEADLINE_LH;
  const { asc, desc } = fontBox(ctx, size, HEADLINE_WEIGHT);
  // Each line sits in a CSS line box: the font's content area centred in `lh`.
  const toBaseline = (lh - (asc + desc)) / 2 + asc;
  const x = (W - HEADLINE_W) / 2;
  let line = 0;
  rows.forEach((row, i) => {
    drawRichText(ctx, p, row, {
      x, y: top + line * lh + toBaseline, maxWidth: HEADLINE_W, maxLines: plan.maxLines[i],
      maxSize: size, minSize: size, weight: HEADLINE_WEIGHT, lineHeight: HEADLINE_LH, letterSpacing: spacing(size), align: "center",
    });
    line += counts[i];
  });
}

/** The font's own line box, so text sits in a CSS line box the way the template's does. */
function fontBox(ctx: CanvasRenderingContext2D, size: number, weight: number): { asc: number; desc: number } {
  ctx.save();
  ctx.font = fontOf(size, weight);
  const m = ctx.measureText("Hg");
  ctx.restore();
  return { asc: m.fontBoundingBoxAscent || size * 0.8, desc: m.fontBoundingBoxDescent || size * 0.25 };
}

// ─── Count chip ──────────────────────────────────────────────────────────

const CHIP_TOP = 40;
const CHIP_H = 52;
const HEX_W = 36;
const HEX_H = 40;
const HEX_STEP = 28;
const COUNT = { size: 30, weight: 540, letterSpacing: -0.6 };
const UNIT = { size: 14, weight: 540, letterSpacing: 1.96 };

/**
 * Top-right pill: up to three fan hexes overlapping by 8px, then the count over
 * the "VOTES" unit on one baseline. Without recent voters the hexes go and the
 * pill keeps 20px of padding both sides.
 */
function drawVoteChip(ctx: CanvasRenderingContext2D, ink: Ink, count: string, fans: FanMark[], fanImages: AnyImage[]): void {
  const countW = measureOne(ctx, count, COUNT);
  const unitW = measureOne(ctx, "VOTES", UNIT);
  const hexesW = fans.length > 0 ? HEX_W + HEX_STEP * (fans.length - 1) : 0;
  const padL = fans.length > 0 ? 8 : 20;
  const w = padL + (hexesW ? hexesW + 14 : 0) + countW + 8 + unitW + 20;
  const right = W - EDGE;
  const left = right - w;

  ctx.save();
  ctx.shadowColor = ink.chipShadow;
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  fillRoundedRect(ctx, left, CHIP_TOP, w, CHIP_H, CHIP_H / 2, ink.chipFill);
  ctx.restore();
  ctx.save();
  roundedRectPath(ctx, left + 0.5, CHIP_TOP + 0.5, w - 1, CHIP_H - 1, CHIP_H / 2 - 0.5);
  ctx.strokeStyle = ink.chipBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  fans.forEach((f, i) => drawFanHex(ctx, ink, fanImages[i], f.name, left + padL + i * HEX_STEP, CHIP_TOP + (CHIP_H - HEX_H) / 2));

  // Count and unit share a baseline; the count's 30px line box is centred in the pill.
  const { asc, desc } = fontBox(ctx, COUNT.size, COUNT.weight);
  const baseline = CHIP_TOP + (CHIP_H - COUNT.size) / 2 + (COUNT.size - (asc + desc)) / 2 + asc;
  const countX = left + padL + (hexesW ? hexesW + 14 : 0);
  drawLine(ctx, count, countX, baseline, { ...COUNT, color: ink.gold });
  drawLine(ctx, "VOTES", countX + countW + 8, baseline, { ...UNIT, color: ink.muted });
}

/** The template's rounded hex (100x100 art, stretched to w x h). */
function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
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

/** One fan: a mat hex in the pill's colour (36x40), the teal ring (32x36), the photo or initials core (27x30.4). */
function drawFanHex(ctx: CanvasRenderingContext2D, ink: Ink, image: AnyImage, name: string, x: number, y: number): void {
  ctx.save();
  hexPath(ctx, x, y, HEX_W, HEX_H);
  ctx.fillStyle = ink.hexMat;
  ctx.fill();
  hexPath(ctx, x + 2, y + 2, 32, 36);
  const teal = cssLinear(ctx, 135, x + 2, y + 2, 32, 36);
  for (const [o, c] of HEX_RING) teal.addColorStop(o, c);
  ctx.fillStyle = teal;
  ctx.fill();
  const cx = x + 4.5;
  const cy = y + 4.8;
  hexPath(ctx, cx, cy, 27, 30.4);
  ctx.clip();
  if (image && (image.naturalWidth || image.width)) {
    drawImageCover(ctx, image, cx, cy, 27, 30.4, "top center");
  } else {
    ctx.fillStyle = ink.hexCore;
    ctx.fillRect(cx, cy, 27, 30.4);
    const { asc, desc } = fontBox(ctx, 12, 600);
    drawLine(ctx, initialsOf(name), x + HEX_W / 2, y + (HEX_H - (asc + desc)) / 2 + asc, { size: 12, weight: 600, color: ink.hexInitials, align: "center" });
  }
  ctx.restore();
}

// ─── Footer ──────────────────────────────────────────────────────────────

const LABEL = { size: 18, weight: 460, letterSpacing: 0.18 };

/** Bottom-right, on the 48px edges: the card's short link, else dlogos.xyz. */
function drawSiteLabel(ctx: CanvasRenderingContext2D, d: NominationCardData, color: string): void {
  const label = fitSiteLabel(resolveSiteLabel(d.cta), (t) => measureOne(ctx, t, LABEL), W - EDGE * 2, siteLabelFor(d.cta));
  const { asc, desc } = fontBox(ctx, LABEL.size, LABEL.weight);
  const boxTop = H - EDGE - 24;
  drawLine(ctx, label, W - EDGE, boxTop + (24 - (asc + desc)) / 2 + asc, { ...LABEL, color, align: "right" });
}

// ─── Utility ─────────────────────────────────────────────────────────────

/** A CSS `linear-gradient(<deg>)` across a box: the same angle and gradient-line length. */
function cssLinear(ctx: CanvasRenderingContext2D, deg: number, x: number, y: number, w: number, h: number): CanvasGradient {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
}
