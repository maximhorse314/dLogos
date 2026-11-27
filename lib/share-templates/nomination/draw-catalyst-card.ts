/**
 * THE CATALYST CARD (nomination-catalyst-card template): the card the catalyst page shows
 * (`app/(standalone)/c/_components/CatalystView.tsx`, design C), drawn as their share image: the
 * foil edge, the person in the teal ring, their own words, the guest and the show, the live count,
 * and their page printed in the corner. Always on the page's dark stage, so it has no light twin.
 *
 * A canvas port of the former `next/og` image (`legacy/catalyst-card/`), same boxes and colours;
 * the quote is set upright, since the share renderer registers no italic face.
 */

import type { CandidatePalette } from "../shared/palette";
import type { CandidateImages } from "../shared/images";
import type { CatalystCardData } from "../shared/types";
import type { AnyImage } from "../shared/draw-shared";
import { W, H, drawWordmark, fontOf } from "../shared/draw-shared";
import { cssLinear, paintText, textWidth } from "../shared/draw-redesign";
import { drawEllipticalGradient, drawImageCover, roundedRectPath } from "../shared/draw-utils";
import { initialsOf } from "../shared/copy";
import { wrapText } from "../shared/wrapText";

const INK = "#f6f2ff";
const MUTED = "#a59dba";
const FAINT = "#8a82a0";
const TEAL = "#5eead4";
const GOLD = "#e0c995";
const GOLD_MID = "#ffcc5f";
const QUOTE = "#f3eeff";
const STAGE = "#0b0816";
const CARD_BG = "#120d22";

const OUTER = 34;
const FOIL = 4;
const IN_X = OUTER + FOIL + 40;
const IN_TOP = OUTER + FOIL + 30;
const IN_BOTTOM = H - OUTER - FOIL - 26;
const IN_W = W - IN_X * 2;

const TEAL_RING = [[0, "#2dd4bf"], [0.5, "#22d3ee"], [1, "#34d399"]] as const;
const GOLD_RING = [[0, "#947845"], [0.5, GOLD_MID], [1, GOLD]] as const;
const SHOW_RING = [[0, "#a78bfa"], [0.5, "#7c3aed"], [1, "#6d28d9"]] as const;
const FOIL_STOPS = [[0, "#947845"], [0.22, GOLD_MID], [0.38, GOLD], [0.62, "#2dd4bf"], [0.84, "#826bff"], [1, "#947845"]] as const;

const usable = (i: AnyImage): i is HTMLImageElement => !!i && !!(i.naturalWidth || i.width);

function gradientOf(ctx: CanvasRenderingContext2D, deg: number, x: number, y: number, w: number, h: number, stops: ReadonlyArray<readonly [number, string]>) {
  const g = cssLinear(ctx, deg, x, y, w, h);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** A round photo in a gradient ring, a card-coloured gap, then the photo or initials. `x, y` top-left. */
function drawRing(ctx: CanvasRenderingContext2D, image: AnyImage, name: string, x: number, y: number, size: number, ring: ReadonlyArray<readonly [number, string]>) {
  const c = { x: x + size / 2, y: y + size / 2 };
  const disc = (r: number) => {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  };
  ctx.save();
  disc(size / 2);
  ctx.fillStyle = gradientOf(ctx, 135, x, y, size, size, ring);
  ctx.fill();
  disc(size / 2 - 3);
  ctx.fillStyle = CARD_BG;
  ctx.fill();
  const inner = size - 10;
  disc(inner / 2);
  ctx.clip();
  if (usable(image)) {
    drawImageCover(ctx, image, x + 5, y + 5, inner, inner, "top center");
  } else {
    ctx.fillStyle = "#2a1f40";
    ctx.fillRect(x + 5, y + 5, inner, inner);
    const font = Math.round(inner * 0.36);
    paintText(ctx, initialsOf(name), c.x, c.y + font * 0.36, { size: font, weight: 600, color: "#d9cff3", align: "center" });
  }
  ctx.restore();
}

/** A show's artwork on the violet plate. */
function drawPlate(ctx: CanvasRenderingContext2D, image: AnyImage, name: string, x: number, y: number, size: number) {
  ctx.save();
  roundedRectPath(ctx, x, y, size, size, 14);
  ctx.fillStyle = gradientOf(ctx, 135, x, y, size, size, SHOW_RING);
  ctx.fill();
  roundedRectPath(ctx, x + 2, y + 2, size - 4, size - 4, 12);
  ctx.fillStyle = "#090909";
  ctx.fill();
  const inner = size - 10;
  roundedRectPath(ctx, x + 5, y + 5, inner, inner, 9);
  ctx.clip();
  if (usable(image)) {
    drawImageCover(ctx, image, x + 5, y + 5, inner, inner, "center");
  } else {
    ctx.fillStyle = "#1a1430";
    ctx.fillRect(x + 5, y + 5, inner, inner);
    const font = Math.round(inner * 0.32);
    paintText(ctx, initialsOf(name), x + size / 2, y + size / 2 + font * 0.36, { size: font, weight: 600, color: "#d9cff3", align: "center" });
  }
  ctx.restore();
}

/** `text` shortened with an ellipsis to fit `maxW` at this size and weight. */
function fitText(ctx: CanvasRenderingContext2D, text: string, size: number, weight: number, maxW: number): string {
  if (textWidth(ctx, text, size, weight) <= maxW) return text;
  let t = text;
  while (t.length > 1 && textWidth(ctx, `${t}…`, size, weight) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** The catalyst: their photo in the teal ring, their name and handle. Larger on a card with no quote. */
function drawFace(ctx: CanvasRenderingContext2D, d: CatalystCardData, image: AnyImage, top: number, large: boolean) {
  const catalyst = d.catalyst!;
  const ring = large ? 140 : 112;
  const nameSize = large ? 58 : 46;
  const handleSize = large ? 29 : 25;
  drawRing(ctx, image, catalyst.name, IN_X, top, ring, TEAL_RING);
  const textX = IN_X + ring + (large ? 30 : 24);
  const maxW = IN_X + IN_W - textX;
  const nameH = nameSize * 1.05;
  const blockH = nameH + (catalyst.handle ? 6 + handleSize * 1.2 : 0);
  const blockTop = top + (ring - blockH) / 2;
  paintText(ctx, fitText(ctx, catalyst.name, nameSize, 600, maxW), textX, blockTop + nameSize * 0.82, { size: nameSize, weight: 600, color: INK, letterSpacing: -1 });
  if (catalyst.handle) {
    paintText(ctx, fitText(ctx, catalyst.handle, handleSize, 600, maxW), textX, blockTop + nameH + 6 + handleSize * 0.95, { size: handleSize, weight: 600, color: TEAL });
  }
}

export function drawCatalystCard(ctx: CanvasRenderingContext2D, _p: CandidatePalette, d: CatalystCardData, img: CandidateImages): void {
  ctx.textBaseline = "alphabetic";

  // The stage, with its teal and violet washes.
  ctx.fillStyle = STAGE;
  ctx.fillRect(0, 0, W, H);
  drawEllipticalGradient(ctx, W * 0.15, 0, W * 0.7, H * 0.9, [[0, "rgba(45, 212, 191, 0.16)"], [0.6, "rgba(45, 212, 191, 0)"]]);
  drawEllipticalGradient(ctx, W, H, W * 0.6, H * 0.8, [[0, "rgba(130, 107, 255, 0.24)"], [0.65, "rgba(130, 107, 255, 0)"]]);

  // The foil edge, then the card inside it with its own washes.
  const cw = W - OUTER * 2;
  const ch = H - OUTER * 2;
  roundedRectPath(ctx, OUTER, OUTER, cw, ch, 34);
  ctx.fillStyle = gradientOf(ctx, 120, OUTER, OUTER, cw, ch, FOIL_STOPS);
  ctx.fill();
  const ix = OUTER + FOIL;
  const iw = cw - FOIL * 2;
  const ih = ch - FOIL * 2;
  ctx.save();
  roundedRectPath(ctx, ix, ix, iw, ih, 30);
  ctx.fillStyle = CARD_BG;
  ctx.fill();
  ctx.clip();
  drawEllipticalGradient(ctx, ix + iw * 0.3, ix, iw * 1.2, ih * 0.7, [[0, "rgba(45, 212, 191, 0.18)"], [0.6, "rgba(45, 212, 191, 0)"]]);
  drawEllipticalGradient(ctx, ix + iw, ix + ih, iw * 0.9, ih * 0.7, [[0, "rgba(130, 107, 255, 0.26)"], [0.6, "rgba(130, 107, 255, 0)"]]);
  ctx.restore();

  if (!d.catalyst) return;

  // "CATALYST" and the number.
  const topBaseline = IN_TOP + 19;
  paintText(ctx, "CATALYST", IN_X, topBaseline, { size: 19, weight: 600, color: GOLD, letterSpacing: 5 });
  paintText(ctx, d.number, IN_X + IN_W, topBaseline, { size: 19, weight: 600, color: FAINT, letterSpacing: 3, align: "right" });

  // The bottom: the footer line, the pair and the stats, the rule above them.
  const footerBaseline = IN_BOTTOM - 6;
  drawWordmark(ctx, img.wordmark, IN_X, IN_BOTTOM - 26, 26);
  paintText(ctx, d.pageLabel, IN_X + IN_W, footerBaseline, { size: 18, weight: 400, color: FAINT, align: "right" });

  const STAT_H = 84;
  const rowBottom = IN_BOTTOM - 26 - 18;
  const rowTop = rowBottom - STAT_H;
  const rowMid = rowTop + STAT_H / 2;

  let statX = IN_X + IN_W;
  ctx.textAlign = "left";
  for (const stat of [...d.stats].reverse()) {
    const valueW = textWidth(ctx, stat.value, 32, 600);
    const labelW = textWidth(ctx, stat.label, 16, 400);
    const w = Math.max(112, Math.max(valueW, labelW) + 28);
    statX -= w;
    ctx.save();
    roundedRectPath(ctx, statX, rowTop, w, STAT_H, 16);
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fill();
    ctx.restore();
    paintText(ctx, stat.value, statX + w / 2, rowTop + 12 + 32 * 0.95, { size: 32, weight: 600, color: stat.tone === "teal" ? TEAL : INK, align: "center" });
    paintText(ctx, stat.label, statX + w / 2, rowTop + 12 + 38 + 2 + 16 * 0.95, { size: 16, weight: 400, color: MUTED, align: "center" });
    statX -= 10;
  }

  drawRing(ctx, img.person, d.guest.name, IN_X, rowMid - 31, 62, GOLD_RING);
  const chevronX = IN_X + 62 + 10;
  paintText(ctx, "»", chevronX, rowMid + 11, { size: 30, weight: 600, color: GOLD_MID });
  const plateX = chevronX + textWidth(ctx, "»", 30, 600) + 10;
  drawPlate(ctx, img.show, d.podcast.name, plateX, rowMid - 29, 58);
  const namesX = plateX + 58 + 18;
  const namesW = Math.max(0, statX - 10 - namesX);
  paintText(ctx, fitText(ctx, d.guest.name, 26, 600, namesW), namesX, rowMid - 4, { size: 26, weight: 600, color: INK });
  paintText(ctx, fitText(ctx, `on ${d.podcast.name}`, 21, 400, namesW), namesX, rowMid + 24, { size: 21, weight: 400, color: MUTED });

  const ruleY = rowTop - 18;
  const rule = ctx.createLinearGradient(IN_X, 0, IN_X + IN_W, 0);
  rule.addColorStop(0, "rgba(224, 201, 149, 0.55)");
  rule.addColorStop(1, "rgba(224, 201, 149, 0)");
  ctx.fillStyle = rule;
  ctx.fillRect(IN_X, ruleY, IN_W, 1);

  // The middle: their face and their words, or their face alone.
  const midTop = topBaseline + 8;
  if (!d.quote) {
    drawFace(ctx, d, img.catalyst, midTop + (ruleY - midTop - 140) / 2, true);
    return;
  }
  const faceTop = midTop + 16;
  drawFace(ctx, d, img.catalyst, faceTop, false);
  const quoteTop = faceTop + 112 + 6;
  const markW = textWidth(ctx, "“", 76, 400) + 14;
  const textX = IN_X + markW;
  ctx.save();
  ctx.font = fontOf(31, 400);
  const lines = wrapText(ctx, d.quote, IN_X + IN_W - textX, 4);
  ctx.restore();
  const lineH = 31 * 1.32;
  const blockH = lines.length * lineH;
  const blockTop = quoteTop + Math.max(0, (ruleY - quoteTop - blockH) / 2);
  paintText(ctx, "“", IN_X, blockTop + 52, { size: 76, weight: 400, color: GOLD_MID });
  lines.forEach((line, i) => {
    paintText(ctx, line, textX, blockTop + i * lineH + 31 * 0.95, { size: 31, weight: 400, color: QUOTE });
  });
}
