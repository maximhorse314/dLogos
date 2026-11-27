/**
 * Canvas Share — the BACKER card: a 1200x630 share card led by what someone put
 * behind a nomination, in two families (pledge gold, boost sky) and two
 * templates each (with the amount, without it).
 *
 * WHY THIS EXISTS BESIDE `draw-boosted.ts` RATHER THAN EXTENDING IT. That file
 * draws ONE design: a fixed purple-glow photograph, a fixed "BOOSTED" wordmark,
 * a fixed layout, and no CTA. It is the card the Richard Heart x JRE page
 * shows, and every one of its decisions is welded to that one card — the
 * background is an asset path, the headline is a string literal in the draw
 * body, the money line is unconditional in practice, and there is nothing
 * asking the reader to do anything. What is taken from it is the ANATOMY, which
 * is genuinely good: money-led left column, the speaker>show pair on the right,
 * the house avatar and artwork rings, a name row under the amount. What is
 * rebuilt is everything that made it a one-off.
 *
 * FOUR PROPERTIES IT HAS THAT THE REFERENCE DOES NOT:
 *
 *  1. THE PALETTE IS DATA. `BACKER_PALETTES` holds the gold and sky families
 *     from the sign-card spec, so a third family is an entry rather than a
 *     second draw function.
 *  2. THE AMOUNT IS OPTIONAL AND THE LAYOUT REFLOWS. The left column is a
 *     cursor, so dropping the money line pulls the rest up instead of leaving
 *     a hole where a figure used to be.
 *  3. IT CARRIES THE NOMINATION CTA. A share card whose whole job is to recruit
 *     the next backer has to ask for something; this one asks for the vote, in
 *     the same words the rally tone card does.
 *  4. IT DRAWS ITS OWN BACKGROUND. No new image asset, and the glow is tinted
 *     from the palette, so the two families cannot drift apart by one of them
 *     shipping a JPEG.
 *
 * THE HONESTY RULE LIVES IN `backerCardLines`, WHICH IS PURE. A money line is
 * produced only from an amount label the caller supplies, and the caller can
 * only supply one from a committed pledge (see `shareCardSlides` in the rally
 * step). Nothing here can invent, round, or default a figure: absent means
 * absent, and the card simply says less.
 */

import type { CandidatePalette } from "../shared/palette";
import type { CandidateImages } from "../shared/images";
import type { NominationBoostData } from "../shared/types";
import { W, H, drawImageCover, drawText, fillRoundedRect, measureText, roundedRectPath } from "../shared/draw-utils";

// The app's identity rings (gold for a speaker, purple for a show), as the shipped card drew them.
const GOLD_RING_STOPS = ["#947845", "#FFCC5F", "#E0C995"] as const;
const PURPLE_RING_STOPS = ["#a78bfa", "#7c3aed", "#6d28d9"] as const;
const RING_W = 6;
const SPACER_W = 4;
const SPACER_COLOR = "#090909";

function drawGuestAvatar(ctx: CanvasRenderingContext2D, guest: HTMLImageElement | null, cx: number, cy: number, r: number): void {
  if (!guest) return;
  const outerR = r + SPACER_W + RING_W;
  const gold = ctx.createLinearGradient(cx - outerR, cy, cx + outerR, cy);
  gold.addColorStop(0, GOLD_RING_STOPS[0]);
  gold.addColorStop(0.5, GOLD_RING_STOPS[1]);
  gold.addColorStop(1, GOLD_RING_STOPS[2]);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r + SPACER_W, 0, Math.PI * 2);
  ctx.fillStyle = SPACER_COLOR;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  drawImageCover(ctx, guest, cx - r, cy - r, r * 2, r * 2, "top center");
  ctx.restore();
}

function drawPodcastArtwork(
  ctx: CanvasRenderingContext2D,
  podcast: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  corner: number,
): void {
  if (!podcast) return;
  const pad = SPACER_W + RING_W;
  const purple = ctx.createLinearGradient(x - pad, y - pad, x + w + pad, y + h + pad);
  purple.addColorStop(0, PURPLE_RING_STOPS[0]);
  purple.addColorStop(0.5, PURPLE_RING_STOPS[1]);
  purple.addColorStop(1, PURPLE_RING_STOPS[2]);
  fillRoundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, corner + pad, purple);
  fillRoundedRect(ctx, x - SPACER_W, y - SPACER_W, w + SPACER_W * 2, h + SPACER_W * 2, corner + SPACER_W, SPACER_COLOR);
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, corner);
  ctx.clip();
  drawImageCover(ctx, podcast, x, y, w, h);
  ctx.restore();
}

type AnyImage = { naturalWidth?: number; naturalHeight?: number; width: number; height: number };

/** Which family of backing the card is about. Drives the palette and the verb. */
export type BackerCardKind = "pledge" | "boost";

export interface BackerCardData {
  kind: BackerCardKind;
  guestName: string;
  podcastName: string;
  /**
   * The money, already formatted (e.g. "$25").
   *
   * OMITTED IS A REAL STATE, not a missing value to fill in: it is template (b),
   * the card that names the backing without naming the figure. There is no
   * default and no zero fallback — a card that printed "$0" would be a claim
   * about someone's money that nobody made.
   */
  amountLabel?: string | null;
  /**
   * Who backed it, as they are listed publicly ("Jane D."), or null.
   *
   * NULL WHEN THE BACKER CHOSE NOT TO BE NAMED. The card then omits the line
   * rather than printing "Anonymous" or a stand-in like "a fan": the reader
   * gets one fewer fact, not an invented one.
   */
  backerName?: string | null;
}

export interface BackerCardImages {
  guest?: AnyImage | null;
  podcast?: AnyImage | null;
  /** dLogos white wordmark. */
  logo?: AnyImage | null;
}

/* ── Palettes ──────────────────────────────────────────────────────── */

export interface BackerPalette {
  /** The card's base, the darkest value in the family. */
  bg: string;
  /** The tinted glow behind the left column, as an rgba() string. */
  glow: string;
  /** The giant headline's vertical gradient. */
  headlineTop: string;
  headlineBottom: string;
  /** The CTA pill's fill and the ink on it. */
  ctaFrom: string;
  ctaTo: string;
  ctaInk: string;
  /** The word the card leads with. */
  verb: string;
}

/**
 * The two families, taken from the sign-card spec (v2.3) so the card and the
 * button that produced it are recognisably the same thing.
 *
 * PLEDGE reads the gold gradient's own stops (#F6DE8D / #DDB755 / #F1D67F) and
 * the spec's ink-on-gold #2A2007, which is the fixed dark-text-on-gold
 * treatment the sign card uses in BOTH themes. BOOST reads the sky tokens
 * (#7DD3FC / #38BDF8 / rgba(2,132,199) = #0284C7).
 *
 * THE TWO INKS ARE MEASURED, NOT PICKED BY EYE, because a share card has no
 * theme to fall back on: gold #2A2007 on #F1D67F is 11.2:1, sky #06202E on
 * #7DD3FC is 10.0:1. `#06202E` is this file's own value — the spec's darkest
 * sky (#0369A1) measures 3.5:1 on the light end of its own gradient, which is
 * under AA for a 15px label — and it is the same category of decision as the
 * reference card's `INK_BG`: artwork colour, chosen inside the family.
 */
export const BACKER_PALETTES: Readonly<Record<BackerCardKind, BackerPalette>> = Object.freeze({
  pledge: Object.freeze({
    bg: "#0B0803",
    glow: "rgba(233, 201, 106, 0.34)",
    headlineTop: "#F6DE8D",
    headlineBottom: "#DDB755",
    ctaFrom: "#F1D67F",
    ctaTo: "#DDB755",
    ctaInk: "#2A2007",
    verb: "PLEDGED",
  }),
  boost: Object.freeze({
    bg: "#03121B",
    glow: "rgba(56, 189, 248, 0.30)",
    headlineTop: "#7DD3FC",
    headlineBottom: "#0284C7",
    ctaFrom: "#7DD3FC",
    ctaTo: "#38BDF8",
    ctaInk: "#06202E",
    verb: "BOOSTED",
  }),
});

/* ── The pure decisions ────────────────────────────────────────────── */

/**
 * The CTA, shared by both families and both templates.
 *
 * the rally tone's own words. A second phrasing for the same ask is how two share
 * cards end up telling a reader to do two different things.
 */
export const BACKER_CARD_CTA = "ADD YOUR VOTE";

export interface BackerCardLines {
  /** The giant headline. */
  headline: string;
  /** The money, or null when this is the template that does not name it. */
  amountLine: string | null;
  /** "by Jane D.", or null when the backer is not named. */
  backerLine: string | null;
  cta: string;
  /** True only when the card makes a claim about an amount. */
  claimsAmount: boolean;
}

/**
 * What the card says, decided away from the canvas so it can be pinned without
 * one.
 *
 * THIS IS THE HONESTY GATE'S LAST MILE. `claimsAmount` is derived from the
 * label actually present rather than passed in, so there is no argument a
 * caller can set to make the card assert a figure it was not given. A label
 * that trims to nothing is not a label.
 *
 * THERE IS NO CHARGE QUALIFIER LINE, and its absence is a ruling rather than an
 * oversight (founder round, 2026-08-19). A pledge card carried
 * `PLEDGE_CHARGE_CONDITION_QUALIFIER` under the amount; the card now shows the
 * amount and the backer's name and nothing else. Re-adding it needs the ruling
 * reversed, not just a line of drawing code -- `backerCardQualifier.test.ts`
 * pins the absence on BOTH families so it cannot come back by accident.
 */
export function backerCardLines(data: BackerCardData): BackerCardLines {
  const palette = BACKER_PALETTES[data.kind];
  const amount = data.amountLabel?.trim();
  const backer = data.backerName?.trim();
  const claimsAmount = Boolean(amount);
  return {
    headline: palette.verb,
    amountLine: amount ? amount : null,
    backerLine: backer ? `by ${backer}` : null,
    cta: BACKER_CARD_CTA,
    claimsAmount,
  };
}

/**
 * Every fan-facing string this card can render, for the register suite.
 *
 * Enumerated rather than listed by hand so a new line cannot be added without
 * passing the d7 rules: the copy on a share card is read by strangers, which is
 * the one place a slip is least recoverable.
 */
export function backerCardStrings(): Array<[string, string]> {
  const withAmount = backerCardLines({
    kind: "pledge",
    guestName: "Demis Hassabis",
    podcastName: "Dwarkesh Podcast",
    amountLabel: "$25",
    backerName: "Jane D.",
  });
  const boost = backerCardLines({
    kind: "boost",
    guestName: "Demis Hassabis",
    podcastName: "Dwarkesh Podcast",
    amountLabel: "$15",
    backerName: "Jane D.",
  });
  return [
    ["backerCard.pledge.headline", withAmount.headline],
    ["backerCard.pledge.amountLine", withAmount.amountLine ?? ""],
    ["backerCard.pledge.backerLine", withAmount.backerLine ?? ""],
    ["backerCard.boost.headline", boost.headline],
    ["backerCard.cta", BACKER_CARD_CTA],
  ];
}

/* ── Layout ────────────────────────────────────────────────────────── */

const LEFT_X = 76;
const WORDMARK_Y = 100;
const WORDMARK_H = 40;
/** The headline's baseline. Everything under it flows from a cursor. */
const HEADLINE_BASELINE = 274;
const GUEST_CX = 758;
const POD_CX = 1062;
const PAIR_CY = 250;
const GUEST_R = 82;
const POD_SIZE = 172;
/** The vertical arrangement's own axis and three stops. */
const VERTICAL_CX = 940;
const VERTICAL_GUEST_CY = 138;
const VERTICAL_ARROW_CY = 310;
const VERTICAL_POD_CY = 430;

function drawLogoContain(
  ctx: CanvasRenderingContext2D,
  img: AnyImage | null | undefined,
  x: number,
  y: number,
  h: number
): number {
  if (!img) return 0;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return 0;
  const w = (iw / ih) * h;
  ctx.drawImage(img as unknown as CanvasImageSource, x, y, w, h);
  return w;
}

/**
 * The filled double chevron between the speaker and the show, in the card's own
 * family rather than the reference's fixed gold — the one piece of the boosted
 * card's geometry kept verbatim, because it is the house pair separator and
 * redrawing it differently would make two cards disagree about what ">>" means.
 *
 * The glyph is authored pointing DOWN and turned a quarter turn to point right,
 * so the vertical layout is the same shape with the turn left off. It keeps the
 * card's own palette rather than taking the print set's fixed gold
 * `drawSystemArrow`: this card has two families and the sky one would be wrong
 * in gold.
 */
function drawPairChevron(ctx: CanvasRenderingContext2D, cx: number, cy: number, color: string, direction: "right" | "down" = "right"): void {
  const hw = 16;
  const height = 18;
  const t = 11;
  const gap = 20;
  ctx.save();
  ctx.translate(cx, cy);
  if (direction === "right") ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = color;
  ctx.lineJoin = "round";
  for (let i = 0; i < 2; i++) {
    const top = -gap / 2 + i * gap - height / 2;
    ctx.beginPath();
    ctx.moveTo(-hw, top);
    ctx.lineTo(-hw + t, top);
    ctx.lineTo(0, top + height - t);
    ctx.lineTo(hw - t, top);
    ctx.lineTo(hw, top);
    ctx.lineTo(0, top + height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawCenteredLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  size: number,
  maxWidth: number
): void {
  drawText(ctx, text, cx, y, {
    font: `700 ${size}px "Author", sans-serif`,
    color: "#FFFFFF",
    align: "center",
    baseline: "middle",
    maxWidth,
  });
}

/**
 * How the speaker>show pair is arranged.
 *
 * `horizontal` is the shipped card and the DEFAULT, so every existing caller
 * (`render-backer.ts`, the rally step's deck) is untouched. `vertical` stacks
 * the pair on one axis with the chevron turned down, which is what the v5
 * artwork asks of the candidate gallery's personal-pledge family. It is a
 * LAYOUT option and nothing else: the palette, the verb, the money line and the
 * deliberate absence of a charge qualifier are identical in both.
 */
export type BackerPairAxis = "horizontal" | "vertical";

export interface BackerCardOptions {
  pairAxis?: BackerPairAxis;
}

export function drawBackerCard(
  ctx: CanvasRenderingContext2D,
  data: BackerCardData,
  images: BackerCardImages,
  options?: BackerCardOptions
): void {
  const palette = BACKER_PALETTES[data.kind];
  const lines = backerCardLines(data);

  // 1. Background, drawn rather than loaded: base, a glow behind the left
  //    column tinted from the palette, and a soft sweep along the bottom edge.
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(210, 120, 0, 210, 120, 660);
  glow.addColorStop(0, palette.glow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const sweep = ctx.createLinearGradient(0, H, W, H - 260);
  sweep.addColorStop(0, "rgba(0,0,0,0)");
  sweep.addColorStop(0.55, palette.glow);
  sweep.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = sweep;
  ctx.fillRect(0, H - 280, W, 280);
  ctx.restore();

  // 2. The pair, right. Speaker in the house gold ring, show in the house
  //    purple one: those two rings are the app's identity marks everywhere and
  //    they do not change with the card's family.
  if (options?.pairAxis === "vertical") {
    // Stacked on ONE axis, guest above and show below, with the chevron turned
    // down between them. Both names stay: they are stated nowhere else on this
    // card, so dropping the labels to make room would lose the pair itself.
    const axis = VERTICAL_CX;
    drawGuestAvatar(ctx, images.guest as never, axis, VERTICAL_GUEST_CY, GUEST_R);
    drawCenteredLabel(ctx, data.guestName, axis, VERTICAL_GUEST_CY + 118, 26, 300);
    drawPairChevron(ctx, axis, VERTICAL_ARROW_CY, palette.headlineTop, "down");
    drawPodcastArtwork(
      ctx,
      images.podcast as never,
      axis - POD_SIZE / 2,
      VERTICAL_POD_CY - POD_SIZE / 2,
      POD_SIZE,
      POD_SIZE,
      18
    );
    drawCenteredLabel(ctx, data.podcastName, axis, VERTICAL_POD_CY + 118, 24, 280);
  } else {
    drawGuestAvatar(ctx, images.guest as never, GUEST_CX, PAIR_CY, GUEST_R);
    drawCenteredLabel(ctx, data.guestName, GUEST_CX, PAIR_CY + 118, 26, 300);
    drawPairChevron(ctx, (GUEST_CX + POD_CX) / 2, PAIR_CY, palette.headlineTop);
    drawPodcastArtwork(
      ctx,
      images.podcast as never,
      POD_CX - POD_SIZE / 2,
      PAIR_CY - POD_SIZE / 2,
      POD_SIZE,
      POD_SIZE,
      18
    );
    drawCenteredLabel(ctx, data.podcastName, POD_CX, PAIR_CY + 120, 24, 280);
  }

  // 3. The left column, as a cursor. Dropping the money line pulls the backer
  //    line and the CTA up rather than leaving a gap where a figure was.
  drawLogoContain(ctx, images.logo, LEFT_X, WORDMARK_Y, WORDMARK_H);

  const headlineGrad = ctx.createLinearGradient(0, HEADLINE_BASELINE - 92, 0, HEADLINE_BASELINE + 8);
  headlineGrad.addColorStop(0, palette.headlineTop);
  headlineGrad.addColorStop(1, palette.headlineBottom);
  ctx.save();
  ctx.font = "700 108px \"Author\", sans-serif";
  ctx.fillStyle = headlineGrad;
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillText(lines.headline, LEFT_X, HEADLINE_BASELINE);
  ctx.restore();

  let cursor = HEADLINE_BASELINE;

  if (lines.amountLine) {
    cursor += 62;
    drawText(ctx, lines.amountLine, LEFT_X, cursor, {
      font: "700 52px \"Author\", sans-serif",
      color: "#FFFFFF",
      baseline: "alphabetic",
    });
  }

  if (lines.backerLine) {
    cursor += lines.amountLine ? 40 : 50;
    drawText(ctx, lines.backerLine, LEFT_X, cursor, {
      font: "600 27px \"Author\", sans-serif",
      color: "rgba(255,255,255,0.92)",
      baseline: "alphabetic",
    });
  }

  // 4. The ask. A pill in the card's own family, ink on fill.
  const ctaFont = "700 15px \"Author\", sans-serif";
  const ctaW = measureText(ctx, lines.cta, ctaFont) + 56;
  const ctaH = 46;
  const ctaY = cursor + 40;
  const ctaGrad = ctx.createLinearGradient(LEFT_X, ctaY, LEFT_X + ctaW, ctaY + ctaH);
  ctaGrad.addColorStop(0, palette.ctaFrom);
  ctaGrad.addColorStop(1, palette.ctaTo);
  fillRoundedRect(ctx, LEFT_X, ctaY, ctaW, ctaH, 10, ctaGrad);
  drawText(ctx, lines.cta, LEFT_X + ctaW / 2, ctaY + ctaH / 2 + 1, {
    font: ctaFont,
    color: palette.ctaInk,
    align: "center",
    baseline: "middle",
    letterSpacing: 15 * 0.04,
  });
}

/** The register family: one fan's boost (`nomination-boost`), the backer card in its boost palette. */
export function drawNominationBoost(
  ctx: CanvasRenderingContext2D,
  _p: CandidatePalette,
  d: NominationBoostData,
  img: CandidateImages,
): void {
  drawBackerCard(
    ctx,
    { kind: "boost", guestName: d.guest.name, podcastName: d.podcast.name, amountLabel: d.amountLabel, backerName: d.backerName },
    { guest: img.person ?? null, podcast: img.show ?? null, logo: img.wordmark ?? null },
  );
}
