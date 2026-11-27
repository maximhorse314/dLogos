/**
 * The nomination page's five non-money print families, 2026-10 redesign
 * (the designer's nomination-voters, nomination-next-rung,
 * nomination-to-the-host, spin-first-movers and nomination-rally-poster
 * templates):
 *
 *   voters        names the people instead of counting them (recentVoters)
 *   next-rung     the distance to the next rung on the real vote ladder
 *   to-the-host   the pair and count, addressed to the show
 *   first-movers  the card for a campaign's first days, where a numeral is small
 *   rally-poster  type as the hero: "Help get {guest} on {podcast}"
 *
 * Every figure is `NominationCardData`'s `votes` or its `recentVoters`, and the
 * ladder is `VOTE_LADDER`, the app's own, never a goal invented for a card.
 * None draws a CTA button; each prints the share link bottom-right.
 *
 * To-the-host and the rally poster came in cream only. Their dark versions are
 * derived here from the cream layout with the dark field and inks; to-the-host
 * drops its gold slab on dark, where the white wordmark would sit on gold.
 */

import type { CandidatePalette } from "../shared/palette";
import type { FanMark, NominationCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment } from "../shared/copy";
import { VOTE_LADDER, formatCount, pluralWord, rungGap } from "../shared/copy";
import { drawPersonCircle, drawShowPlate, fontOf, markOuterPad, personRadiusForOuter, plateSizeForOuter, W } from "../shared/draw-shared";
import { drawSystemArrow } from "../shared/draw-print";
import {
  EDGE,
  H,
  centredBaseline,
  cssLinear,
  drawFanHex,
  drawGround,
  drawLogo,
  drawMark,
  drawPairRow,
  drawPairStack,
  drawShareLink,
  firstName,
  fitBlock,
  fitRows,
  fitSpans,
  inkFor,
  lineBaseline,
  paintBlock,
  paintRows,
  paintSpans,
  paintText,
  pairWidth,
  rowsHeight,
  textWidth,
  type Block,
  type Ink,
  type PairSpec,
  type Span,
} from "../shared/draw-redesign";
import { fillRoundedRect, roundedRectPath } from "../shared/draw-utils";

/** One distinct name per hex: two accounts sharing a name read as a duplicate on a card. */
function distinctVoters(fans: FanMark[] | undefined, max: number): FanMark[] {
  const seen = new Set<string>();
  return (fans ?? [])
    .filter((f) => {
      const key = f.name.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, max);
}

// ─── Voters ──────────────────────────────────────────────────────────────

const VOTERS_PAIR: PairSpec = { size: 160, ring: 4.5, spacer: 3, radii: [26, 21.5, 19], gap: 52, arrow: 52, shadow: { color: "rgba(0, 0, 0, 0.22)", blur: 40, y: 18 } };
/** The four named fans around the pair: their centres, left pair then right pair. */
const VOTER_SEATS: ReadonlyArray<[number, number]> = [[260, 150], [150, 270], [940, 150], [1050, 270]];
const SEAT_HEX = { w: 60, h: 66, coreW: 53, coreH: 58.3, font: 18 };

/** "Backed by A, B, C and 330 others": up to three names, the rest counted from the real total. */
export function backedBySpans(ink: Ink, names: string[], votes: number | null): Span[] {
  const others = votes !== null ? Math.max(0, votes - names.length) : 0;
  const spans: Span[] = [{ text: "Backed by ", color: ink.muted }];
  names.forEach((n, i) => {
    if (i > 0) spans.push({ text: i === names.length - 1 && others === 0 ? " and " : ", ", color: ink.muted });
    spans.push({ text: n, color: ink.ink, weight: 460, name: true });
  });
  if (others > 0) spans.push({ text: ` and ${formatCount(others)} ${pluralWord(others, "other")}`, color: ink.muted });
  return spans;
}

export function drawNominationVoters(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p, "cool");
  drawGround(ctx, ink, img);
  drawLogo(ctx, img);

  const voters = distinctVoters(d.recentVoters, 4);
  const maxW = W - 2 * (EDGE + 32);
  const line = fitSpans(ctx, [
    { text: d.guest.name, color: ink.gold, name: true },
    { text: " on ", color: ink.ink },
    { text: d.podcast.name, color: ink.violet, name: true },
  ], maxW, { size: 52, weight: 460, letterSpacing: (s) => -0.02 * s }, 32);
  const backed = fitSpans(ctx, backedBySpans(ink, voters.slice(0, 3).map((v) => v.name), d.votes), maxW, { size: 24, weight: 400 }, 18);
  const lineH = line.size * 1.1;
  const textH = lineH + 10 + backed.size * 1.35;

  const top = 96;
  const bottom = H - 72;
  const y = top + (bottom - top - (VOTERS_PAIR.size + 40 + textH)) / 2;
  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, (W - pairWidth(VOTERS_PAIR)) / 2, y, VOTERS_PAIR);
  const textTop = y + VOTERS_PAIR.size + 40;
  paintSpans(ctx, line.spans, W / 2, lineBaseline(ctx, textTop, line.size, 460, 1.1), line.size, 460, { align: "center", letterSpacing: -0.02 * line.size });
  paintSpans(ctx, backed.spans, W / 2, lineBaseline(ctx, textTop + lineH + 10, backed.size, 400, 1.35), backed.size, 400, { align: "center" });

  voters.forEach((v, i) => {
    const [cx, seatTop] = VOTER_SEATS[i];
    drawFanHex(ctx, ink, img.fans?.[i] ?? null, v.name, cx - SEAT_HEX.w / 2, seatTop, SEAT_HEX);
    const name = fitSpans(ctx, [{ text: firstName(v.name), color: ink.muted, name: true }], 140, { size: 16, weight: 400 }, 16);
    paintSpans(ctx, name.spans, cx, lineBaseline(ctx, seatTop + SEAT_HEX.h + 8, 16, 400, 1.2), 16, 400, { align: "center" });
  });

  drawShareLink(ctx, ink, d.cta);
}

// ─── Next rung ───────────────────────────────────────────────────────────

const RUNG_NUMERAL = { size: 152, weight: 540, lineHeight: 0.86, em: -0.045 };

/** "1k", "2.5k", "10k": the ladder's labels as the design sets them. */
export function rungLabel(n: number): string {
  return n >= 1000 ? `${n / 1000}k` : String(n);
}

/**
 * The seven points the track draws: an unlabelled origin, then six rungs of the
 * app's own ladder placed so the next rung sits third where the ladder allows
 * (two crossed behind it, three ahead), as the design places its goal.
 */
export function rungWindow(votes: number, next: number): { origin: number; rungs: number[] } {
  const k = VOTE_LADDER.indexOf(next);
  const s = Math.max(0, Math.min(k - 2, VOTE_LADDER.length - 6));
  return { origin: s > 0 ? VOTE_LADDER[s - 1] : 0, rungs: VOTE_LADDER.slice(s, s + 6) };
}

export function drawNominationNextRung(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p, "cool");
  drawGround(ctx, ink, img);
  drawLogo(ctx, img);
  drawShareLink(ctx, ink, d.cta);

  const votes = d.votes ?? 0;
  const gap = rungGap(votes);
  if (!gap) return;

  const colW = W - EDGE * 2;
  const numeral = formatCount(gap.gap);
  let nSize = RUNG_NUMERAL.size;
  while (nSize > 80 && textWidth(ctx, numeral, nSize, RUNG_NUMERAL.weight, RUNG_NUMERAL.em * nSize) > colW - 16) nSize -= 4;
  const head = fitSpans(ctx, [{ text: `${pluralWord(gap.gap, "vote")} to go until ${formatCount(gap.rung)}`, color: ink.ink }], colW, { size: 38, weight: 460, letterSpacing: (s) => -0.015 * s }, 28);
  const sub = fitSpans(ctx, [
    { text: "for ", color: ink.muted },
    { text: d.guest.name, color: ink.gold, weight: 540, name: true },
    { text: " on ", color: ink.muted },
    { text: d.podcast.name, color: ink.violet, weight: 540, name: true },
  ], colW, { size: 24, weight: 400 }, 18);
  const numeralH = nSize * RUNG_NUMERAL.lineHeight;
  const headH = head.size * 1.1;
  const subH = sub.size * 1.35;
  const TRACK_H = 96;
  const colH = numeralH + 16 + headH + 8 + subH + 56 + TRACK_H;
  let y = 84 + (H - 72 - 84 - colH) / 2;

  const nBase = lineBaseline(ctx, y, nSize, RUNG_NUMERAL.weight, RUNG_NUMERAL.lineHeight);
  const ls = RUNG_NUMERAL.em * nSize;
  paintText(ctx, numeral, W / 2 + 5, nBase + 5, { size: nSize, weight: RUNG_NUMERAL.weight, color: ink.numeralShadow, letterSpacing: ls, align: "center" });
  paintText(ctx, numeral, W / 2, nBase, { size: nSize, weight: RUNG_NUMERAL.weight, color: ink.ink, letterSpacing: ls, align: "center" });
  y += numeralH + 16;
  paintSpans(ctx, head.spans, W / 2, lineBaseline(ctx, y, head.size, 460, 1.1), head.size, 460, { align: "center", letterSpacing: -0.015 * head.size });
  y += headH + 8;
  paintSpans(ctx, sub.spans, W / 2, lineBaseline(ctx, y, sub.size, 400, 1.35), sub.size, 400, { align: "center" });
  y += subH + 56;

  drawRungTrack(ctx, ink, img, d, votes, gap.rung, EDGE + 72, y, colW - 144);
}

function drawRungTrack(ctx: CanvasRenderingContext2D, ink: Ink, img: CandidateImages, d: NominationCardData, votes: number, next: number, x: number, top: number, w: number): void {
  const { origin, rungs } = rungWindow(votes, next);
  const points = [origin, ...rungs];
  const xAt = (i: number) => x + (i / (points.length - 1)) * w;

  // Where the real count stands, interpolated between its two points, evenly stepped by index.
  let standX = votes >= points[points.length - 1] ? x + w : x;
  for (let i = 0; i < points.length - 1; i++) {
    if (votes >= points[i] && votes < points[i + 1]) {
      standX = xAt(i) + ((votes - points[i]) / (points[i + 1] - points[i])) * (xAt(i + 1) - xAt(i));
      break;
    }
  }

  fillRoundedRect(ctx, x, top + 41, w, 6, 3, ink.hairline);
  const fill = ctx.createLinearGradient(x, 0, Math.max(x + 1, standX), 0);
  fill.addColorStop(0, ink.dark ? "#B8893A" : "#C99A45");
  fill.addColorStop(1, ink.dark ? "#F2C66D" : "#E9B653");
  if (standX > x) fillRoundedRect(ctx, x, top + 41, standX - x, 6, 3, fill);

  points.forEach((value, i) => {
    const cx = xAt(i);
    const isNext = value === next && i > 0;
    const crossed = votes >= value;
    ctx.save();
    if (isNext) {
      ctx.beginPath();
      ctx.arc(cx, top + 44, 11, 0, Math.PI * 2);
      ctx.fillStyle = ink.base;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, top + 44, 9, 0, Math.PI * 2);
      ctx.strokeStyle = ink.violet;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (crossed) {
      ctx.beginPath();
      ctx.arc(cx, top + 44, 11, 0, Math.PI * 2);
      ctx.fillStyle = ink.base;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, top + 44, 7, 0, Math.PI * 2);
      ctx.fillStyle = ink.gold;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx, top + 44, 6, 0, Math.PI * 2);
      ctx.fillStyle = ink.dark ? "#3A3448" : "#D8D1C5";
      ctx.fill();
    }
    ctx.restore();
    if (i === 0) return;
    const weight = isNext ? 600 : crossed ? 540 : 400;
    paintText(ctx, rungLabel(value), cx, centredBaseline(ctx, top + 70, 22, 18, weight), {
      size: 18,
      weight,
      color: isNext ? ink.violet : crossed ? ink.ink : ink.muted,
      align: "center",
    });
    if (isNext) {
      const label = "NEXT GOAL";
      const lw = textWidth(ctx, label, 13, 600, 1.3) + 20;
      fillRoundedRect(ctx, cx - lw / 2, top, lw, 24, 6, ink.violet);
      paintText(ctx, label, cx, centredBaseline(ctx, top, 24, 13, 600), { size: 13, weight: 600, color: ink.base, letterSpacing: 1.3, align: "center" });
    }
  });

  drawMark(ctx, ink, "person", img.person, d.guest.name, standX - 24, top + 20, { size: 48, ring: 2, spacer: 2, shadow: { color: "rgba(0, 0, 0, 0.25)", blur: 18, y: 8 } });
}

// ─── To the host ─────────────────────────────────────────────────────────

const SLAB_W = 470;
const HOST_COL_W = 414;
const HOST_RIGHT_X = 540;
const HOST_EYEBROW_TEXT = "To the host of";
export const HOST_NEXT_GUEST = "Your next guest:";
export const HOST_ADD_YOURS = "Add yours to the count";

export function drawNominationToTheHost(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img);

  // The gold slab, cut on its right edge (cream only).
  if (!ink.dark) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(SLAB_W, 0);
    ctx.lineTo(SLAB_W * 0.88, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    const g = cssLinear(ctx, 165, 0, 0, SLAB_W, H);
    g.addColorStop(0, "#F7D98F");
    g.addColorStop(1, "#EDBE5C");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }
  drawLogo(ctx, img);

  // Left: the show, addressed. On the slab the spacer is white and the type the
  // slab's own dark ink, in both colours of the card's left column.
  const plateInk: Ink = ink.dark ? ink : { ...ink, spacer: "#FFFFFF" };
  const eyebrowColor = ink.dark ? ink.gold : "rgba(28, 20, 41, 0.72)";
  const showColor = ink.dark ? ink.ink : "#1C1429";
  const nameBlock: Block = { size: 26, weight: 460, lineHeight: 1.25, em: -0.01 };
  const showName = fitBlock(ctx, [{ text: d.podcast.name, tone: "ink" }], 340, 2, nameBlock, 20, true);
  const showH = showName.lines.length * showName.block.size * showName.block.lineHeight;
  const leftH = 208 + 32 + 17 + 12 + showH;
  let ly = (H - leftH) / 2;
  drawMark(ctx, plateInk, "show", img.show, d.podcast.name, (HOST_COL_W - 208) / 2, ly, {
    size: 208,
    ring: 4.5,
    spacer: 3,
    radii: [41, 36.5, 34],
    shadow: { color: ink.dark ? "rgba(0, 0, 0, 0.35)" : "rgba(120, 80, 10, 0.28)", blur: 44, y: 20 },
  });
  ly += 208 + 32;
  paintText(ctx, HOST_EYEBROW_TEXT.toUpperCase(), HOST_COL_W / 2, lineBaseline(ctx, ly, 17, 540, 1), { size: 17, weight: 540, color: eyebrowColor, letterSpacing: 17 * 0.14, align: "center" });
  ly += 17 + 12;
  paintBlock(ctx, ink, showName.lines, showName.block, (HOST_COL_W - 340) / 2, ly, 340, "center", () => showColor);

  // Right: the address, then the guest and the count.
  // The design's line opens with the host's first name ("{Host}, your next
  // guest:"); that waits on host data, so the line opens on its own words.
  const rightW = W - EDGE - HOST_RIGHT_X;
  const rows: CopySegment[][] = [[{ text: HOST_NEXT_GUEST, tone: "ink" }], [{ text: d.guest.name, tone: "person" }]];
  const head = fitRows(ctx, rows, rightW, { size: 60, weight: 460, lineHeight: 1.1, em: -0.025 }, 36);
  const headH = rowsHeight(head, 0);
  const ROW_H = 112;
  const rightH = headH + 44 + ROW_H;
  let ry = 96 + (H - 192 - rightH) / 2;
  let y = ry;
  head.rows.forEach((lines) => {
    y += paintBlock(ctx, ink, lines, head.block, HOST_RIGHT_X, y, rightW);
  });
  ry += headH + 44;

  drawMark(ctx, ink, "person", img.person, d.guest.name, HOST_RIGHT_X, ry, { size: 112, ring: 3.5, spacer: 3, shadow: { color: ink.markShadow, blur: 36, y: 16 } });
  let rx = HOST_RIGHT_X + 112 + 28;
  ctx.save();
  ctx.fillStyle = ink.hairline;
  ctx.fillRect(rx, ry + (ROW_H - 80) / 2, 1, 80);
  ctx.restore();
  rx += 1 + 28;

  if (d.votes !== null) {
    const count = formatCount(d.votes);
    const lead = `${pluralWord(d.votes, "vote")} so far`;
    const textW = Math.max(textWidth(ctx, lead, 25, 460), textWidth(ctx, HOST_ADD_YOURS, 20, 400));
    let nSize = 116;
    while (nSize > 56 && rx + textWidth(ctx, count, nSize, 540, -0.05 * nSize) + 18 + textW > W - EDGE) nSize -= 4;
    const nW = textWidth(ctx, count, nSize, 540, -0.05 * nSize);
    const nBase = centredBaseline(ctx, ry + (ROW_H - nSize * 0.8) / 2, nSize * 0.8, nSize, 540);
    paintText(ctx, count, rx + 4, nBase + 4, { size: nSize, weight: 540, color: ink.numeralShadow, letterSpacing: -0.05 * nSize });
    paintText(ctx, count, rx, nBase, { size: nSize, weight: 540, color: ink.ink, letterSpacing: -0.05 * nSize });
    const tx = rx + nW + 18;
    const pairTop = ry + (ROW_H - (25 * 1.2 + 6 + 20 * 1.2)) / 2;
    paintText(ctx, lead, tx, lineBaseline(ctx, pairTop, 25, 460, 1.2), { size: 25, weight: 460, color: ink.ink });
    paintText(ctx, HOST_ADD_YOURS, tx, lineBaseline(ctx, pairTop + 25 * 1.2 + 6, 20, 400, 1.2), { size: 20, weight: 400, color: ink.muted });
  }

  drawShareLink(ctx, ink, d.cta);
}

// ─── First movers ────────────────────────────────────────────────────────

export const FIRST_MOVERS_HEAD = "Be one of the first to back";

export function drawNominationFirstMovers(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);
  const maxW = W - 2 * (EDGE + 32);
  const rows: CopySegment[][] = [
    [{ text: `${FIRST_MOVERS_HEAD} `, tone: "ink" }, { text: d.guest.name, tone: "person" }],
    [{ text: "on ", tone: "ink" }, { text: d.podcast.name, tone: "show" }],
  ];
  const fit = fitRows(ctx, rows, maxW, { size: 52, weight: 460, lineHeight: 1.1, em: -0.02 }, 32);
  const top = drawPairStack(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, rowsHeight(fit, 0));
  paintRows(ctx, ink, fit, maxW, top, 0);
  drawShareLink(ctx, ink, d.cta);
}

// ─── Rally poster ────────────────────────────────────────────────────────

export const RALLY_HELP_GET = "Help get";
const RALLY_PAIR: PairSpec = { size: 96, ring: 3.5, spacer: 2, radii: [24, 20.5, 19], gap: 24, arrow: 34 };

export function drawNominationRallyPoster(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img);
  drawLogo(ctx, img);

  if (d.votes !== null) drawRallyChip(ctx, ink, d.votes, distinctVoters(d.recentVoters, 1)[0] ?? null, img.fans?.[0] ?? null);

  // The centre block: "Help get", the guest's name as the hero, "on {podcast}".
  const contentW = W - EDGE * 2;
  const NAME = { weight: 540, em: -0.045 };
  let nameSize = 140;
  while (nameSize > 56 && textWidth(ctx, d.guest.name, nameSize, NAME.weight, NAME.em * nameSize) > contentW - 16) nameSize -= 4;
  const nameFit = fitSpans(ctx, [{ text: d.guest.name, color: ink.gold, name: true }], contentW - 16, { size: nameSize, weight: NAME.weight, letterSpacing: (s) => NAME.em * s }, nameSize);
  const on = fitSpans(ctx, [{ text: "on ", color: ink.ink }, { text: d.podcast.name, color: ink.violet, name: true }], contentW, { size: 40, weight: 460, letterSpacing: (s) => -0.02 * s }, 24);
  const nameBox = nameFit.size * 0.95 + 6;
  const blockH = 36 + 14 + nameBox + 26 + on.size * 1.15;
  let y = 112 + (H - 132 - 112 - blockH) / 2;

  paintText(ctx, RALLY_HELP_GET, W / 2, lineBaseline(ctx, y, 36, 460, 1), { size: 36, weight: 460, color: ink.ink, letterSpacing: -0.36, align: "center" });
  y += 36 + 14;
  const nBase = lineBaseline(ctx, y, nameFit.size, NAME.weight, 0.95);
  const ls = NAME.em * nameFit.size;
  const text = nameFit.spans.map((s) => s.text).join("");
  const nw = textWidth(ctx, text, nameFit.size, NAME.weight, ls);
  // The name in a gold ramp with a flat offset shadow (the template's drop-shadow).
  paintText(ctx, text, W / 2 + 5, nBase + 5, { size: nameFit.size, weight: NAME.weight, color: ink.numeralShadow, letterSpacing: ls, align: "center" });
  const ramp = cssLinear(ctx, 135, W / 2 - nw / 2, nBase - nameFit.size * 0.8, nw, nameFit.size);
  if (ink.dark) {
    ramp.addColorStop(0, "#D9A441");
    ramp.addColorStop(0.55, "#F7D98F");
    ramp.addColorStop(1, "#F2C66D");
  } else {
    ramp.addColorStop(0, "#B07A1E");
    ramp.addColorStop(0.55, "#D9A441");
    ramp.addColorStop(1, "#C8922E");
  }
  ctx.save();
  ctx.font = fontOf(nameFit.size, NAME.weight);
  ctx.fillStyle = ramp;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${ls}px`;
  ctx.fillText(text, W / 2, nBase);
  ctx.restore();
  y += nameBox + 26;
  paintSpans(ctx, on.spans, W / 2, lineBaseline(ctx, y, on.size, 460, 1.15), on.size, 460, { align: "center", letterSpacing: -0.02 * on.size });

  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, EDGE, H - 36 - RALLY_PAIR.size, RALLY_PAIR);
  drawShareLink(ctx, ink, d.cta);
}

/** Top-right: one fan hex (when a public voter is known), the count, "VOTES SO FAR". */
function drawRallyChip(ctx: CanvasRenderingContext2D, ink: Ink, votes: number, fan: FanMark | null, fanImage: HTMLImageElement | null | undefined): void {
  const count = formatCount(votes);
  const unit = `${pluralWord(votes, "vote")} so far`.toUpperCase();
  const countW = textWidth(ctx, count, 28, 540, -0.56);
  const unitW = textWidth(ctx, unit, 14, 540, 1.96);
  const padL = fan ? 10 : 20;
  const w = padL + (fan ? 34 + 12 : 0) + countW + 8 + unitW + 20;
  const left = W - EDGE - w;
  const top = 40;
  fillRoundedRect(ctx, left, top, w, 52, 26, ink.dark ? "rgba(255, 255, 255, 0.06)" : "rgba(255, 255, 255, 0.7)");
  ctx.save();
  roundedRectPath(ctx, left + 0.5, top + 0.5, w - 1, 51, 25.5);
  ctx.strokeStyle = ink.dark ? "rgba(255, 255, 255, 0.12)" : ink.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  let x = left + padL;
  if (fan) {
    drawFanHex(ctx, ink, fanImage, fan.name, x, top + 7, { w: 34, h: 38, coreW: 29, coreH: 32.4, font: 12, weight: 540 });
    x += 34 + 12;
  }
  const base = centredBaseline(ctx, top + 12, 28, 28, 540);
  paintText(ctx, count, x, base, { size: 28, weight: 540, color: ink.gold, letterSpacing: -0.56 });
  paintText(ctx, unit, x + countW + 8, base, { size: 14, weight: 540, color: ink.muted, letterSpacing: 1.96 });
}

// ─── The older poster lockup ─────────────────────────────────────────────

/**
 * The previous poster masthead (ring, system arrow, plate as one centred
 * lockup). The 2026-10 cards above no longer use it; it stays for the older
 * invitation and generic drawings, so either redesign batch can be dropped on
 * its own. Delete it once both have landed.
 */
export const POSTER_MARK = 96;
export const POSTER_LOCKUP_TOP = 63;

export function drawPosterLockup(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: CandidateImages,
  d: Pick<NominationCardData, "guest" | "podcast">,
  top: number = POSTER_LOCKUP_TOP,
  mark: number = POSTER_MARK,
  centerX: number = W / 2,
): number {
  const pairR = personRadiusForOuter(mark);
  const pairPlate = plateSizeForOuter(mark);
  const pairPad = markOuterPad(pairPlate / 2);
  const arrow = Math.round(mark * 0.54);
  const gap = Math.round(mark * 0.23);
  const lockupW = mark * 2 + arrow + gap * 2;
  const cy = top + mark / 2;
  let cursor = centerX - lockupW / 2;
  drawPersonCircle(ctx, p, img.person, d.guest.name, cursor + mark / 2, cy, pairR);
  cursor += mark + gap;
  drawSystemArrow(ctx, { cx: cursor + arrow / 2, cy, size: arrow });
  cursor += arrow + gap;
  drawShowPlate(ctx, p, img.show, d.podcast.name, cursor + pairPad, cy - mark / 2 + pairPad, pairPlate);
  return top + mark;
}
