/**
 * The five PLEDGE families.
 *
 *   pot         the section's headline state: the total, the people, the destination
 *   milestone   the distance to the next rung on the app's own money ladder
 *   backers     the people behind the money, wearing the gold pledge hex
 *   personal    ONE backer's own card, delegated to the shipped renderer
 *   founding    the empty state's ask, which carries no figures at all
 *
 * PLEDGING IS DARK ON PRODUCTION behind `pledging-v1`. These are templates for
 * launch, and the families module gates them on the same `pledgingUi` display
 * rule every other pledging affordance reads, so a card cannot appear on a
 * surface where the feature is off.
 *
 * WHAT IS NOT HERE. No charge-condition line, no agency sentence, no
 * deductibility claim. Those are the MECHANISM, they need three sentences to
 * state honestly, and the page states them; compressing a legal obligation onto
 * a 1200x630 image is worse than leaving it to the surface that has room. The
 * shipped personal card made exactly this call and `backerCardQualifier.test.ts`
 * pins the absence. Every string that IS drawn comes from `pledgeCopy.ts`,
 * which imports the shipped ones rather than retyping them.
 *
 * GOLD IS MONEY IN TYPE, not in the marks. The backer hexes are TEAL like every
 * other fan hex in the set (the 2026-08-26 ruling, which reversed v4's gold
 * pledge variant): a backer is a fan, the hexagon is the shape that says so, and
 * no card in the set carries a gold hex any more. The amounts, the eyebrow and
 * the CTA are where gold means money.
 */

import type { CandidatePalette } from "../shared/palette";
import { GOLD_FILL, GOLD_RING_STOPS, GOLD_TEXT_MIN_SIZE } from "../shared/palette";
import type {
  NominationPledgeBackerData,
  NominationPledgeData,
  NominationPledgeFoundingData,
} from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { formatCount, plural } from "../shared/copy";
import {
  BENEFICIARY_EYEBROW,
  CTA_PLEDGE,
  PLEDGE_EYEBROW,
  backerLine,
  backerSplitLine,
  backersPledgedSentence,
  backersUnit,
  pledgeAmountLabel,
  pledgeForPair,
  pledgeGoalRemaining,
  pledgeMilestoneCents,
  pledgeMilestoneGapCents,
  pledgeMilestoneLine,
  pledgedBySentence,
} from "./pledgeCopy";
import type { AnyImage } from "../shared/draw-shared";
import { drawPledgeFoundingCard } from "./draw-pledge-founding";
import {
  CONTENT_W,
  H,
  PAD_TOP,
  PAD_X,
  W,
  drawFanHex,
  drawFooter,
  drawLine,
  drawPaper,
  drawPersonCircle,
  drawRichText,
  drawShowPlate,
  drawWordmark,
  markOuterPad,
  measureOne,
  personRadiusForOuter,
  plateSizeForOuter,
} from "../shared/draw-shared";
import {
  baselineFromTop,
  drawArcField,
  drawBigNumeral,
  drawFittedLine,
  drawGoldChip,
  drawGrain,
  drawOrgTile,
  drawSystemArrow,
  lineBoxBottom,
  numeralBaselineFromTop,
  numeralBoxBottom,
  withObjectShadow,
} from "../shared/draw-print";
import { drawBackerCard } from "../boost/draw-backer-card";

/**
 * A pair stacked on ONE VERTICAL AXIS: the guest above, the show below, the
 * design system's arrow turned down between them.
 *
 * Shared by the two families the v5 pass moved onto a vertical axis (the
 * milestone card here and the personal backer card's own layout), so the axis,
 * the arrow and the mark sizes are decided once. A pair drawn twice is a pair
 * that ends up on two different axes.
 */
function drawVerticalPair(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: {
    cx: number;
    guestCy: number;
    showCy: number;
    outer: number;
    arrow: number;
    guest: { img: AnyImage; name: string };
    show: { img: AnyImage; name: string };
  },
): void {
  const { cx, outer } = args;
  const plate = plateSizeForOuter(outer);
  const pad = markOuterPad(plate / 2);
  withObjectShadow(ctx, () => drawPersonCircle(ctx, p, args.guest.img, args.guest.name, cx, args.guestCy, personRadiusForOuter(outer)));
  drawSystemArrow(ctx, { cx, cy: (args.guestCy + args.showCy) / 2, size: args.arrow, direction: "down" });
  withObjectShadow(ctx, () => drawShowPlate(ctx, p, args.show.img, args.show.name, cx - outer / 2 + pad, args.showCy - outer / 2 + pad, plate));
}

/** The beneficiary lockup: the white logo tile, the eyebrow, the name. */
function drawBeneficiary(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  args: { name: string; logo: CandidateImages["thumb"]; x: number; y: number; tile: number; centred?: boolean; maxWidth: number },
): void {
  const { tile } = args;
  const nameSize = 30;
  const nameW = Math.min(args.maxWidth, measureOne(ctx, args.name, { size: nameSize, weight: 600, letterSpacing: -0.3 }));
  const gap = 22;
  const left = args.centred ? args.x - (tile + gap + nameW) / 2 : args.x;
  drawOrgTile(ctx, { img: args.logo, name: args.name, x: left, y: args.y, size: tile });
  // 24px is the gold floor: gold-ink on paper is 3.88:1, AA for LARGE text
  // only. This eyebrow keeps gold because it is the one word on the card that
  // names where the money goes, so it is set AT the floor rather than under it.
  drawLine(ctx, BENEFICIARY_EYEBROW, left + tile + gap, args.y + 26, {
    size: GOLD_TEXT_MIN_SIZE,
    weight: 700,
    color: p.goldInk,
    letterSpacing: 2.3,
  });
  drawFittedLine(ctx, args.name, left + tile + gap, args.y + 64, {
    size: nameSize,
    minSize: 19,
    weight: 600,
    color: p.ink,
    letterSpacing: -0.3,
    maxWidth: args.maxWidth,
  });
}

/** V17 — the pot, centred. The amount, the people, the beneficiary, the ask. */
export function drawPledgePot(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawArcField(ctx, { cx: W / 2, cy: -H * 0.22, color: p.theme === "dark" ? "rgba(227,189,106,0.13)" : "rgba(148,120,69,0.16)", from: 220, to: 900 });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const total = d.totalAmountCents;
  const backers = d.backerCount;
  if (total === null || backers === null) return;

  // FIVE STACKED ROWS ON ONE SPINE, on a stated rhythm (v5). The designer's note
  // was that the line spacing between the rows needed work, "especially the one
  // that contains the logo" — the beneficiary lockup had drifted up against the
  // line above it and down against the button below. The gaps are 10 / 30 / 15 /
  // 30 / 30 now, written as the steps rather than as five absolute baselines, so
  // tightening the rhythm is one number and not a re-measure of the card.
  const EYEBROW_SIZE = 29;
  const AMOUNT_SIZE = 220;
  const PAIR_SIZE = 36;
  const BACKERS_SIZE = 27;
  const eyebrowBaseline = baselineFromTop(60, EYEBROW_SIZE);
  drawLine(ctx, PLEDGE_EYEBROW, W / 2, eyebrowBaseline, {
    size: EYEBROW_SIZE,
    weight: 600,
    color: p.goldInk,
    align: "center",
    letterSpacing: 4.6,
  });
  const amountBaseline = numeralBaselineFromTop(lineBoxBottom(eyebrowBaseline, EYEBROW_SIZE) + 10, AMOUNT_SIZE);
  const amountSize = drawBigNumeral(ctx, {
    text: pledgeAmountLabel(total),
    x: W / 2,
    baseline: amountBaseline,
    size: AMOUNT_SIZE,
    color: p.goldInk,
    misColor: GOLD_FILL,
    align: "center",
    maxWidth: CONTENT_W,
  });
  const pairBaseline = baselineFromTop(numeralBoxBottom(amountBaseline, amountSize) + 30, PAIR_SIZE);
  const pair = drawRichText(ctx, p, pledgeForPair(d), {
    x: PAD_X,
    y: pairBaseline,
    maxWidth: CONTENT_W,
    maxLines: 2,
    maxSize: PAIR_SIZE,
    minSize: 23,
    weight: 500,
    lineHeight: 1.2,
    letterSpacing: -0.36,
    align: "center",
  });
  const backersBaseline = baselineFromTop(lineBoxBottom(pair.lastBaseline, pair.size) + 15, BACKERS_SIZE);
  drawLine(ctx, backerLine(backers, d.privateBackerCount), W / 2, backersBaseline, {
    size: BACKERS_SIZE,
    weight: 400,
    color: p.mutedText,
    align: "center",
  });

  if (d.beneficiary) {
    // Clear of FOOTER_TOP (518): the CTA is centred on this family and the
    // lockup sits directly above it.
    drawBeneficiary(ctx, p, {
      name: d.beneficiary.name,
      logo: img.thumb,
      x: W / 2,
      y: Math.round(lineBoxBottom(backersBaseline, BACKERS_SIZE) + 30),
      tile: 72,
      centred: true,
      maxWidth: 520,
    });
  }

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_PLEDGE, d.cta, "gold", "center");
}

/** V18 — the milestone. The gap to the app's own next money rung, with its rail. */
export function drawPledgeMilestone(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const total = d.totalAmountCents;
  const backers = d.backerCount;
  if (total === null || backers === null) return;

  const gapCents = pledgeMilestoneGapCents(total);
  const goalCents = pledgeMilestoneCents(total);

  const gapText = pledgeAmountLabel(gapCents);
  const size = drawBigNumeral(ctx, {
    text: gapText,
    x: PAD_X - 6,
    baseline: 302,
    size: 220,
    color: p.goldInk,
    misColor: GOLD_FILL,
    maxWidth: 640,
  });
  const gapW = measureOne(ctx, gapText, { size, weight: 700, letterSpacing: size * -0.045 });
  drawFittedLine(ctx, "to go.", PAD_X - 6 + gapW + 24, 302, {
    size: 64,
    minSize: 32,
    weight: 500,
    color: p.ink,
    letterSpacing: -1.3,
    maxWidth: 900 - gapW,
  });

  drawFittedLine(ctx, pledgeMilestoneLine(total), PAD_X, 365, {
    size: 40,
    minSize: 24,
    weight: 600,
    color: p.ink,
    letterSpacing: -0.6,
    maxWidth: 820,
  });
  drawRichText(ctx, p, pledgedBySentence(d, total, backers), {
    x: PAD_X + 2,
    y: 415,
    maxWidth: 840,
    maxLines: 2,
    maxSize: 27,
    minSize: 18,
    weight: 400,
    lineHeight: 1.28,
  });

  // The rail, as the live GoalRail draws it: the filled share in gold, quarter
  // marks along the way, the goal at the end. The fraction is real -- pledged
  // over the ladder's own rung, never a bar tuned to look nearly full.
  const railX = PAD_X;
  const railW = CONTENT_W;
  // 478, not 496: the goal label hangs 34px under the rail and the site line
  // sits at the footer's own baseline, so a lower rail stacks the two.
  const railY = 478;
  ctx.save();
  ctx.fillStyle = p.hairlineStrong;
  ctx.fillRect(railX, railY, railW, 4);
  const filled = Math.max(0, Math.min(1, total / goalCents)) * railW;
  const grad = ctx.createLinearGradient(railX, railY, railX + filled, railY);
  grad.addColorStop(0, GOLD_RING_STOPS[0]);
  grad.addColorStop(1, GOLD_FILL);
  ctx.fillStyle = grad;
  ctx.fillRect(railX, railY, filled, 4);
  ctx.restore();

  for (const q of [0.25, 0.5]) {
    const x = railX + railW * q;
    ctx.fillStyle = p.hairlineStrong;
    ctx.fillRect(x, railY - 6, 2, 16);
    drawLine(ctx, pledgeAmountLabel(Math.round(goalCents * q)), x, railY + 34, {
      size: 17,
      weight: 500,
      color: p.faint,
      align: "center",
    });
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(railX + filled, railY + 2, 12, 0, Math.PI * 2);
  ctx.fillStyle = GOLD_FILL;
  ctx.fill();
  ctx.strokeStyle = p.goldInk;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  // The rail's own two labels are INK at 19px, under the gold floor. The fill,
  // the dot and the quarter marks are gold, so the rail still reads as money;
  // the numbers read as numbers.
  drawLine(ctx, pledgeAmountLabel(total), railX + filled, railY - 22, { size: 19, weight: 600, color: p.ink, align: "center" });
  drawLine(ctx, pledgeAmountLabel(goalCents), railX + railW, railY + 34, { size: 19, weight: 700, color: p.ink, align: "right" });

  // ONE VERTICAL AXIS (v5): guest above, show below, the design system's arrow
  // turned to point DOWN between them. The two marks used to sit on a diagonal
  // with the plate tilted, which read as two loose objects rather than as a pair
  // and left the arrow with no line to travel along.
  const PAIR_OUTER = 104;
  const PAIR_CX = 1032;
  drawVerticalPair(ctx, p, {
    cx: PAIR_CX,
    guestCy: 136,
    showCy: 306,
    outer: PAIR_OUTER,
    arrow: 48,
    guest: { img: img.person, name: d.guest.name },
    show: { img: img.show, name: d.podcast.name },
  });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_PLEDGE, d.cta, "gold");
}

/** V19 — the backers. The people behind the money; a private backer is counted, never drawn. */
export function drawPledgeBackers(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawArcField(ctx, { cx: W * 0.88, cy: H * 0.3, color: p.theme === "dark" ? "rgba(227,189,106,0.12)" : "rgba(148,120,69,0.15)", from: 46, to: 620 });
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  const total = d.totalAmountCents;
  const backers = d.backerCount;
  if (total === null || backers === null) return;

  const countText = formatCount(backers);
  const size = drawBigNumeral(ctx, {
    text: countText,
    x: PAD_X - 6,
    baseline: 340,
    size: 280,
    color: p.ink,
    misColor: p.theme === "dark" ? p.accent : p.accentStrong,
    maxWidth: 420,
  });
  const numW = measureOne(ctx, countText, { size, weight: 700, letterSpacing: size * -0.045 });
  drawFittedLine(ctx, backersUnit(backers), PAD_X - 6 + numW + 26, 340, {
    size: 66,
    minSize: 32,
    weight: 500,
    color: p.ink,
    letterSpacing: -1.3,
    maxWidth: 700 - numW,
  });

  // STACKED off the sentence's own last baseline, not at a fixed y: the
  // sentence takes one line for a short pairing and two for a long one, and a
  // fixed follow-on lands on top of the second line (which it did).
  const said = drawRichText(ctx, p, backersPledgedSentence(d, total), {
    x: PAD_X,
    y: 406,
    // The hex cluster sits above y=350, so this line has the card's full width
    // and fits a real pairing on ONE line instead of wrapping under itself.
    maxWidth: 840,
    maxLines: 2,
    maxSize: 35,
    minSize: 22,
    weight: 500,
    lineHeight: 1.24,
    letterSpacing: -0.35,
  });
  const split = backerSplitLine(backers, d.privateBackerCount);
  if (split) drawLine(ctx, split, PAD_X + 2, said.lastBaseline + 42, { size: 27, weight: 400, color: p.mutedText });

  const named = d.backers.slice(0, 5);
  const hexes: Array<{ cx: number; cy: number; w: number }> = [
    { cx: 871, cy: 175, w: 118 },
    { cx: 960, cy: 236, w: 108 },
    { cx: 1047, cy: 170, w: 98 },
    { cx: 1121, cy: 243, w: 90 },
    { cx: 1028, cy: 292, w: 84 },
  ];
  named.forEach((backer, i) => {
    const h = hexes[i];
    if (!h) return;
    // TEAL, like every other hex in the set (ruling of 2026-08-26, reversing
    // v4's gold). The card-level colour split between a pledge and a vote is
    // given up knowingly: a backer and a voter are both FANS, the hexagon is
    // what says "a person who is not the guest or the host", and shape carries
    // that on its own. Gold stays where money is stated in TYPE.
    drawFanHex(ctx, p, img.fans?.[i] ?? null, backer.name, h.cx, h.cy, h.w);
  });

  const rest = backers - named.length;
  if (rest > 0) drawGoldChip(ctx, p, { label: `+ ${plural(rest, "more backer")}`, x: 930, y: 334 });

  drawGrain(ctx, p);
  drawFooter(ctx, p, CTA_PLEDGE, d.cta, "gold");
}

/**
 * V20 — one backer's own card.
 *
 * DELEGATED, NOT REDRAWN. `drawBackerCard` is already shipped, already carries
 * the reviewed palette and verb, and its missing charge qualifier is pinned by
 * a test. A second implementation of a legally reviewed money card is exactly
 * the kind of drift the register exists to prevent, so this family exists only
 * to make that card reachable from the gallery under the nomination it belongs
 * to.
 */
export function drawPledgeBacker(
  ctx: CanvasRenderingContext2D,
  _p: CandidatePalette,
  d: NominationPledgeBackerData,
  img: CandidateImages,
): void {
  drawBackerCard(
    ctx,
    {
      kind: "pledge",
      guestName: d.guest.name,
      podcastName: d.podcast.name,
      amountLabel: d.amountLabel,
      backerName: d.backerName,
    },
    { guest: img.person ?? null, podcast: img.show ?? null, logo: img.wordmark ?? null },
    // The v5 arrangement: the pair on one vertical axis with the chevron turned
    // down. A LAYOUT option on the shipped card rather than a second draw
    // function, so the reviewed copy and the absent charge qualifier stay in one
    // place; the rally deck's own card keeps the horizontal default untouched.
    { pairAxis: "vertical" },
  );
}

/** V21: the founding ask. Drawn to the 2026-10 design in draw-pledge-founding.ts; the other money cards stay here. */
export function drawPledgeFounding(
  ctx: CanvasRenderingContext2D,
  p: CandidatePalette,
  d: NominationPledgeFoundingData,
  img: CandidateImages,
): void {
  drawPledgeFoundingCard(ctx, p, d, img);
}
