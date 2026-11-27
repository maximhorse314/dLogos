/**
 * The podcast page's five print families.
 *
 *   board    the size of the demand board (nominationsCount), dark
 *   wall     the board as faces, ranked and sized by rank
 *   duel     the top two names and their counts
 *   crowd    the board's whole audience (votesTotal + recentVoters)
 *   podium   the top three on a ranked pedestal
 *
 * Same rule as the speaker set: every figure is `PodcastCardData`'s, nothing is
 * derived that the loader did not measure, and a family with a hole in its
 * facts is withheld by `availability.ts` rather than drawn hollow here.
 */

import type { CandidatePalette } from "../shared/palette";
import { GOLD_FILL, paletteFor } from "../shared/palette";
import type { PodcastCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import {
  BOARD_LEAD,
  CROWD_LEAD,
  CTA_NOMINATE,
  CTA_VOTE,
  PODCAST_DUEL_FOOT,
  PODIUM_EYEBROW,
  WALL_EYEBROW,
  WALL_FOOT,
  RECENT_VOTERS_LABEL,
  formatCount,
  plural,
} from "../shared/copy";
import {
  CONTENT_W,
  CTA_H,
  FOOTER_TOP,
  H,
  PAD_TOP,
  PAD_X,
  W,
  drawFanHex,
  drawFooter,
  drawLine,
  drawPaper,
  drawPersonCircle,
  drawFooterCta,
  footerSiteLabel,
  drawRichText,
  drawShowPlate,
  drawSiteLabel,
  drawWordmark,
  markOuterPad,
  measureOne,
  personRadiusForOuter,
  plateSizeForOuter,
} from "../shared/draw-shared";
import {
  drawArcField,
  drawBigNumeral,
  drawFittedLine,
  drawFramedPhoto,
  drawEdgeWash,
  drawGoldChip,
  drawGrain,
  drawPlinth,
  drawPlinthRim,
  drawRayField,
  drawSiteLabelWash,
  withGroundedShadow,
  withObjectShadow,
} from "../shared/draw-print";
import { accentStops, drawDuotonePortrait, goldStops } from "../shared/duotone";
import { createScratchCanvas } from "../shared/scratch";
import type { AnyImage } from "../shared/draw-shared";

/**
 * P1 — the board, and the one DARK card in the set.
 *
 * It uses the renderer's full dark palette rather than a recolour of the light
 * one, so every token (paper, ink, muted, gold) is the shipped dark value and
 * the card is legible by the same measurements as everything else.
 */
export function drawPodcastBoard(ctx: CanvasRenderingContext2D, _p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  const p = paletteFor("dark");
  drawPaper(ctx, p, img.background);
  drawRayField(ctx, { cx: W * 0.72, cy: H * 0.38, color: "rgba(130,107,255,0.34)", inner: 60, outer: 520 });

  if (img.show) {
    drawDuotonePortrait(ctx, img.show, {
      x: W - 640,
      y: 0,
      w: 640,
      h: H,
      stops: accentStops(p),
      fadeFrom: "left",
      fadeSpan: 0.2,
      // SCREEN on the dark card: the pull's shadow end sinks into the dark
      // paper and the figure emerges out of it, which is the composition.
      composite: "screen",
      options: { position: "top center", blend: 0.5 },
    });
  }

  // TWO CLEARING WASHES over the pull, under every line (v6). The show's name
  // is the longest line on the card and its tail runs into the portrait's left
  // edge, where the screen-blended dither is at its noisiest; the site label
  // sits in the same dust down in the corner. Both grounds are cleared back to
  // the dark paper rather than the type being moved off the composition.
  drawEdgeWash(ctx, { x: W - 640, y: 0, w: 170, h: H, color: p.paper });
  drawSiteLabelWash(ctx, p);

  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  drawBigNumeral(ctx, {
    text: formatCount(d.nominationsCount ?? 0),
    x: PAD_X - 18,
    baseline: 312,
    size: 362,
    color: p.ink,
    misColor: p.accent,
    maxWidth: 620,
  });
  drawLine(ctx, BOARD_LEAD, PAD_X - 8, 388, { size: 42, weight: 400, color: p.mutedText });
  drawFittedLine(ctx, d.podcast.name, PAD_X - 8, 456, {
    size: 56,
    minSize: 30,
    weight: 600,
    color: "#a78bfa",
    letterSpacing: -1.1,
    maxWidth: 660,
  });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_NOMINATE, d.cta, "primary", "left", { haloSiteLabel: true });
}

/** How many faces the wall paints when it has them. */
export const WALL_MAX_FACES = 8;

/** P2 — the wall. The board as faces on two ground lines, sized by rank. */
export function drawPodcastWall(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawArcField(ctx, { cx: W * 1.12, cy: H * 1.18, color: p.theme === "dark" ? "rgba(227,189,106,0.11)" : "rgba(148,120,69,0.13)", from: 46, to: 900 });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  drawLine(ctx, WALL_EYEBROW, PAD_X, 152, { size: 28, weight: 400, color: p.mutedText });
  drawFittedLine(ctx, d.podcast.name, PAD_X, 207, {
    size: 47,
    minSize: 26,
    weight: 600,
    color: p.accentStrong,
    letterSpacing: -0.95,
    maxWidth: 540,
  });
  drawBigNumeral(ctx, {
    text: formatCount(d.nominationsCount ?? 0),
    x: PAD_X - 6,
    baseline: 412,
    size: 200,
    color: p.ink,
    misColor: p.theme === "dark" ? p.accent : p.accentStrong,
    maxWidth: 500,
  });
  drawLine(ctx, WALL_FOOT, PAD_X, 477, { size: 40, weight: 500, color: p.ink, letterSpacing: -0.6 });

  // TWO REGISTERS, EACH ON ITS OWN GROUND LINE (v5), separated by a hairline.
  //
  // ABOVE: the three guests the loader carries counts for, standing on one line
  // with their counts chipped dead centre on each guest's own axis. BELOW: the
  // rest of the board, bottom-aligned on a second line and descending in scale,
  // with NO numbers — rank is read through size alone, because the loader holds
  // no count for them and a card never invents one.
  //
  // The old arrangement fanned all eight at angles. Straightened, the two rows
  // have to be built from an edge that every mark shares, and the shared edge is
  // the GROUND: a row of circles of different sizes reads as a shelf when their
  // bottoms line up and as a scatter when their centres do.
  const RANKED_GROUND = 300;
  const UNRANKED_GROUND = 520;
  const ranked: Array<{ outer: number; left: number; chip: number }> = [
    { outer: 190, left: 620, chip: 19 },
    { outer: 150, left: 830, chip: 19 },
    { outer: 132, left: 1002, chip: 19 },
  ];
  const unranked: Array<{ outer: number; left: number }> = [
    { outer: 104, left: 636 },
    { outer: 98, left: 751 },
    { outer: 92, left: 860 },
    { outer: 88, left: 962 },
    { outer: 82, left: 1059 },
  ];
  const guests = d.topGuests.slice(0, WALL_MAX_FACES);
  guests.forEach((t, i) => {
    const slot = ranked[i] ?? unranked[i - ranked.length];
    if (!slot) return;
    const isRanked = i < ranked.length;
    const cx = slot.left + slot.outer / 2;
    const cy = (isRanked ? RANKED_GROUND : UNRANKED_GROUND) - slot.outer / 2;
    withObjectShadow(ctx, () => drawPersonCircle(ctx, p, img.people?.[i] ?? null, t.guest.name, cx, cy, personRadiusForOuter(slot.outer)));
    if (isRanked && "chip" in slot) {
      drawGoldChip(ctx, p, { label: plural(t.votes, "vote"), x: cx, y: RANKED_GROUND + 14, size: slot.chip, align: "center" });
    }
  });

  // The rule between the two registers: what is counted, and what is not.
  if (guests.length > ranked.length) {
    ctx.save();
    ctx.fillStyle = p.hairlineStrong;
    ctx.fillRect(620, 372, 514, 1);
    ctx.restore();
  }

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_NOMINATE, d.cta);
}

/** P3 — head to head. The top two as framed gold prints sitting on the paper. */
export function drawPodcastDuel(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const [first, second] = d.topGuests;
  if (!first || !second) return;

  // THE SHOW IS A CORNER BADGE (v5), right-aligned to the card's own margin.
  //
  // It used to sit mid-top with its name running off toward the right edge, and
  // the name overshot: a lockup that starts in the middle and ends past the
  // margin has no edge to align to. Anchoring the PLATE to the right margin and
  // hanging the name off its left gives the pair one edge, and the name grows
  // leftward into empty paper instead of off the card.
  const SHOW_OUTER = 78;
  const showPlate = plateSizeForOuter(SHOW_OUTER);
  const showPad = markOuterPad(showPlate / 2);
  const showLeft = W - PAD_X - SHOW_OUTER;
  drawShowPlate(ctx, p, img.show, d.podcast.name, showLeft + showPad, 40 + showPad, showPlate);
  drawFittedLine(ctx, d.podcast.name, showLeft - 16, 86, {
    size: 24,
    minSize: 16,
    weight: 500,
    color: p.mutedText,
    align: "right",
    maxWidth: 420,
  });

  // BOTH FRAMES TOP-ALIGNED AND STRAIGHT (v5), the leader on the card's own
  // margin. The scale difference between the two prints is the composition, and
  // a shared top edge is what makes it read as scale rather than as two
  // photographs dropped at two angles.
  //
  // BOTH THEN CAME DOWN ~8.5% (v6). At 288x360 and 186x232 the right-hand print
  // reached up into the corner badge and collided with it, so they are scaled
  // TOGETHER — 264/330 against 170/212 holds the 0.644 ratio that carries the
  // comparison — and the shared top edge drops to 140, which leaves the badge
  // 22px of clear paper above the smaller frame.
  const FRAME_TOP = 140;
  const LEAD_W = 264;
  const LEAD_H = 330;
  const RUNNER_W = 170;
  const RUNNER_H = 212;
  const RUNNER_PAD = 9;
  // The runner's frame right-aligns to the SAME margin the badge does, so the
  // two right-hand objects share one edge instead of missing it by a few px.
  const RUNNER_X = W - PAD_X - RUNNER_W - RUNNER_PAD * 2;
  const duotoned = (src: AnyImage, w: number, h: number): HTMLCanvasElement | null => {
    if (!src) return null;
    const scratch = createScratchCanvas(w, h);
    if (!scratch) return null;
    const sc = scratch.getContext("2d");
    if (!sc) return null;
    drawDuotonePortrait(sc, src, { x: 0, y: 0, w, h, stops: goldStops(p), options: { position: "top center" } });
    return scratch;
  };

  drawFramedPhoto(ctx, {
    img: duotoned(img.people?.[0] ?? null, LEAD_W, LEAD_H) as unknown as HTMLImageElement | null,
    x: PAD_X,
    y: FRAME_TOP,
    w: LEAD_W,
    h: LEAD_H,
    placeholder: p.placeholder,
  });

  // The middle column follows the narrower lead frame in by 24px rather than
  // leaving a gutter where the print used to be.
  drawFittedLine(ctx, first.guest.name, 400, 183, { size: 38, minSize: 24, weight: 600, color: p.nameInk, letterSpacing: -0.6, maxWidth: 390 });
  drawBigNumeral(ctx, {
    text: formatCount(first.votes),
    x: 396,
    baseline: 356,
    size: 178,
    color: p.ink,
    misColor: p.theme === "dark" ? p.accent : p.accentStrong,
    maxWidth: 400,
  });
  drawLine(ctx, "votes", 406, 396, { size: 27, weight: 500, color: p.mutedText });
  drawLine(ctx, PODCAST_DUEL_FOOT, 406, 463, { size: 29, weight: 400, color: p.mutedText });

  // The divider keeps its 48px of clear paper to the runner's frame and its
  // bottom stays where it was; only its top follows the frames down.
  ctx.save();
  ctx.fillStyle = p.hairlineStrong;
  ctx.fillRect(RUNNER_X - 48, FRAME_TOP, 1, H - FRAME_TOP - 120);
  ctx.restore();

  drawFramedPhoto(ctx, {
    img: duotoned(img.people?.[1] ?? null, RUNNER_W, RUNNER_H) as unknown as HTMLImageElement | null,
    x: RUNNER_X,
    y: FRAME_TOP,
    w: RUNNER_W,
    h: RUNNER_H,
    pad: RUNNER_PAD,
    placeholder: p.placeholder,
  });
  drawFittedLine(ctx, second.guest.name, RUNNER_X, 416, { size: 28, minSize: 18, weight: 600, color: p.nameInk, maxWidth: W - PAD_X - RUNNER_X });
  const runnerText = formatCount(second.votes);
  // Measured off the numeral rather than a fixed offset: "218" and "1,204" are
  // different widths and the unit follows the figure. The numeral's own budget
  // is measured too, because the column now starts 48px further right and a
  // four-figure count set at 80px would otherwise push "votes" past the margin.
  const UNIT = { size: 22, weight: 500 };
  const unitW = measureOne(ctx, "votes", UNIT);
  // The figure hangs 2px left of the frame it sits under: a digit's side
  // bearing is wider than a photograph's edge, so flush numbers read as inset.
  const RUNNER_FIGURE_X = RUNNER_X - 2;
  const runnerSize = drawBigNumeral(ctx, {
    text: runnerText,
    x: RUNNER_FIGURE_X,
    baseline: 492,
    size: 80,
    color: p.ink,
    misColor: p.accentStrong,
    maxWidth: W - PAD_X - RUNNER_X - unitW - 12,
  });
  const runnerW = measureOne(ctx, runnerText, { size: runnerSize, weight: 700, letterSpacing: runnerSize * -0.045 });
  drawLine(ctx, "votes", RUNNER_FIGURE_X + runnerW + 12, 492, { ...UNIT, color: p.mutedText });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_VOTE, d.cta);
}

/** P4 — the crowd. The audience as photographic hexes over a radiating field. */
export function drawPodcastCrowd(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawRayField(ctx, { cx: W * 0.82, cy: H * 0.3, color: p.theme === "dark" ? "rgba(227,189,106,0.16)" : "rgba(148,120,69,0.20)", inner: 90, outer: 430 });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const total = d.votesTotal ?? 0;
  drawBigNumeral(ctx, {
    text: formatCount(total),
    x: PAD_X - 16,
    baseline: 318,
    size: 224,
    color: p.ink,
    misColor: p.theme === "dark" ? p.accent : p.accentStrong,
    maxWidth: 690,
  });
  drawLine(ctx, CROWD_LEAD, PAD_X - 8, 391, { size: 40, weight: 400, color: p.ink });

  // THE SHOW NAME IS A LOCKUP, NOT A LINE (v5). The name used to start at the
  // margin with nothing to its left, so the card's subject was the only thing on
  // it with no mark; a 76px plate at the margin anchors it and makes the bottom
  // half read as "these votes, on THIS show" rather than as a caption.
  const SHOW_OUTER = 76;
  const showPlate = plateSizeForOuter(SHOW_OUTER);
  const showPad = markOuterPad(showPlate / 2);
  withObjectShadow(ctx, () => drawShowPlate(ctx, p, img.show, d.podcast.name, PAD_X + showPad, 416 + showPad, showPlate));
  drawFittedLine(ctx, d.podcast.name, PAD_X + SHOW_OUTER + 16, 468, {
    size: 48,
    minSize: 26,
    weight: 600,
    color: p.accentStrong,
    letterSpacing: -0.96,
    maxWidth: 760 - SHOW_OUTER,
  });

  const fans = (d.recentVoters ?? []).slice(0, 5);
  const hexes: Array<{ cx: number; cy: number; w: number }> = [
    { cx: 871, cy: 185, w: 118 },
    { cx: 960, cy: 246, w: 108 },
    { cx: 1047, cy: 180, w: 98 },
    { cx: 1121, cy: 253, w: 90 },
    { cx: 1028, cy: 302, w: 84 },
  ];
  fans.forEach((fan, i) => {
    const h = hexes[i];
    if (!h) return;
    drawFanHex(ctx, p, img.fans?.[i] ?? null, fan.name, h.cx, h.cy, h.w);
  });

  // A LABEL, never a count: see `RECENT_VOTERS_LABEL`. The card's own numeral
  // already states the magnitude, in the unit the page actually measured.
  if (fans.length > 0) drawLine(ctx, RECENT_VOTERS_LABEL, 1010, 400, { size: 22, weight: 500, color: p.mutedText, align: "center" });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_VOTE, d.cta);
}

/** The podium's plinth width: one block, three heights. */
export const PODIUM_PLINTH_W = 260;

/**
 * THE PODIUM'S SEATING LAW, as data, because it is the part of this card that
 * has already been got wrong twice and a number buried in a draw call is a
 * number nobody re-reads.
 *
 * `rim` does double duty on purpose. It is the height of the front lip painted
 * over the figure, AND it is how far the ring's base dips below the plinth's top
 * edge — because those are the same distance. The arc terminates exactly at the
 * rim's lower edge: no sliver of the circle pokes out beneath the lip, and no
 * more of the figure is covered than the lip itself. At 8-10px against figures
 * of 136-186 that is 5-6% of each circle, which is the whole budget: enough
 * that the podium's edge line crosses the figure and it reads as STANDING ON,
 * little enough that nothing reads as cut off.
 *
 * `contact` is the shadow pooled on the face under each figure, clipped to the
 * plinth and rising `rim` above its top edge so the pool starts hard at the
 * line rather than drifting down the face.
 */
export const PODIUM_STANDS = [
  { rank: 2, x: 194, top: 400, h: 230, outer: 150, rim: 9, contact: { w: 124, h: 26 }, numSize: 60, numTop: 20, nameTop: 96, voteTop: 134, nameSize: 25, voteSize: 30 },
  { rank: 1, x: 470, top: 330, h: 300, outer: 186, rim: 10, contact: { w: 150, h: 30 }, numSize: 72, numTop: 22, nameTop: 112, voteTop: 150, nameSize: 26, voteSize: 33 },
  { rank: 3, x: 746, top: 444, h: 186, outer: 136, rim: 8, contact: { w: 110, h: 24 }, numSize: 52, numTop: 16, nameTop: 78, voteTop: 112, nameSize: 24, voteSize: 28 },
] as const;

/**
 * P15 — the podium. The board's top three on a ranked pedestal.
 *
 * The site label moves to the TOP edge on this one composition, because the
 * footer band is where the plinths stand and a muted line straddling ink and
 * paper reads as a mistake. The CTA is centred by default and stands on the
 * winner's plinth.
 *
 * TWO FAILURE MODES ARE KNOWN HERE, and they pull in opposite directions.
 * Figures painted wholly in front of the plinths, with a soft displaced shadow,
 * read as LEVITATING (the v5 note). Figures painted behind them, with the top
 * edge cutting across the base, read as CUT OFF (the v6 note). Flipping the
 * paint order between the two only trades one for the other, so neither is the
 * answer: the figure stands in front of the plinth BODY and behind a thin front
 * RIM, and the seating is carried by contact — see `PODIUM_STANDS`. Any change
 * here has to keep base contact with the top edge AND zero clipping, judged at
 * feed-thumbnail size.
 */
export function drawPodcastPodium(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const top = d.topGuests.slice(0, 3);
  if (top.length < 3) return;

  drawLine(ctx, PODIUM_EYEBROW, W / 2, 78, { size: 27, weight: 500, color: p.mutedText, align: "center" });
  drawFittedLine(ctx, d.podcast.name, W / 2, 128, {
    size: 44,
    minSize: 26,
    weight: 600,
    color: p.accentStrong,
    align: "center",
    letterSpacing: -0.9,
    maxWidth: CONTENT_W,
  });

  // Order on the podium is 2, 1, 3 left to right; the array is rank order.
  // Text is placed from each plinth's OWN TOP, not from its bottom: the winner's
  // plinth is the tallest and its bottom is where the centred CTA stands, so a
  // bottom-anchored line lands under the button (which is exactly what it did).
  const stands = PODIUM_STANDS.map((s) => ({ ...s, guest: top[s.rank - 1] }));
  const inkOnPlinth = p.theme === "dark" ? p.ink : p.paper;

  // PASS 1 — the plinth bodies and their faces, with the contact pool.
  for (const s of stands) {
    drawPlinth(ctx, p, { x: s.x, y: s.top, w: PODIUM_PLINTH_W, h: s.h, contact: { ...s.contact, rise: s.rim } });
    const cx = s.x + PODIUM_PLINTH_W / 2;
    ctx.save();
    ctx.globalAlpha = 0.5;
    drawLine(ctx, String(s.rank), cx, s.top + s.numTop + s.numSize * 0.87, { size: s.numSize, weight: 700, color: inkOnPlinth, align: "center" });
    ctx.restore();
    drawFittedLine(ctx, s.guest.guest.name, cx, s.top + s.nameTop + s.nameSize * 0.87, {
      size: s.nameSize,
      minSize: 15,
      weight: 600,
      color: inkOnPlinth,
      align: "center",
      maxWidth: PODIUM_PLINTH_W - 28,
    });
    drawFittedLine(ctx, plural(s.guest.votes, "vote"), cx, s.top + s.voteTop + s.voteSize * 0.87, {
      size: s.voteSize,
      minSize: 17,
      weight: s.rank === 1 ? 700 : 600,
      color: GOLD_FILL,
      align: "center",
      maxWidth: PODIUM_PLINTH_W - 28,
    });
  }

  // PASS 2 — the figures, IN FRONT of the bodies so nothing of a face is lost,
  // each one's base landing exactly on its plinth's top edge, on a tight
  // grounded shadow rather than the card's floating-object one.
  for (const s of stands) {
    const r = personRadiusForOuter(s.outer);
    const cx = s.x + PODIUM_PLINTH_W / 2;
    const cy = s.top + s.rim - (r + markOuterPad(r));
    withGroundedShadow(ctx, () => drawPersonCircle(ctx, p, img.people?.[s.rank - 1] ?? null, s.guest.guest.name, cx, cy, r));
  }

  // PASS 3 — the front rims, over the last few pixels of each figure. This is
  // the only thing painted above the rings, and it is what seats them.
  for (const s of stands) {
    drawPlinthRim(ctx, p, { x: s.x, y: s.top, w: PODIUM_PLINTH_W, h: s.rim });
  }

  drawGrain(ctx, p);
  // THE SITE LINE IS BACK ON THE FOOTER'S OWN BASELINE. It used to sit at the
  // top edge because the plinths filled the footer band; pulling the podium in
  // to 260px stands leaves clear paper to the right of the third plinth, so this
  // family shares the one baseline every other card has instead of being the
  // exception. The CTA still stands on the winner's plinth.
  // The label shares the paper right of the third plinth, so that is its room.
  const plinthsRight = Math.max(...stands.map((s) => s.x + PODIUM_PLINTH_W));
  drawSiteLabel(ctx, p, footerSiteLabel(ctx, d.cta, plinthsRight), W - PAD_X, FOOTER_TOP + CTA_H / 2 + 7);
  drawFooterCta(ctx, p, CTA_VOTE, d.cta, "gold", "center");
}
