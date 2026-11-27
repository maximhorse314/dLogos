/**
 * The speaker print families the 2026-10 designs did not redraw.
 *
 *   tally                  the one number the page is about (votesTotal)
 *   crowd                  the people rather than the number (recentVoters)
 *   plinth                 one room, one person at the top of it (topShows[0])
 *
 * Tally-centred, rooms and the duel were redrawn and live in
 * draw-speaker-redesign.ts.
 *
 * Every figure comes from `SpeakerCardData` and nothing is derived that the
 * loader did not measure. The compositions are the approved v3 set; the marks,
 * the palette, the CTA and the footer are `draw-shared`'s, and the print layer
 * (grain, rays, arcs, the off-register numeral) is `draw-print`'s.
 */

import type { CandidatePalette } from "../shared/palette";
import type { SpeakerCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import {
  CTA_VOTE,
  crowdSentence,
  formatCount,
  plinthFoot,
  plinthHeadline,
  plinthRankChip,
  tallyAcross,
  votesForSpeaker,
  votesInAll,
} from "../shared/copy";
import {
  H,
  PAD_TOP,
  PAD_X,
  W,
  drawFanHexStack,
  drawFooter,
  drawLine,
  drawPaper,
  drawPersonCircle,
  drawRichText,
  drawWordmark,
  personRadiusForOuter,
} from "../shared/draw-shared";
import {
  drawArcField,
  drawBigNumeral,
  drawGoldChip,
  drawGrain,
  drawRayField,
  drawSiteLabelWash,
  withObjectShadow,
} from "../shared/draw-print";
import { drawDuotonePortrait, goldStops } from "../shared/duotone";

const HERO_MIS = (p: CandidatePalette) => (p.theme === "dark" ? p.accent : p.accentStrong);

/** S1 — the tally. The figure, the person as a gold screenprint bleeding off the right. */
export function drawSpeakerTally(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawRayField(ctx, { cx: W * 0.74, cy: H * 0.42, color: p.theme === "dark" ? "rgba(227,189,106,0.22)" : "rgba(148,120,69,0.28)", inner: 40, outer: 520 });

  if (img.person) {
    drawDuotonePortrait(ctx, img.person, {
      x: W - 720,
      y: 0,
      w: 720,
      h: H,
      stops: goldStops(p),
      fadeFrom: "left",
      fadeSpan: 0.16,
      // MULTIPLY, as the approved pull does: the print's paper end vanishes
      // into the card so the figure reads as ink on the stock rather than as a
      // photograph laid over it.
      composite: p.theme === "dark" ? "screen" : "multiply",
      options: { position: "top center", blend: 0.46 },
    });
  }

  // The pull runs to the bottom-right corner, which is where `dlogos.xyz` sits,
  // and the dither down there is dense enough to swallow a 20px line. Haloing
  // the glyphs was not enough on its own, so the GROUND is cleared back to paper
  // first: over the portrait, under every mark and every line.
  drawSiteLabelWash(ctx, p);

  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const total = d.votesTotal ?? 0;
  drawBigNumeral(ctx, {
    text: formatCount(total),
    x: PAD_X - 16,
    baseline: 356,
    size: 236,
    color: p.ink,
    misColor: HERO_MIS(p),
    maxWidth: 640,
  });
  drawRichText(ctx, p, votesForSpeaker(d), {
    x: PAD_X - 8,
    y: 424,
    maxWidth: 600,
    maxLines: 2,
    maxSize: 46,
    minSize: 30,
    weight: 500,
    lineHeight: 1.1,
    letterSpacing: -0.9,
  });
  const across = tallyAcross(d.showsCount);
  if (across) drawLine(ctx, across, PAD_X - 8, 492, { size: 30, weight: 400, color: p.mutedText });

  drawGrain(ctx, p);
  // The pull bleeds to the right edge, which is where the site label lives.
  drawFooter(ctx, p, CTA_VOTE, d.cta, "primary", "left", { haloSiteLabel: true });
}

/** S4 — the crowd. Named voters wearing their hexes, the remainder counted. */
export function drawSpeakerCrowd(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawArcField(ctx, { cx: W * 0.86, cy: H * 0.36, color: p.theme === "dark" ? "rgba(227,189,106,0.14)" : "rgba(148,120,69,0.17)", from: 46, to: 560 });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const fans = (d.recentVoters ?? []).slice(0, 5);
  const total = d.votesTotal ?? 0;
  const sentence = crowdSentence(fans.map((f) => f.name), [
    { text: d.speaker.name, tone: "person" },
    { text: ".", tone: "ink" },
  ]);
  drawRichText(ctx, p, sentence, {
    x: PAD_X,
    y: 176,
    maxWidth: 700,
    maxLines: 4,
    maxSize: 54,
    minSize: 30,
    weight: 500,
    lineHeight: 1.3,
    letterSpacing: -0.9,
  });
  // The faces sit UNDER the sentence, on the left column, as the register's own
  // stack molecule. They were on the right first and the speaker's ring painted
  // straight over them: the portrait is 250px across and owns that half of the
  // card, so nothing else can live there.
  const stackW = drawFanHexStack(ctx, p, { fans: fans.map((f, i) => ({ img: img.fans?.[i] ?? null, name: f.name })), x: PAD_X, cy: 452, width: 72 });
  drawLine(ctx, votesInAll(total), PAD_X + stackW + 28, 462, { size: 29, weight: 400, color: p.mutedText });

  const R = 125;
  withObjectShadow(ctx, () => drawPersonCircle(ctx, p, img.person, d.speaker.name, 874 + R, 158 + R, R));

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_VOTE, d.cta);
}

/**
 * S16 — one room, one person at the top of it.
 *
 * THE PLINTH IS GONE (v5). It was a pedestal the speaker stood on, and it
 * failed twice over: it overlapped the site line at the bottom right, and the
 * designer could not see what it was for. The elevation is the RAY FIELD now —
 * the portrait sits exactly at its origin, so the field radiates from the person
 * rather than decorating the corner behind them — and the standing is stated as
 * a chip instead of implied by furniture. The site line gets its paper back.
 */
const PLINTH_RING_OUTER = 310;

export function drawSpeakerPlinth(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  // The ring's own centre. One constant, so the field and the portrait cannot
  // drift apart into a halo that sits beside its subject.
  const RING_CX = W * 0.8;
  const RING_CY = H * 0.38;
  drawRayField(ctx, {
    cx: RING_CX,
    cy: RING_CY,
    color: p.theme === "dark" ? "rgba(227,189,106,0.20)" : "rgba(148,120,69,0.26)",
    inner: 120,
    outer: 470,
  });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const room = d.topShows[0];
  if (!room) return;

  drawBigNumeral(ctx, {
    text: formatCount(room.votes),
    x: PAD_X - 16,
    baseline: 286,
    size: 200,
    color: p.ink,
    misColor: HERO_MIS(p),
    maxWidth: 560,
  });
  drawRichText(ctx, p, plinthHeadline(d), {
    x: PAD_X - 8,
    y: 346,
    // Narrow enough to break before "here.", which is the beat the sentence is
    // built around, and clear of the 310px ring on the right.
    maxWidth: 480,
    maxLines: 2,
    maxSize: 46,
    minSize: 30,
    weight: 500,
    lineHeight: 1.32,
    letterSpacing: -0.7,
  });
  drawRichText(ctx, p, plinthFoot(room.show), {
    x: PAD_X - 6,
    y: 484,
    maxWidth: 620,
    maxLines: 1,
    maxSize: 28,
    minSize: 20,
    weight: 400,
    lineHeight: 1.2,
  });

  const R = personRadiusForOuter(PLINTH_RING_OUTER);
  withObjectShadow(ctx, () => drawPersonCircle(ctx, p, img.person, d.speaker.name, RING_CX, RING_CY, R));

  // The rank, on the ring's own axis, and DROPPED when either half of the claim
  // is missing (see `plinthRankChip`). The card reads without it.
  const rank = plinthRankChip(room.board);
  if (rank) drawGoldChip(ctx, p, { label: rank, x: RING_CX, y: RING_CY + PLINTH_RING_OUTER / 2 + 30, align: "center" });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_VOTE, d.cta);
}
