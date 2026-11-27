/**
 * ONE FAN'S PLEDGE, three ways, on the 2026-10 pledge designs (cream and dark):
 *
 *   cause    "pledge-fan": the backer's hex >> the cause tile, then
 *            "{Name} pledged {$X}" / "to {cause}" and the pairing beneath;
 *            the speaker >> show pair sits small, top-right
 *   figure   "pledge-to-cause": "I PLEDGED" over the amount set large, the
 *            cause tile beside "to {cause}", then the pairing; the small pair
 *            top-right again
 *   pair     "pledge-amount": "PLEDGED", the amount and the pairing on the
 *            left, the speaker >> show pair large on the right
 *
 * Measured from the designer's HTML (1200x630): the share link bottom-right,
 * no button whatever the admin CTA says, the cream field or the drawn dark one.
 * Every string comes from `pledgeCopy.ts`. A private backer draws no name and no
 * photo, never a stand-in: the cause card then stands the tile alone and the
 * lead reads "Pledged {$X}". A hidden figure drops the amount from the lead (the
 * figure and pair cards are not offered without one, per availability.ts).
 *
 * THE FIGURE NEVER CLIPS AND IS NEVER SQUEEZED. It is measured with its own
 * tracking and stepped down (`fitNumeral`) until it fits its band; nothing here
 * passes a maxWidth to fillText, which would scale the glyphs instead.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationPledgeCardData, PledgeBeneficiary } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment, SegmentTone } from "../shared/copy";
import { initialsOf } from "../shared/copy";
import { fontOf, type AnyImage } from "../shared/draw-shared";
import {
  EDGE,
  W,
  centredBaseline,
  centredTop,
  cssLinear,
  drawArrow,
  drawGround,
  drawLogo,
  drawMark,
  drawShareLink,
  fitBlock,
  fitNumeral,
  fitRows,
  fitSpans,
  hexPath,
  inkFor,
  lineBaseline,
  paintBlock,
  paintSpans,
  paintText,
  rowsHeight,
  textWidth,
  type Ink,
  type MarkSpec,
  type NumeralSpec,
  type Span,
} from "../shared/draw-redesign";
import { PLEDGE_EYEBROW, PLEDGE_FIGURE_EYEBROW, pledgeAmountLabel, pledgeCaption, pledgeCauseLead, pledgeToCause } from "./pledgeCopy";
import { organizationInitials } from "@/lib/pledging/organizationLogo";
import { drawImageCover, roundedRectPath } from "../shared/draw-utils";

// ─── The pledge inks over the shared ones ────────────────────────────────

interface PledgeInk {
  /** The beneficiary blue for the cause's name. */
  cause: string;
  /** The small uppercase eyebrow. */
  eyebrow: string;
  /** The cause tile's ring (linear-gradient 135deg). */
  causeRing: readonly [string, string, string];
  glow: string;
}

const CREAM: PledgeInk = {
  cause: "#2F5FD0",
  eyebrow: "#7A5512",
  causeRing: ["#9DBBFF", "#5B87F0", "#2F5FD0"],
  glow: "rgba(233, 185, 73, 0.20)",
};
const DARK: PledgeInk = {
  cause: "#8AAEFF",
  eyebrow: "#F2C66D",
  causeRing: ["#B4CBFF", "#6E95F2", "#3E6BDB"],
  glow: "rgba(242, 198, 109, 0.13)",
};

function pledgeInk(ink: Ink): PledgeInk {
  return ink.dark ? DARK : CREAM;
}

/** The segment tones in these designs: the figure is gold (money), the cause blue. */
function colorFor(ink: Ink, pi: PledgeInk): (tone: SegmentTone) => string {
  return (tone) => {
    switch (tone) {
      case "person":
      case "money":
        return ink.gold;
      case "show":
        return ink.violet;
      case "muted":
        return ink.muted;
      case "cause":
        return pi.cause;
      default:
        return ink.ink;
    }
  };
}

/** Tone segments as spans, names (and the cause) marked shortenable. */
function toSpans(segs: CopySegment[], color: (tone: SegmentTone) => string, nameWeight?: number): Span[] {
  return segs.map((s) => {
    const name = s.tone === "person" || s.tone === "show" || s.tone === "cause";
    return { text: s.text, color: color(s.tone), weight: name ? nameWeight : undefined, name };
  });
}

// ─── Pieces ──────────────────────────────────────────────────────────────

/** radial-gradient(circle, colour 0%, transparent 68%) in a w x h box with border-radius 50%. */
function drawBoxGlow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(w / 2, h / 2));
  g.addColorStop(0, color);
  g.addColorStop(0.68, color.replace(/[\d.]+\)$/, "0)"));
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

/** arrow-cream.svg redrawn (the cream designs' darker gold chevrons, 3.6 stroke on 53px art). Dark keeps the shared arrow. */
function drawPledgeArrow(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, size: number): void {
  if (ink.dark) return drawArrow(ctx, x, y, size);
  const s = size / 53;
  const g = ctx.createLinearGradient(x + 6.65 * s, 0, x + 45.1 * s, 0);
  g.addColorStop(0, "#7A5A1C");
  g.addColorStop(0.5, "#A97A24");
  g.addColorStop(1, "#C8922E");
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.6 * s;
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

interface PairRow {
  person: MarkSpec;
  show: MarkSpec;
  gap: number;
  arrow: number;
}

function pairRowWidth(r: PairRow): number {
  return r.person.size + r.show.size + r.arrow + r.gap * 2;
}

/** Speaker, arrow, show; `x` the left edge, `y` the marks' top. */
function drawPair(ctx: CanvasRenderingContext2D, ink: Ink, img: CandidateImages, d: NominationPledgeCardData, x: number, y: number, r: PairRow): void {
  drawMark(ctx, ink, "person", img.person, d.guest.name, x, y, r.person);
  const ax = x + r.person.size + r.gap;
  drawPledgeArrow(ctx, ink, ax, y + r.person.size / 2 - r.arrow / 2, r.arrow);
  drawMark(ctx, ink, "show", img.show, d.podcast.name, ax + r.arrow + r.gap, y, r.show);
}

/** The 92px pair the cause and figure cards set top-right (right 48, top 36). */
function smallPair(): PairRow {
  return {
    person: { size: 92, ring: 2.5, spacer: 2 },
    show: { size: 92, ring: 2.5, spacer: 2, radii: [22, 19.5, 18] },
    gap: 28,
    arrow: 36,
  };
}

function drawSmallPair(ctx: CanvasRenderingContext2D, ink: Ink, img: CandidateImages, d: NominationPledgeCardData): void {
  const r = smallPair();
  drawPair(ctx, ink, img, d, W - EDGE - pairRowWidth(r), 36, r);
}

interface TileSpec {
  size: number;
  ring: number;
  spacer: number;
  radii: [number, number, number];
  shadow: boolean;
}

/**
 * The cause tile: the beneficiary-blue ring, the spacer, then a WHITE field in
 * both themes carrying the logo. An every.org logo is artwork for a white
 * ground and a charity's mark is not ours to recolour, so it is CONTAIN-fit,
 * never cropped; a missing logo draws the organization's initials in the cause
 * blue, never another entity's picture.
 */
function drawCauseTile(ctx: CanvasRenderingContext2D, ink: Ink, pi: PledgeInk, logo: AnyImage, beneficiary: PledgeBeneficiary, x: number, y: number, t: TileSpec): void {
  const s = t.size;
  ctx.save();
  if (t.shadow) {
    ctx.shadowColor = ink.markShadow;
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 18;
  }
  roundedRectPath(ctx, x, y, s, s, t.radii[0]);
  const ring = cssLinear(ctx, 135, x, y, s, s);
  ring.addColorStop(0, pi.causeRing[0]);
  ring.addColorStop(0.5, pi.causeRing[1]);
  ring.addColorStop(1, pi.causeRing[2]);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x + t.ring, y + t.ring, s - t.ring * 2, s - t.ring * 2, t.radii[1]);
  ctx.fillStyle = ink.spacer;
  ctx.fill();
  const inset = t.ring + t.spacer;
  const is = s - inset * 2;
  roundedRectPath(ctx, x + inset, y + inset, is, is, t.radii[2]);
  ctx.clip();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(x + inset, y + inset, is, is);
  if (logo && (logo.naturalWidth || logo.width)) {
    const pad = Math.round(is * 0.06);
    const inner = is - pad * 2;
    const nw = logo.naturalWidth || logo.width;
    const nh = logo.naturalHeight || logo.height;
    const scale = Math.min(inner / nw, inner / nh);
    const dw = nw * scale;
    const dh = nh * scale;
    ctx.drawImage(logo, x + inset + pad + (inner - dw) / 2, y + inset + pad + (inner - dh) / 2, dw, dh);
  } else {
    const size = Math.round(is * 0.34);
    paintText(ctx, organizationInitials(beneficiary.name), x + s / 2, centredBaseline(ctx, y, s, size, 600), {
      size,
      weight: 600,
      color: CREAM.cause,
      align: "center",
    });
  }
  ctx.restore();
}

/** The backer's teal hex (132 x 144), the spacer, then the photo or initials. */
function drawBackerHex(ctx: CanvasRenderingContext2D, ink: Ink, image: AnyImage, name: string, x: number, y: number): void {
  const w = 132;
  const h = 144;
  ctx.save();
  hexPath(ctx, x, y, w, h);
  const teal = cssLinear(ctx, 135, x, y, w, h);
  teal.addColorStop(0, "#5EEAD4");
  teal.addColorStop(0.5, "#14B8A6");
  teal.addColorStop(1, "#0D9488");
  ctx.fillStyle = teal;
  ctx.fill();
  hexPath(ctx, x + (w - 126) / 2, y + (h - 137.5) / 2, 126, 137.5);
  ctx.fillStyle = ink.spacer;
  ctx.fill();
  const cw = 122;
  const ch = 133.1;
  const cx = x + (w - cw) / 2;
  const cy = y + (h - ch) / 2;
  hexPath(ctx, cx, cy, cw, ch);
  ctx.clip();
  if (image && (image.naturalWidth || image.width)) {
    drawImageCover(ctx, image, cx, cy, cw, ch, "top center");
  } else {
    ctx.fillStyle = ink.hexCore;
    ctx.fillRect(cx, cy, cw, ch);
    paintText(ctx, initialsOf(name), x + w / 2, centredBaseline(ctx, y, h, 40, 600), {
      size: 40,
      weight: 600,
      color: ink.hexInitials,
      align: "center",
      letterSpacing: 0.8,
    });
  }
  ctx.restore();
}

/** The uppercase eyebrow (22px, 540, tracked 0.16em). `x` is the centre, or the left edge with `align` left. */
function paintEyebrow(ctx: CanvasRenderingContext2D, pi: PledgeInk, text: string, x: number, top: number, align: CanvasTextAlign): void {
  paintText(ctx, text, x, lineBaseline(ctx, top, 22, 540, 1), { size: 22, weight: 540, color: pi.eyebrow, align, letterSpacing: 22 * 0.16 });
}

/** The caption line (the pairing), fitted to one line: shrink, then shorten a name. */
function captionFit(ctx: CanvasRenderingContext2D, d: NominationPledgeCardData, color: (tone: SegmentTone) => string, maxW: number, size: number, min: number) {
  return fitSpans(ctx, toSpans(pledgeCaption(d), color, 460), maxW, { size, weight: 400 }, min);
}

const COLUMN = { top: 112, bottom: 542 };
const BAND_W = W - 2 * (EDGE + 32);

/* ── 1. The cause card (pledge-fan) ──────────────────────────────────── */

const LEAD = { size: 52, weight: 460, lineHeight: 1.12, em: -0.02 };

export function drawPledgeCause(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeCardData, img: CandidateImages): void {
  const beneficiary = d.beneficiary;
  if (!beneficiary) return;
  const ink = inkFor(p);
  const pi = pledgeInk(ink);
  const color = colorFor(ink, pi);

  drawGround(ctx, ink, img, { pool: true });
  drawBoxGlow(ctx, 310, 20, 580, 420, pi.glow);
  drawSmallPair(ctx, ink, img, d);
  drawLogo(ctx, img);

  // Two rows at one size, each on its own line; a very long cause may take a second line.
  const rows = fitRows(ctx, [pledgeCauseLead(d), pledgeToCause(beneficiary)], BAND_W, LEAD, 32);
  const caption = captionFit(ctx, d, color, BAND_W, 24, 18);
  const rowH = 144;
  const textH = rowsHeight(rows, 0);
  const colH = rowH + 36 + textH + 18 + 24 * 1.35;
  const top = centredTop(COLUMN.top, COLUMN.bottom, colH);

  // The backer >> the cause; a private backer leaves the tile alone, centred.
  const tile: TileSpec = { size: 140, ring: 3, spacer: 2, radii: [34, 31, 29], shadow: true };
  if (d.backer) {
    const rowW = 132 + 28 + 40 + 28 + tile.size;
    const left = (W - rowW) / 2;
    drawBackerHex(ctx, ink, img.fans?.[0] ?? null, d.backer.name, left, top);
    drawPledgeArrow(ctx, ink, left + 132 + 28, top + rowH / 2 - 20, 40);
    drawCauseTile(ctx, ink, pi, img.thumb, beneficiary, left + 132 + 28 + 40 + 28, top + (rowH - tile.size) / 2, tile);
  } else {
    drawCauseTile(ctx, ink, pi, img.thumb, beneficiary, (W - tile.size) / 2, top + (rowH - tile.size) / 2, tile);
  }

  const textTop = top + rowH + 36;
  let y = textTop;
  rows.rows.forEach((lines) => {
    y += paintBlock(ctx, ink, lines, rows.block, (W - BAND_W) / 2, y, BAND_W, "center", color);
  });
  paintSpans(ctx, caption.spans, W / 2, lineBaseline(ctx, textTop + textH + 18, caption.size, 400, 1.35), caption.size, 400, { align: "center" });

  drawShareLink(ctx, ink, d.cta);
}

/* ── 2. The figure (pledge-to-cause) ─────────────────────────────────── */

const FIGURE: NumeralSpec = { size: 168, weight: 540, em: -0.045, shadow: 0 };
const FIGURE_MIN = 72;

/** The figure in its gold (a 135deg ramp on cream, flat gold on dark), centred on `cx`. */
function paintFigure(ctx: CanvasRenderingContext2D, ink: Ink, text: string, cx: number, boxTop: number, n: NumeralSpec): void {
  const ls = n.em * n.size;
  const tw = textWidth(ctx, text, n.size, n.weight, ls);
  const baseline = lineBaseline(ctx, boxTop, n.size, n.weight, 0.9);
  let fill: string | CanvasGradient = ink.gold;
  if (!ink.dark) {
    // background-clip: text over the element box (the text plus 0 8px 4px padding).
    const g = cssLinear(ctx, 135, cx - tw / 2 - 8, boxTop, tw + 16, n.size * 0.9 + 4);
    g.addColorStop(0, "#B07A1E");
    g.addColorStop(0.55, "#D9A441");
    g.addColorStop(1, "#C8922E");
    fill = g;
  }
  ctx.save();
  ctx.font = fontOf(n.size, n.weight);
  ctx.fillStyle = fill;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${ls}px`;
  ctx.fillText(text, cx, baseline);
  ctx.restore();
}

export function drawPledgeFigure(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeCardData, img: CandidateImages): void {
  if (d.amountCents === null) return;
  const ink = inkFor(p);
  const pi = pledgeInk(ink);
  const color = colorFor(ink, pi);

  drawGround(ctx, ink, img, { pool: true });
  drawBoxGlow(ctx, 290, 60, 620, 620, pi.glow);
  drawSmallPair(ctx, ink, img, d);
  drawLogo(ctx, img);

  const figure = pledgeAmountLabel(d.amountCents);
  const n = fitNumeral(ctx, figure, FIGURE, BAND_W, FIGURE_MIN);
  const figureH = n.size * 0.9 + 4;

  // "to {cause}" beside its tile, one line: the cause shrinks, then shortens.
  const tile: TileSpec = { size: 56, ring: 2, spacer: 2, radii: [14, 12, 10], shadow: false };
  const cause = d.beneficiary
    ? fitSpans(ctx, toSpans(pledgeToCause(d.beneficiary), color), BAND_W - tile.size - 18, { size: 40, weight: 460, letterSpacing: (s) => -0.015 * s }, 24)
    : null;
  const caption = captionFit(ctx, d, color, BAND_W, 24, 18);

  const colH = 22 + 20 + figureH + (cause ? 28 + tile.size : 0) + 24 + 24 * 1.35;
  const top = centredTop(120, COLUMN.bottom, colH);

  paintEyebrow(ctx, pi, PLEDGE_FIGURE_EYEBROW, W / 2, top, "center");
  const figureTop = top + 22 + 20;
  paintFigure(ctx, ink, figure, W / 2, figureTop, n);

  let y = figureTop + figureH;
  if (cause && d.beneficiary) {
    y += 28;
    const rowW = tile.size + 18 + cause.width;
    const left = (W - rowW) / 2;
    drawCauseTile(ctx, ink, pi, img.thumb, d.beneficiary, left, y, tile);
    paintSpans(ctx, cause.spans, left + tile.size + 18, centredBaseline(ctx, y, tile.size, cause.size, 460), cause.size, 460, { letterSpacing: -0.015 * cause.size });
    y += tile.size;
  }
  paintSpans(ctx, caption.spans, W / 2, lineBaseline(ctx, y + 24, caption.size, 400, 1.35), caption.size, 400, { align: "center" });

  drawShareLink(ctx, ink, d.cta);
}

/* ── 3. The pair (pledge-amount) ─────────────────────────────────────── */

const PAIR_FIGURE: NumeralSpec = { size: 136, weight: 540, em: -0.045, shadow: 5 };
const LEFT_W = 620;

export function drawPledgePair(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeCardData, img: CandidateImages): void {
  if (d.amountCents === null) return;
  const ink = inkFor(p);
  const pi = pledgeInk(ink);
  const color = colorFor(ink, pi);

  drawGround(ctx, ink, img, { pool: true });
  drawBoxGlow(ctx, 620, 50, 620, 620, pi.glow);
  drawLogo(ctx, img);

  // The pair, large, right-aligned on the 48px edge and centred in the column.
  const shadow = { color: ink.markShadow, blur: 40, y: 18 };
  const r: PairRow = {
    person: { size: 164, ring: 3, spacer: 2, shadow },
    show: { size: 164, ring: 3, spacer: 2, radii: [39, 36, 34], shadow },
    gap: 28,
    arrow: 40,
  };
  drawPair(ctx, ink, img, d, W - EDGE - pairRowWidth(r), centredTop(COLUMN.top, COLUMN.bottom, 164), r);

  const figure = pledgeAmountLabel(d.amountCents);
  const n = fitNumeral(ctx, figure, PAIR_FIGURE, LEFT_W, 64);
  const figureH = n.size * 0.9;
  // The pairing: one line at 28px (names at 460) down to 24; past that, two
  // balanced lines (text-wrap: balance in 580), shrinking before it ellipsizes.
  const oneLine = captionFit(ctx, d, color, 580, 28, 24);
  const fitsOne = oneLine.width <= 580 && !oneLine.spans.some((s) => s.text.endsWith("…"));
  const cap = fitsOne ? null : fitBlock(ctx, pledgeCaption(d), 580, 2, { size: 28, weight: 400, lineHeight: 1.35 }, 20, true);
  const capH = cap ? cap.lines.length * cap.block.size * 1.35 : oneLine.size * 1.35;

  const colH = 22 + 24 + figureH + 28 + capH;
  const top = centredTop(COLUMN.top, COLUMN.bottom, colH);
  paintEyebrow(ctx, pi, PLEDGE_EYEBROW, EDGE, top, "left");
  const figureTop = top + 22 + 24;
  const ls = n.em * n.size;
  const baseline = lineBaseline(ctx, figureTop, n.size, n.weight, 0.9);
  paintText(ctx, figure, EDGE + n.shadow, baseline + n.shadow, { size: n.size, weight: n.weight, color: ink.numeralShadow, letterSpacing: ls });
  paintText(ctx, figure, EDGE, baseline, { size: n.size, weight: n.weight, color: ink.ink, letterSpacing: ls });
  const capTop = figureTop + figureH + 28;
  if (cap) paintBlock(ctx, ink, cap.lines, cap.block, EDGE, capTop, 580, "left", color);
  else paintSpans(ctx, oneLine.spans, EDGE, lineBaseline(ctx, capTop, oneLine.size, 400, 1.35), oneLine.size, 400);

  drawShareLink(ctx, ink, d.cta);
}
