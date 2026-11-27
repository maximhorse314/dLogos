/**
 * Inventory — the OUTCOME families: confirmed, episode live, fan video.
 *
 * CONFIRMED states the fact and its date and nothing else: pair centred,
 * "{guest} on {podcast}", then "Confirmed. {Month D, YYYY}." with the word in
 * gold ink (the celebratory treatment; no confetti). No button by default.
 *
 * EPISODE LIVE and FAN VIDEO share the media anatomy: the 16:9 violet-border
 * plate with a play glyph left, the title/line right. Episode defaults to no
 * button (the site label is the pointer); video keeps Vote (the pitch exists
 * to gather votes).
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationConfirmedData, NominationEpisodeData, NominationVideoData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { CTA_VOTE, CTA_WATCH, confirmedDateLine, pairLine, videoByLine, videoLine } from "../shared/copy";
import {
  PAD_X,
  PAD_TOP,
  W,
  CONTENT_W,
  FOOTER_TOP,
  drawPaper,
  drawWordmark,
  drawPair,
  drawFanHex,
  drawRichText,
  drawLine,
  drawFooter,
  pairWidth,
  drawVideoPlate,
  sampleCanvasColor,
} from "../shared/draw-shared";

export function drawNominationConfirmed(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationConfirmedData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const MARK = 158;
  const w = pairWidth(MARK);
  drawPair(ctx, p, {
    person: { img: img.person, name: d.guest.name },
    show: { img: img.show, name: d.podcast.name },
    x: (W - w) / 2,
    cy: 240,
    markSize: MARK,
  });

  // Two lines, growing UPWARD into the clear paper under the marks: on this
  // card the show IS the fact, so a long pair wraps rather than ellipsizing
  // the show mid-name (review round 3, CF1). The date line below never moves.
  drawRichText(ctx, p, pairLine(d), {
    x: PAD_X,
    y: 432,
    anchor: "bottom",
    maxWidth: CONTENT_W,
    maxLines: 2,
    maxSize: 46,
    minSize: 30,
    weight: 500,
    lineHeight: 1.08,
    letterSpacing: -0.8,
    align: "center",
  });

  const line = confirmedDateLine(d.confirmedOn);
  if (line) {
    // "Confirmed." carries the gold; the date stays ink. One line, centred.
    const [fact, date] = [line.slice(0, "Confirmed.".length), line.slice("Confirmed.".length)];
    drawRichText(
      ctx,
      p,
      [
        { text: fact, tone: "person" },
        { text: date, tone: "ink" },
      ],
      { x: PAD_X, y: 494, maxWidth: CONTENT_W, maxLines: 1, maxSize: 32, minSize: 24, weight: 600, lineHeight: 1.1, align: "center" },
    );
  }

  drawFooter(ctx, p, CTA_VOTE, d.cta, "none");
}

/** Shared media-left / copy-right composition for episode and video. */
function mediaCard(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  img: CandidateImages,
  args: { draw: (colX: number, colW: number) => void },
): { colX: number; colW: number } {
  const MEDIA_W = 472;
  const x = PAD_X + 8;
  const y = 190;
  drawVideoPlate(ctx, p, img.thumb, x, y, MEDIA_W);
  const colX = x + MEDIA_W + 60;
  const colW = W - PAD_X - colX;
  args.draw(colX, colW);
  return { colX, colW };
}

export function drawNominationEpisode(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationEpisodeData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const title = (d.episodeTitle ?? "").trim();
  mediaCard(ctx, p, img, {
    draw: (colX, colW) => {
      drawLine(ctx, "The episode is live", colX, 240, { size: 22, weight: 600, color: p.mutedText, letterSpacing: 0.4 });
      const head = drawRichText(ctx, p, [{ text: title, tone: "ink" }], {
        x: colX,
        y: 302,
        maxWidth: colW,
        maxLines: 3,
        maxSize: 42,
        minSize: 28,
        weight: 500,
        lineHeight: 1.12,
        letterSpacing: -0.6,
      });
      drawRichText(ctx, p, pairLine(d), {
        x: colX,
        y: head.lastBaseline + 52,
        maxWidth: colW,
        maxLines: 2,
        maxSize: 25,
        minSize: 20,
        weight: 500,
        lineHeight: 1.2,
      });
    },
  });

  drawFooter(ctx, p, CTA_WATCH, d.cta, "none");
}

export function drawNominationVideo(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationVideoData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  mediaCard(ctx, p, img, {
    draw: (colX, colW) => {
      const head = drawRichText(ctx, p, videoLine(d), {
        x: colX,
        y: 268,
        maxWidth: colW,
        maxLines: 3,
        maxSize: 44,
        minSize: 30,
        weight: 500,
        lineHeight: 1.1,
        letterSpacing: -0.6,
      });
      const by = videoByLine(d.fan?.name);
      if (by && d.fan) {
        const MARK = 44;
        const rowCy = Math.min(head.lastBaseline + 62, FOOTER_TOP - 48);
        const mat = sampleCanvasColor(ctx, colX + MARK / 2, rowCy) ?? p.paper;
        drawFanHex(ctx, p, img.fans?.[0] ?? null, d.fan.name, colX + MARK / 2, rowCy, MARK, { matColor: mat });
        drawLine(ctx, by, colX + MARK + 18, rowCy + 7, { size: 21, weight: 500, color: p.mutedText });
      }
    },
  });

  drawFooter(ctx, p, CTA_VOTE, d.cta);
}
