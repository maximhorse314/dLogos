/**
 * Candidate 1 — NOMINATION DEFAULT, the vote card (and its four tone variants,
 * gd / gc / gt / gr / gh).
 *
 * Drawn to the approved vote-card-3 artwork: a warm framed card on a dotted
 * field, the person » show pair centred with the gold chevron close between
 * them, the real vote count in a chip top-right, a centred two-line headline
 * ("Get {guest} on" / "{podcast}"), a pill button and the site label centred
 * below it. Every coordinate below is the artwork's, offset by the frame's 22px
 * inset. The artwork's colours are this card's own (a deeper gold and violet
 * than the register's tokens), so they live here per theme rather than in the
 * shared palette the other families draw from. Below the small-count floor no
 * chip is drawn: a launch card carries no number.
 */

import type { CandidatePalette } from "../shared/palette";
import { VOTE_GOLD } from "../shared/palette";
import type { NominationCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { CTA_MAKE_IT_HAPPEN, nominationToneHeadline, formatCount, heroCount, initialsOf, type CopySegment } from "../shared/copy";
import { wrapSegments } from "../shared/layout";
import { W, H, fontOf, measureWith, measureOne, drawRichText, drawLine, drawWordmark, drawStackedFooter, type AnyImage } from "../shared/draw-shared";
import { drawImageCover, roundedRectPath, fillRoundedRect } from "../shared/draw-utils";
import { createScratchCanvas } from "../shared/scratch";
import { drawNominationVote } from "./draw-nomination-vote";

// ─── Geometry (the artwork's numbers) ────────────────────────────────────

const INSET = 22;
const CARD_W = W - INSET * 2;
const CARD_H = H - INSET * 2;
const CARD_R = 30;
/** Card-space → canvas. */
const at = (v: number) => INSET + v;

const MARK = 166;
const MARK_GAP = 26;
const CHEVRON = 54;
const PAIR_TOP = at(110);
const PAIR_CY = PAIR_TOP + MARK / 2;

const HEADLINE_TOP = at(312);
const HEADLINE_X = at(100);
const HEADLINE_W = CARD_W - 200;
const HEADLINE_MAX = 54;
const HEADLINE_MIN = 32;
const HEADLINE_LH = 1.1;

/**
 * The artwork's geometry, for the families drawn on this chassis (the three
 * pledge templates in `draw-pledge-card.ts`): the same inset, the same mark
 * size, the same headline band, so they sit beside the vote card in the rally
 * deck as the same object. Read-only; the numbers above stay the source.
 */
export const VOTE_CARD = Object.freeze({
  inset: INSET,
  at,
  cardW: CARD_W,
  cardH: CARD_H,
  mark: MARK,
  markGap: MARK_GAP,
  chevron: CHEVRON,
  pairTop: PAIR_TOP,
  headlineTop: HEADLINE_TOP,
  headlineX: HEADLINE_X,
  headlineW: HEADLINE_W,
  headlineMax: HEADLINE_MAX,
  headlineMin: HEADLINE_MIN,
  headlineLineHeight: HEADLINE_LH,
});

// ─── Colour, per theme ───────────────────────────────────────────────────

export interface VoteCardInk {
  field: [string, string];
  fieldDot: string;
  card: [string, string, string];
  cardBorder: string;
  cardShadow: string;
  cardDot: string;
  goldRing: string;
  violetRing: string;
  discRing: string;
  /** rgb triple the centre lifts are painted in. */
  lift: string;
  liftAlpha: number;
  vignette: string;
  pairShadow: string;
  topFade: string;
  ink: string;
  gold: string;
  violet: string;
  muted: string;
  hairline: string;
  chipFill: string;
  chipBorder: string;
  chipShadow: string;
  personField: [string, string];
  showField: [string, string];
  /** The 2px edge along the card's top: two rgb triples, faded in from the left and out to the right. */
  edge: { from: string; to: string };
}

const LIGHT: VoteCardInk = {
  field: ["#F5EBDC", "#EFE3D1"],
  fieldDot: "rgba(23, 18, 37, 0.085)",
  card: ["#FDFBF7", "#FCF7F0", "#F8F1E5"],
  cardBorder: "rgba(186, 158, 113, 0.36)",
  cardShadow: "rgba(96, 72, 40, 0.15)",
  cardDot: "rgba(23, 18, 37, 0.06)",
  goldRing: "rgba(200, 138, 23, 0.17)",
  violetRing: "rgba(130, 107, 255, 0.2)",
  discRing: "rgba(200, 138, 23, 0.16)",
  lift: "255, 253, 249",
  liftAlpha: 0.94,
  vignette: "rgba(122, 92, 48, 0.09)",
  pairShadow: "rgba(122, 92, 48, 0.16)",
  topFade: "rgba(255, 255, 255, 0.8)",
  ink: "#171225",
  gold: VOTE_GOLD.light,
  violet: "#6349D2",
  muted: "#615A70",
  hairline: "rgba(23, 18, 37, 0.2)",
  chipFill: "rgba(255, 255, 255, 0.78)",
  chipBorder: "rgba(130, 107, 255, 0.24)",
  chipShadow: "rgba(96, 72, 40, 0.10)",
  personField: ["#F3EADC", "#E7DACA"],
  showField: ["#EDE7FC", "#DFD6F6"],
  edge: { from: "214, 146, 12", to: "130, 107, 255" },
};

/** The same composition on the register's dark canvas: the lifts become a faint violet, the rings keep their hue. */
const DARK: VoteCardInk = {
  field: ["#0c0914", "#120d1d"],
  fieldDot: "rgba(255, 255, 255, 0.05)",
  card: ["#1c1629", "#171226", "#120e1e"],
  cardBorder: "rgba(227, 189, 106, 0.2)",
  cardShadow: "rgba(0, 0, 0, 0.45)",
  cardDot: "rgba(255, 255, 255, 0.045)",
  goldRing: "rgba(227, 189, 106, 0.14)",
  violetRing: "rgba(165, 148, 255, 0.17)",
  discRing: "rgba(227, 189, 106, 0.12)",
  lift: "58, 46, 92",
  liftAlpha: 0.55,
  vignette: "rgba(0, 0, 0, 0.3)",
  pairShadow: "rgba(0, 0, 0, 0.4)",
  topFade: "rgba(255, 255, 255, 0.04)",
  ink: "#f1ecf7",
  gold: VOTE_GOLD.dark,
  violet: "#B3A4FF",
  muted: "#a89dba",
  hairline: "rgba(255, 255, 255, 0.22)",
  chipFill: "rgba(255, 255, 255, 0.06)",
  chipBorder: "rgba(165, 148, 255, 0.32)",
  chipShadow: "rgba(0, 0, 0, 0.35)",
  personField: ["#2c2338", "#231b30"],
  showField: ["#251e3d", "#1d1733"],
  edge: { from: "214, 146, 12", to: "130, 107, 255" },
};

/** The vote card's own colours for a theme, for the families that share its chassis. */
export function voteCardInk(theme: CandidatePalette["theme"]): VoteCardInk {
  return theme === "dark" ? DARK : LIGHT;
}

const PERSON_RING = ["#FFEECA", "#EAB655", "#C79A3E"] as const;
const SHOW_RING = ["#B9A7FF", "#7963F5", "#5A46C8"] as const;
const CHEVRON_STOPS = ["#FFEAC0", "#D6920C"] as const;

// ─── The card ────────────────────────────────────────────────────────────

export function drawNominationDefault(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  d: NominationCardData,
  img: CandidateImages,
): void {
  // The 2026-10 redesign draws every tone but thoughtful. Thoughtful keeps this
  // artwork until the designer settles it: two designs (needs / wants) for one
  // slot, both naming a {Community} we have no data for.
  if ((d.tone ?? "default") !== "thoughtful") return drawNominationVote(ctx, p, d, img);
  const ink = p.theme === "dark" ? DARK : LIGHT;
  // The headline's tones read from the palette; this card's own inks go in.
  const cp: CandidatePalette = { ...p, ink: ink.ink, nameInk: ink.gold, accentStrong: ink.violet };

  drawFrame(ctx, ink, img.background);
  drawWordmark(ctx, img.wordmark, at(52), at(40), 37);

  // The pair, centred, the chevron close between the marks.
  const pairW = MARK * 2 + CHEVRON + MARK_GAP * 2;
  const left = W / 2 - pairW / 2;
  drawMark(ctx, ink, "person", img.person, d.guest.name, left, PAIR_TOP);
  drawChevron(ctx, left + MARK + MARK_GAP, PAIR_CY);
  drawMark(ctx, ink, "show", img.show, d.podcast.name, left + MARK + MARK_GAP * 2 + CHEVRON, PAIR_TOP);

  const votes = heroCount(d.votes);
  if (votes !== null) drawVoteChip(ctx, ink, formatCount(votes));

  drawHeadline(ctx, cp, nominationToneHeadline(d));

  drawStackedFooter(ctx, p, CTA_MAKE_IT_HAPPEN, d.cta, { ...voteCardFooterGeometry(ink) });
}

/**
 * The artwork's footer: the pill at at(452), the site label centred under it.
 * One object for every family on this chassis, so the deck's cards cannot end
 * at two different heights.
 */
export function voteCardFooterGeometry(ink: VoteCardInk): Parameters<typeof drawStackedFooter>[4] {
  return {
    cta: { y: at(452), height: 58, size: 21, leftX: at(52), pill: true, minWidth: 196 },
    labelTop: at(534),
    labelSize: 16,
    labelInk: ink.muted,
    hairline: ink.hairline,
  };
}

// ─── Frame and texture ───────────────────────────────────────────────────

/**
 * What the frame draws beyond the card itself. `pairStage` (the default) is the
 * ring disc, its lift and the shadow the pair stands on, centred where the vote
 * card puts its marks; a family that composes something else at the top leaves
 * it off and keeps the rest of the chassis.
 */
export interface FrameOptions {
  pairStage?: boolean;
  /** The hairline border's width; 1 unless a family's border IS its statement (the pledge cause card's blue). */
  borderWidth?: number;
}

export function drawFrame(ctx: CanvasRenderingContext2D, ink: VoteCardInk, background?: AnyImage, opts?: FrameOptions): void {
  const pairStage = opts?.pairStage ?? true;
  // The dotted field the card sits on.
  const field = cssLinear(ctx, 150, 0, 0, W, H);
  field.addColorStop(0, ink.field[0]);
  field.addColorStop(1, ink.field[1]);
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, W, H);
  drawDots(ctx, 0, 0, W, H, 20, 1.35, ink.fieldDot);

  // The card: shadow, fill, then everything inside it clipped to its corners.
  const x = INSET;
  const y = INSET;
  ctx.save();
  ctx.shadowColor = ink.cardShadow;
  ctx.shadowBlur = 54;
  ctx.shadowOffsetY = 24;
  const card = cssLinear(ctx, 152, x, y, CARD_W, CARD_H);
  card.addColorStop(0, ink.card[0]);
  card.addColorStop(0.52, ink.card[1]);
  card.addColorStop(1, ink.card[2]);
  fillRoundedRect(ctx, x, y, CARD_W, CARD_H, CARD_R, card);
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, CARD_W, CARD_H, CARD_R);
  ctx.clip();

  // An admin background photo sits under a card-coloured scrim, so the ink keeps its contrast.
  if (background && (background.naturalWidth || background.width)) {
    drawImageCover(ctx, background, x, y, CARD_W, CARD_H, "center");
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = ink.card[1];
    ctx.fillRect(x, y, CARD_W, CARD_H);
    ctx.restore();
  }

  drawDots(ctx, x, y, CARD_W, CARD_H, 22, 1.25, ink.cardDot);

  // Gold rings falling from above the top edge, violet rings rising from below
  // the bottom, each faded out by an elliptical mask.
  drawMaskedRings(ctx, {
    cx: W / 2, cy: y - CARD_H * 0.14, period: 31.5, color: ink.goldRing,
    mask: { cx: W / 2, cy: y, rx: CARD_W * 0.7, ry: CARD_H * 0.58, stops: [[0, 1], [0.6, 0.32], [1, 0]] },
  });
  drawMaskedRings(ctx, {
    cx: W / 2, cy: y + CARD_H * 1.16, period: 25.5, color: ink.violetRing,
    mask: { cx: W / 2, cy: y + CARD_H, rx: CARD_W * 0.74, ry: CARD_H * 0.54, stops: [[0, 1], [0.58, 0.34], [1, 0]] },
  });

  // The centre lift, the vignette and the spot behind the pair.
  ellipse(ctx, W / 2, y + CARD_H * 0.46, CARD_W * 0.48, CARD_H * 0.54, [[0, `rgba(${ink.lift}, ${ink.liftAlpha})`], [1, `rgba(${ink.lift}, 0)`]]);
  ellipse(ctx, W / 2, y + CARD_H / 2, CARD_W * 0.74, CARD_H * 0.92, [[0, "rgba(0, 0, 0, 0)"], [0.56, "rgba(0, 0, 0, 0)"], [1, ink.vignette]]);
  ellipse(ctx, W / 2, y + CARD_H * 0.33, CARD_W * 0.26, CARD_H * 0.36, [[0, `rgba(${ink.lift}, ${ink.liftAlpha * 0.98})`], [1, `rgba(${ink.lift}, 0)`]]);

  if (pairStage) {
    // The ring disc and its glow, centred on the pair.
    const discCy = at(194);
    drawMaskedRings(ctx, {
      cx: W / 2, cy: discCy, period: 47.5, color: ink.discRing, clipR: 380,
      mask: { cx: W / 2, cy: discCy, rx: 537, ry: 537, stops: [[0, 1], [0.18, 1], [0.46, 0.5], [0.72, 0]] },
    });
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, discCy, 215, 0, Math.PI * 2);
    ctx.clip();
    ellipse(ctx, W / 2, discCy - 215 + 0.46 * 430, 316, 316, [
      [0, `rgba(${ink.lift}, ${Math.min(1, ink.liftAlpha * 1.02)})`],
      [0.46, `rgba(${ink.lift}, ${ink.liftAlpha * 0.77})`],
      [0.72, `rgba(${ink.lift}, 0)`],
      [1, `rgba(${ink.lift}, 0)`],
    ]);
    ctx.restore();

    // The soft shadow the pair stands on.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(W / 2, at(322), 220, 22, 0, 0, Math.PI * 2);
    ctx.clip();
    ellipse(ctx, W / 2, at(322), 311, 31, [[0, ink.pairShadow], [0.72, "rgba(0, 0, 0, 0)"], [1, "rgba(0, 0, 0, 0)"]]);
    ctx.restore();
  }

  // Top light and the 2px gold-to-violet edge.
  const top = ctx.createLinearGradient(0, y, 0, y + 120);
  top.addColorStop(0, ink.topFade);
  top.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = top;
  ctx.fillRect(x, y, CARD_W, 120);
  const edge = ctx.createLinearGradient(x, 0, x + CARD_W, 0);
  edge.addColorStop(0, `rgba(${ink.edge.from}, 0)`);
  edge.addColorStop(0.24, `rgba(${ink.edge.from}, 0.6)`);
  edge.addColorStop(0.72, `rgba(${ink.edge.to}, 0.6)`);
  edge.addColorStop(1, `rgba(${ink.edge.to}, 0)`);
  ctx.fillStyle = edge;
  ctx.fillRect(x, y, CARD_W, 2);
  ctx.restore();

  // The card's hairline border, drawn last so nothing inside covers it.
  const border = opts?.borderWidth ?? 1;
  ctx.save();
  roundedRectPath(ctx, x + border / 2, y + border / 2, CARD_W - border, CARD_H - border, CARD_R - border / 2);
  ctx.strokeStyle = ink.cardBorder;
  ctx.lineWidth = border;
  ctx.stroke();
  ctx.restore();
}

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

/** A dot grid (CSS `radial-gradient(dot) / background-size: period`). */
function drawDots(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, period: number, r: number, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let py = y + period / 2; py < y + h; py += period) {
    for (let px = x + period / 2; px < x + w; px += period) {
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
}

/** An elliptical radial gradient filling the current clip. */
function ellipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, stops: Array<[number, string]>): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [o, c] of stops) g.addColorStop(o, c);
  ctx.fillStyle = g;
  const big = Math.max(W, H) * 4;
  ctx.fillRect(-big, -big, big * 2, big * 2);
  ctx.restore();
}

/**
 * A CSS `repeating-radial-gradient` of 1.5px rings, faded by an elliptical
 * mask: drawn on a layer, masked there with `destination-in`, then laid on the
 * card. Texture only, so without a DOM (no layer) it is simply skipped.
 */
function drawMaskedRings(
  ctx: CanvasRenderingContext2D,
  o: {
    cx: number;
    cy: number;
    period: number;
    color: string;
    clipR?: number;
    mask: { cx: number; cy: number; rx: number; ry: number; stops: Array<[number, number]> };
  },
): void {
  const layer = createScratchCanvas(W, H);
  if (!layer) return;
  const l = layer.getContext("2d");
  if (!l) return;

  const reach = Math.hypot(Math.max(o.cx, W - o.cx), Math.max(o.cy, H - o.cy)) + o.period;
  l.strokeStyle = o.color;
  l.lineWidth = 1.5;
  if (o.clipR) {
    l.beginPath();
    l.arc(o.cx, o.cy, o.clipR, 0, Math.PI * 2);
    l.clip();
  }
  for (let r = o.period - 0.75; r < Math.min(reach, o.clipR ?? reach); r += o.period) {
    l.beginPath();
    l.arc(o.cx, o.cy, r, 0, Math.PI * 2);
    l.stroke();
  }

  l.globalCompositeOperation = "destination-in";
  const m = o.mask;
  ellipse(l, m.cx, m.cy, m.rx, m.ry, m.stops.map(([at, a]) => [at, `rgba(0, 0, 0, ${a})`]));
  ctx.drawImage(layer, 0, 0);
}

// ─── The pair ────────────────────────────────────────────────────────────

/**
 * One mark as the artwork draws it: a 3px gradient ring straight onto the
 * photo (no paper spacer), a 7px tinted halo and a drop shadow. A person is a
 * circle, a show a 26px-rounded plate; a missing image falls to the mark's own
 * tinted field with initials.
 */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  ink: VoteCardInk,
  kind: "person" | "show",
  image: AnyImage,
  name: string,
  x: number,
  y: number,
  size: number = MARK,
): void {
  const person = kind === "person";
  const stops = person ? PERSON_RING : SHOW_RING;

  // Drop shadow, then the halo, then the ring.
  ctx.save();
  ctx.shadowColor = person ? "rgba(120, 90, 30, 0.22)" : "rgba(90, 70, 200, 0.28)";
  ctx.shadowBlur = person ? 34 : 38;
  ctx.shadowOffsetY = 18;
  markPath(ctx, person, x, y, 0, size);
  ctx.fillStyle = stops[1];
  ctx.fill();
  ctx.restore();

  ctx.save();
  markPath(ctx, person, x, y, 7, size);
  ctx.fillStyle = person ? "rgba(234, 182, 85, 0.13)" : "rgba(130, 107, 255, 0.12)";
  ctx.fill();
  const ring = cssLinear(ctx, 155, x, y, size, size);
  ring.addColorStop(0, stops[0]);
  ring.addColorStop(person ? 0.45 : 0.5, stops[1]);
  ring.addColorStop(1, stops[2]);
  markPath(ctx, person, x, y, 0, size);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.restore();

  // The photo inside the 3px ring.
  const ix = x + 3;
  const iy = y + 3;
  const is = size - 6;
  ctx.save();
  if (person) {
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, is / 2, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, ix, iy, is, is, Math.round(23 * (size / MARK)));
  }
  ctx.clip();
  if (image && (image.naturalWidth || image.width)) {
    drawImageCover(ctx, image, ix, iy, is, is, person ? "top center" : "center");
  } else {
    const fieldStops = person ? ink.personField : ink.showField;
    const f = cssLinear(ctx, 160, ix, iy, is, is);
    f.addColorStop(0, fieldStops[0]);
    f.addColorStop(1, fieldStops[1]);
    ctx.fillStyle = f;
    ctx.fillRect(ix, iy, is, is);
    const initialsSize = Math.round(is * 0.34);
    drawLine(ctx, initialsOf(name), x + size / 2, y + size / 2 + initialsSize * 0.36, {
      size: initialsSize,
      weight: 600,
      color: person ? ink.gold : ink.violet,
      align: "center",
    });
  }
  ctx.restore();
}

/**
 * A mark's outline grown by `grow` px: the circle for a person, the 26px plate
 * for a show. Takes its inputs explicitly rather than closing over the caller's
 * parameters (g115: a closure over parameters, called more than once, is what
 * the minifier once half-renamed in production).
 */
function markPath(ctx: CanvasRenderingContext2D, person: boolean, x: number, y: number, grow: number, size: number): void {
  if (person) {
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2 + grow, 0, Math.PI * 2);
  } else {
    roundedRectPath(ctx, x - grow, y - grow, size + grow * 2, size + grow * 2, Math.round(26 * (size / MARK)) + grow);
  }
}

/** The artwork's chevron: two open chevrons in a gold ramp, 54px, sitting close between the marks. */
export function drawChevron(ctx: CanvasRenderingContext2D, x: number, cy: number, size: number = CHEVRON): void {
  const s = size / 50;
  const top = cy - size / 2;
  const g = ctx.createLinearGradient(0, top + 14.3066 * s, 0, top + 34.7426 * s);
  g.addColorStop(0, CHEVRON_STOPS[0]);
  g.addColorStop(1, CHEVRON_STOPS[1]);
  ctx.save();
  ctx.strokeStyle = g;
  ctx.lineWidth = 4.087 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const [a, b] of [[12.2598, 22.4777], [26.5649, 36.7829]]) {
    ctx.moveTo(x + a * s, top + 34.7426 * s);
    ctx.lineTo(x + b * s, top + 24.5246 * s);
    ctx.lineTo(x + a * s, top + 14.3066 * s);
  }
  ctx.stroke();
  ctx.restore();
}

// ─── Count, headline ─────────────────────────────────────────────────────

/** The font's own line box, so text sits in a CSS line box the way the artwork's does. */
export function fontBox(ctx: CanvasRenderingContext2D, size: number, weight: number): { asc: number; desc: number } {
  ctx.save();
  ctx.font = fontOf(size, weight);
  const m = ctx.measureText("Hg");
  ctx.restore();
  return { asc: m.fontBoundingBoxAscent || size * 0.8, desc: m.fontBoundingBoxDescent || size * 0.25 };
}

/** The count chip, top-right: the numeral over "VOTES". */
function drawVoteChip(ctx: CanvasRenderingContext2D, ink: VoteCardInk, count: string): void {
  const numSize = 46;
  const numLs = -0.04 * numSize;
  const unitSize = 14;
  const unitLs = 0.14 * unitSize;
  const unit = "VOTES";
  const numW = measureOne(ctx, count, { size: numSize, weight: 700, letterSpacing: numLs });
  const unitW = measureOne(ctx, unit, { size: unitSize, weight: 600, letterSpacing: unitLs });
  const num = fontBox(ctx, numSize, 700);
  const u = fontBox(ctx, unitSize, 600);
  const numLine = numSize * 0.92;
  const w = Math.round(Math.max(numW, unitW) + 48);
  const h = Math.round(14 + numLine + 4 + u.asc + u.desc + 14);
  const right = W - at(52);
  const top = at(34);
  const left = right - w;

  ctx.save();
  ctx.shadowColor = ink.chipShadow;
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  fillRoundedRect(ctx, left, top, w, h, 20, ink.chipFill);
  ctx.restore();
  ctx.save();
  roundedRectPath(ctx, left + 0.5, top + 0.5, w - 1, h - 1, 19.5);
  ctx.strokeStyle = ink.chipBorder;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  const cx = left + w / 2;
  const numBaseline = top + 14 + (numLine - (num.asc + num.desc)) / 2 + num.asc;
  drawLine(ctx, count, cx, numBaseline, { size: numSize, weight: 700, color: ink.ink, align: "center", letterSpacing: numLs });
  const unitBaseline = top + 14 + numLine + 4 + u.asc;
  drawLine(ctx, unit, cx, unitBaseline, { size: unitSize, weight: 600, color: ink.violet, align: "center", letterSpacing: unitLs });
}

/**
 * The headline, centred, the show on its own line: "Get {guest} on" /
 * "{podcast}" (each tone keeps its own words; a line break falls before the
 * show). One size for both lines, the largest at which both fit, so the two
 * lines never read as two type sizes. An admin title, which names no show,
 * wraps to at most two lines instead.
 */
function drawHeadline(ctx: CanvasRenderingContext2D, p: CandidatePalette, segments: CopySegment[]): void {
  const lines = splitBeforeShow(segments);
  let size = HEADLINE_MAX;
  while (size > HEADLINE_MIN && !headlineFits(ctx, lines, size)) size -= 2;
  const ls = -0.03 * size;

  const lh = size * HEADLINE_LH;
  const { asc, desc } = fontBox(ctx, size, 700);
  const toBaseline = (lh - (asc + desc)) / 2 + asc;
  // The block is centred on the artwork's two-line band, so one line or two sit in the same place.
  const bandCentre = HEADLINE_TOP + HEADLINE_MAX * HEADLINE_LH;

  if (lines.length === 1) {
    const measured = wrapSegments(lines[0], measureWith(ctx, ls), { maxWidth: HEADLINE_W, maxLines: 2, font: { size, weight: 700 } });
    const top = bandCentre - (measured.lines.length * lh) / 2;
    drawRichText(ctx, p, lines[0], {
      x: HEADLINE_X, y: top + toBaseline, maxWidth: HEADLINE_W, maxLines: 2,
      maxSize: size, minSize: size, weight: 700, lineHeight: HEADLINE_LH, letterSpacing: ls, align: "center",
    });
    return;
  }
  const top = bandCentre - lh;
  lines.forEach((line, i) => {
    drawRichText(ctx, p, line, {
      x: HEADLINE_X, y: top + i * lh + toBaseline, maxWidth: HEADLINE_W, maxLines: 1,
      maxSize: size, minSize: size, weight: 700, letterSpacing: ls, align: "center",
    });
  });
}

/** Whether every line fits the headline width at `size` (an admin title may take two lines). */
function headlineFits(ctx: CanvasRenderingContext2D, lines: CopySegment[][], size: number): boolean {
  const maxLines = lines.length === 1 ? 2 : 1;
  for (const line of lines) {
    const wrapped = wrapSegments(line, measureWith(ctx, -0.03 * size), { maxWidth: HEADLINE_W, maxLines, font: { size, weight: 700 } });
    if (wrapped.truncated) return false;
  }
  return true;
}

/** Break before the show's name; a headline with no show (an admin title) stays one run. */
function splitBeforeShow(segments: CopySegment[]): CopySegment[][] {
  const i = segments.findIndex((s) => s.tone === "show");
  if (i <= 0) return [segments];
  const head = segments.slice(0, i).map((s, j, arr) => (j === arr.length - 1 ? { ...s, text: s.text.replace(/\s+$/, "") } : s));
  return [head.filter((s) => s.text.length > 0), segments.slice(i)];
}
