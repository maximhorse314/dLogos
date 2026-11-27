/**
 * NOMINATION VOICES, 2026-10 redesign (nomination-voices and
 * nomination-supporter-quote templates). Every quote is a REAL comment,
 * verbatim inside typographic quote marks.
 *
 *   one quote      the supporter-quote layout: the quote at display size,
 *                  left, the voice and "Backing {guest} on {podcast}" below it.
 *   two or three   the voices layout: stacked rows (mark, quote, name) centred
 *                  between the mini pair and the footer line.
 *
 * Both carry the mini pair top-right and the share link bottom-right; neither
 * draws a CTA button. A FAN wears the teal hex and a plain name; a HOST or
 * GUEST (a reaction quote) wears the gold ring and a gold name, so teal stays
 * fans-only.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationVoicesData, QuoteVoice } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { quoted } from "../shared/copy";
import type { AnyImage } from "../shared/draw-shared";
import {
  EDGE,
  W,
  H,
  drawFanHex,
  drawFootLine,
  drawGround,
  drawLogo,
  drawMark,
  drawPairRow,
  drawShareLink,
  fitBlock,
  fitSpans,
  inkFor,
  lineBaseline,
  paintBlock,
  paintSpans,
  paintText,
  pairSpans,
  pairWidth,
  wrapBlock,
  centredBaseline,
  type Block,
  type Ink,
  type PairSpec,
} from "../shared/draw-redesign";

const ROWS_PAIR: PairSpec = { size: 92, ring: 3, spacer: 2, radii: [22, 19, 17], gap: 28, arrow: 36 };
const QUOTE_PAIR: PairSpec = { size: 88, ring: 3, spacer: 2, radii: [20, 17, 15], gap: 28, arrow: 32, shadow: { color: "rgba(0, 0, 0, 0.2)", blur: 24, y: 10 } };

export function drawNominationVoices(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationVoicesData, img: CandidateImages): void {
  const quotes = d.quotes.slice(0, 3);
  if (quotes.length === 1) drawSupporterQuote(ctx, p, d, quotes[0], img);
  else drawRows(ctx, p, d, quotes, img);
}

/** The voice's mark: the teal hex for a fan, the gold ring for the host or the guest. */
function drawVoiceMark(ctx: CanvasRenderingContext2D, ink: Ink, q: QuoteVoice, image: AnyImage, x: number, y: number, w: number, h: number, core: [number, number]): void {
  if (q.role === "fan") {
    drawFanHex(ctx, ink, image, q.name, x, y, { w, h, coreW: core[0], coreH: core[1], font: 15 });
  } else {
    const s = Math.min(w, h);
    drawMark(ctx, ink, "person", image, q.name, x + (w - s) / 2, y + (h - s) / 2, { size: s, ring: 3, spacer: 2 });
  }
}

// ─── Two or three voices ─────────────────────────────────────────────────

const QUOTE: Block = { size: 26, weight: 460, lineHeight: 1.3, em: -0.01 };
const NAME = { size: 18, weight: 400, lineHeight: 1.3 };
const HEX = { w: 48, h: 54, core: [42, 47.3] as [number, number] };
const TEXT_X = EDGE + HEX.w + 22;
const TEXT_W = Math.min(920, W - EDGE - TEXT_X);

function drawRows(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationVoicesData, quotes: QuoteVoice[], img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);
  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, W - EDGE - pairWidth(ROWS_PAIR), 36, ROWS_PAIR);

  // Each quote takes at most two lines (three when only two voices share the band).
  const maxLines = quotes.length === 2 ? 3 : 2;
  const wraps = quotes.map((q) => wrapBlock(ctx, [{ text: quoted(q.text), tone: "ink" }], TEXT_W, maxLines, QUOTE));
  const heights = wraps.map((w) => Math.max(HEX.h, 6 + w.lines.length * QUOTE.size * QUOTE.lineHeight + 6 + NAME.size * NAME.lineHeight));
  const GAP = 30;
  const top = 136;
  const bottom = H - 100;
  const total = heights.reduce((a, b) => a + b, 0) + GAP * (quotes.length - 1);
  let y = top + Math.max(0, (bottom - top - total) / 2);

  quotes.forEach((q, i) => {
    drawVoiceMark(ctx, ink, q, img.voices?.[i] ?? null, EDGE, y, HEX.w, HEX.h, HEX.core);
    const textTop = y + 6;
    const qh = paintBlock(ctx, ink, wraps[i].lines, QUOTE, TEXT_X, textTop, TEXT_W);
    const nameTop = textTop + qh + 6;
    const fan = q.role === "fan";
    paintText(ctx, q.name, TEXT_X, lineBaseline(ctx, nameTop, NAME.size, fan ? NAME.weight : 460, NAME.lineHeight), {
      size: NAME.size,
      weight: fan ? NAME.weight : 460,
      color: fan ? ink.muted : ink.gold,
    });
    y += heights[i] + GAP;
  });

  const linkW = drawShareLink(ctx, ink, d.cta);
  drawFootLine(ctx, pairSpans(ink, "Backing ", d.guest.name, " on ", d.podcast.name, 460), linkW);
}

// ─── One voice ───────────────────────────────────────────────────────────

const BIG: Block = { size: 52, weight: 460, lineHeight: 1.14, em: -0.02 };

function drawSupporterQuote(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationVoicesData, q: QuoteVoice, img: CandidateImages): void {
  const ink = inkFor(p, "cool");
  drawGround(ctx, ink, img);
  drawLogo(ctx, img);
  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, W - EDGE - pairWidth(QUOTE_PAIR), 40, QUOTE_PAIR);

  // The quote, balanced, vertically centred between 112 and H - 152.
  const maxW = Math.min(1000, W - EDGE * 2);
  const fit = fitBlock(ctx, [{ text: quoted(q.text), tone: "ink" }], maxW, 4, BIG, 32, true);
  const blockH = fit.lines.length * fit.block.size * fit.block.lineHeight;
  const top = 112;
  const bottom = H - 152;
  paintBlock(ctx, ink, fit.lines, fit.block, EDGE, top + Math.max(0, (bottom - top - blockH) / 2), maxW);

  // The voice row, then the attribution, stacked up from the bottom edge.
  const linkW = drawShareLink(ctx, ink, d.cta);
  const attrH = 22 * 1.35;
  const attrTop = H - EDGE - attrH;
  const rowTop = attrTop - 10 - 48;
  drawVoiceMark(ctx, ink, q, img.voices?.[0] ?? null, EDGE, rowTop, 44, 48, [38, 41.5]);
  const fan = q.role === "fan";
  const nameFit = fitSpans(ctx, [{ text: q.name, color: fan ? ink.ink : ink.gold, name: true }], W - EDGE * 2 - 58, { size: 22, weight: 540 }, 22);
  paintSpans(ctx, nameFit.spans, EDGE + 44 + 14, centredBaseline(ctx, rowTop, 48, 22, 540), 22, 540);

  const room = W - EDGE * 2 - linkW - 24;
  const attr = fitSpans(ctx, pairSpans(ink, "Backing ", d.guest.name, " on ", d.podcast.name, 540), room, { size: 22, weight: 400 }, 16);
  paintSpans(ctx, attr.spans, EDGE, lineBaseline(ctx, attrTop, attr.size, 400, 1.35) + (22 - attr.size) * 0.5, attr.size, 400);
}
