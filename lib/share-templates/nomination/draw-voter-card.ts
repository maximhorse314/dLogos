/**
 * Canvas Share — the "VOTER #N" card.
 *
 * A port of the authored HTML template (design/share/dlogos-voter-share-card),
 * which is a 1200x675 artboard: dark purple ballot-box artwork, a poster-weight
 * "VOTER #N" headline with the ordinal in gold, the speaker in a gold circle
 * and the show in a purple plate with a gold chevron between them, and a
 * gold / white / purple name line under the pair.
 *
 * WHY IT IS ITS OWN TEMPLATE RATHER THAN A BADGE. The voter card used to be the
 * `rally` tone plus a "Voter #N" pill drawn over it, because a sixth template
 * would have meant forking one of production's five and letting it drift from
 * the SEO image every crawler sees. That reasoning does not apply here: this card
 * shares no artwork with the tone templates at all, so it is a self-contained
 * draw in the same shape as `draw-boosted` — its own background, its own type,
 * nothing borrowed that could drift.
 *
 * THE ONE FACT IT ASSERTS IS THE ORDINAL, and the ordinal only. There is no vote
 * count on this card by design: the fan's position is a fact about them that a
 * stranger cannot check and does not need context for, whereas a total printed
 * beside it ages the moment anybody else votes. Callers hand a number that
 * `voterCardNumber` has already accepted, so nothing here decides whether a
 * position is real.
 */

import type { CandidatePalette } from "../shared/palette";
import type { CandidateImages } from "../shared/images";
import type { NominationVoterData } from "../shared/types";
import { W, H, drawImageCover, roundedRectPath } from "../shared/draw-utils";

type AnyImage = { naturalWidth?: number; naturalHeight?: number; width: number; height: number };

export interface VoterCardData {
  /** The fan's position on the board. Validated by the caller; drawn verbatim. */
  voterNumber: number;
  speakerName: string;
  podcastName: string;
}

export interface VoterCardImages {
  background?: AnyImage | null;
  speaker?: AnyImage | null;
  podcast?: AnyImage | null;
}

/* ── The artboard ──────────────────────────────────────────────────────────
 *
 * The template is 1200x675 (16:9) and every share card in this directory is
 * 1200x630, so the artwork is drawn `center / cover` exactly as the template's
 * own CSS asks — which crops 22.5px off the top and the bottom. Positions below
 * are quoted in the TEMPLATE'S OWN COORDINATES so they can be checked against it
 * line by line, and `y()` applies that crop once. Nothing clips: the drawn band
 * runs from y=203 to y=612 in template space, comfortably inside the window.
 */
const DESIGN_H = 675;
const CROP_Y = (DESIGN_H - H) / 2; // 22.5

/** A template-space Y in canvas coordinates. */
function y(designY: number): number {
  return designY - CROP_Y;
}

/** The template tracks both text runs at -0.005em. */
const NAME_TRACKING_EM = -0.005;

// ─── Palette (verbatim from the template's CSS) ────────────────────────────
const CANVAS_INK = "#0b061d";
/** The clip's own backing, seen only where a photo is missing. */
const MARK_WELL = "#171034";
const GOLD_NUM_STOPS: [number, string][] = [
  [0, "#F6DDA0"],
  [0.38, "#EFC87D"],
  [1, "#DEA22E"],
];
const GOLD_NAME_STOPS: [number, string][] = [
  [0, "#F4D793"],
  [0.55, "#E6B559"],
  [1, "#D99B27"],
];
const GOLD_RING_STOPS = ["#F6DDA0", "#D9962A", "#8A5F16"] as const;
const PURPLE_RING_STOPS = ["#A78BFA", "#7C5CE0", "#4A2FA0"] as const;
const CHEVRON_GOLD = "#E8B65A";
const NAME_WHITE = "#ffffff";
const NAME_PURPLE = "#9988F4";

// ─── Headline ──────────────────────────────────────────────────────────────
const HEAD_X = 60;
const HEAD_TOP = 203;
const HEAD_SIZE = 79;
/** The template compresses the headline horizontally; transform-origin is left top. */
const HEAD_SCALE_X = 0.893;
const HEAD_TRACKING = NAME_TRACKING_EM * HEAD_SIZE;
const HEAD_FONT = `400 ${HEAD_SIZE}px "Archivo Black", "Author", sans-serif`;
/**
 * The template reads "VOTER #N"; the first-person opener is dropped per
 * Ankit, so the headline is the label and the number and nothing else.
 */
const HEAD_LEAD = "VOTER ";

// ─── The pair ──────────────────────────────────────────────────────────────
/*
 * TWO CORRECTIONS TO THE TEMPLATE, both deliberate and both about the same
 * cluster. The template places the speaker circle at top 409 (centre y 471) and
 * the show plate at top 411 (centre y 477.5), so the two marks sit on axes 6.5px
 * apart; and it places the chevron box centred on x 206 while the true gap
 * between the marks (181 -> 251) is centred on x 216, which reads as the arrow
 * hugging the speaker. Nothing can look centred between two marks that are not
 * themselves aligned, so both are put on ONE axis and the chevron is centred in
 * the real gap. The marks move by 3px and 3.5px respectively; their sizes, their
 * x positions and every colour are the template's own.
 */
const SPEAKER_X = 57;
const SPEAKER_SIZE = 124;
const SPEAKER_RING = 2;
const PODCAST_X = 251;
const PODCAST_SIZE = 133;
const PODCAST_RING = 3;
const PODCAST_RADIUS = 16;

/** The shared centre line for the whole cluster (the midpoint of the two originals). */
const PAIR_CY = 474;
const SPEAKER_CX = SPEAKER_X + SPEAKER_SIZE / 2;
/** Centred in the actual gap between the marks, not in the template's own box. */
const CHEVRON_CX = (SPEAKER_X + SPEAKER_SIZE + PODCAST_X) / 2;

/**
 * The pair's geometry, exported so the corrections above are pinned by a test
 * rather than by a comment.
 *
 * WHY BOUNDS MATH AND NOT A SCREENSHOT, the same reason `defaultCardLayout`
 * gives: a canvas in jsdom measures nothing, so the alignment that a reviewer
 * would check by eye is asserted here as arithmetic on the constants the draw
 * actually uses.
 */
export const VOTER_PAIR_LAYOUT = {
  speaker: { left: SPEAKER_X, right: SPEAKER_X + SPEAKER_SIZE, centreY: PAIR_CY, size: SPEAKER_SIZE },
  podcast: { left: PODCAST_X, right: PODCAST_X + PODCAST_SIZE, centreY: PAIR_CY, size: PODCAST_SIZE },
  chevronCentreX: CHEVRON_CX,
  /** Where the drawn band sits once the artboard crop is applied. */
  canvas: {
    headlineTop: () => y(HEAD_TOP),
    pairTop: () => y(PAIR_CY) - PODCAST_SIZE / 2,
    pairBottom: () => y(PAIR_CY) + PODCAST_SIZE / 2,
    height: H,
  },
} as const;

// ─── Name line ─────────────────────────────────────────────────────────────
const NAME_X = 58;
const NAME_TOP = 572;
const NAME_SIZE = 36;
const NAME_LINE_HEIGHT = 1.1;
const NAME_SEPARATOR = " x ";
/** The right edge the name line must not cross; mirrors the headline's left margin. */
const NAME_MAX_RIGHT = W - 58;
/** Shrink this far before ellipsizing, so a long pairing stays one legible line. */
const NAME_MIN_SIZE = 25;


function nameFont(size: number): string {
  return `500 ${size}px "Author", "DM Sans", sans-serif`;
}

/**
 * Set the font and its tracking together.
 *
 * ORDER MATTERS: assigning `font` resets `letterSpacing` in Chromium, so a
 * tracking set beforehand is silently dropped — and a dropped tracking is
 * invisible until you measure, because the text still renders, just wider. Both
 * templates here are tracked, and the name line's fit-to-width measures with
 * these same settings, so getting this wrong would mis-size the line as well as
 * mis-set it.
 */
function setTrackedFont(ctx: CanvasRenderingContext2D, font: string, trackingPx: number): void {
  ctx.font = font;
  if ("letterSpacing" in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${trackingPx}px`;
  }
}

/**
 * Where CSS would put the baseline inside a line box, derived rather than guessed.
 *
 * An inline box puts its baseline at `half-leading + ascent` from the box top,
 * where the half-leading is whatever the line-height leaves over after the font's
 * own ascent and descent — negative when line-height is tighter than the face, as
 * the headline's `line-height: 1` is. Reading the metrics off the font at draw
 * time is what makes the port land on the template's own baseline for both faces
 * instead of a hand-tuned fraction that happens to suit one of them (an earlier
 * cut used a flat 0.78 and sat the headline 4px high).
 */
function cssBaseline(ctx: CanvasRenderingContext2D, boxTop: number, lineHeight: number): number {
  const m = ctx.measureText("H");
  const halfLeading = (lineHeight - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2;
  return boxTop + halfLeading + m.fontBoundingBoxAscent;
}

/**
 * A vertical gradient across a band, in canvas coordinates.
 *
 * The template clips each gradient to the text with `background-clip: text`, so
 * the ramp spans the SPAN'S OWN BOX rather than the glyphs — which is why the
 * band passed here is the line box, not the measured cap height. Reproducing
 * that keeps the gold reading identically at any string length.
 */
function verticalGradient(
  ctx: CanvasRenderingContext2D,
  topY: number,
  bottomY: number,
  stops: [number, string][]
): CanvasGradient {
  const grad = ctx.createLinearGradient(0, topY, 0, bottomY);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  return grad;
}

/**
 * The distance the glow's caster is parked outside the canvas.
 *
 * `shadowOffsetX` is specified in canvas space and is NOT touched by the
 * transformation matrix, which is what makes the trick below exact rather than
 * approximate.
 */
const GLOW_CASTER_OFFSET = 4000;

/**
 * The template's two-layer glow.
 *
 * CSS spreads a box-shadow outward from the border box (`0 0 34px 6px`); canvas
 * has blur but no spread, so the spread is folded into the size of the shape
 * that casts the shadow.
 *
 * THE CASTER IS DRAWN OFF-CANVAS AND ONLY ITS SHADOW LANDS. Filling the caster
 * in place and painting the ring over it does NOT work: the caster is larger
 * than the ring by exactly the spread, so its outer band survives as a hard
 * black halo ringing both marks — which is what the first cut of this file did.
 * Translating the path out of view and pushing the shadow back by the same
 * amount leaves the glow and nothing else.
 */
function castGlow(
  ctx: CanvasRenderingContext2D,
  trace: (spread: number) => void,
  layers: { blur: number; spread: number; color: string }[]
): void {
  for (const layer of layers) {
    ctx.save();
    ctx.translate(-GLOW_CASTER_OFFSET, 0);
    ctx.shadowOffsetX = GLOW_CASTER_OFFSET;
    ctx.shadowColor = layer.color;
    ctx.shadowBlur = layer.blur;
    ctx.fillStyle = "#000";
    trace(layer.spread);
    ctx.fill();
    ctx.restore();
  }
}

/** Initials for a mark with no photograph, so the ring is never an empty hole. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function drawSpeakerMark(
  ctx: CanvasRenderingContext2D,
  image: AnyImage | null | undefined,
  name: string
): void {
  const cx = SPEAKER_CX;
  const cy = y(PAIR_CY);
  const outerR = SPEAKER_SIZE / 2;
  const innerR = outerR - SPEAKER_RING;

  castGlow(
    ctx,
    (spread) => {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + spread, 0, Math.PI * 2);
    },
    [
      { blur: 34, spread: 6, color: "rgba(232,178,90,0.30)" },
      { blur: 90, spread: 24, color: "rgba(232,178,90,0.12)" },
    ]
  );

  // The gold stroke, as a filled disc the clip is punched out of (the template
  // draws it as 2px of gradient padding, which is the same thing).
  const ringGrad = ctx.createLinearGradient(
    cx - outerR * 0.94,
    cy - outerR * 0.34,
    cx + outerR * 0.94,
    cy + outerR * 0.34
  );
  ringGrad.addColorStop(0, GOLD_RING_STOPS[0]);
  ringGrad.addColorStop(0.55, GOLD_RING_STOPS[1]);
  ringGrad.addColorStop(1, GOLD_RING_STOPS[2]);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = MARK_WELL;
  ctx.fill();
  if (image) {
    ctx.clip();
    drawImageCover(ctx, image as never, cx - innerR, cy - innerR, innerR * 2, innerR * 2, "top center");
  }
  ctx.restore();

  if (!image) {
    const initials = initialsOf(name);
    if (initials) {
      ctx.save();
      ctx.font = `600 ${Math.round(innerR * 0.72)}px "Author", sans-serif`;
      ctx.fillStyle = "rgba(246,221,160,0.55)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials, cx, cy + 1);
      ctx.restore();
    }
  }
}

function drawPodcastMark(
  ctx: CanvasRenderingContext2D,
  image: AnyImage | null | undefined,
  name: string
): void {
  const size = PODCAST_SIZE;
  const x = PODCAST_X;
  const top = y(PAIR_CY) - size / 2;
  const inset = PODCAST_RING;
  const innerRadius = PODCAST_RADIUS - 3;

  castGlow(
    ctx,
    (spread) => {
      roundedRectPath(
        ctx,
        x - spread,
        top - spread,
        size + spread * 2,
        size + spread * 2,
        PODCAST_RADIUS + spread
      );
    },
    [
      { blur: 34, spread: 6, color: "rgba(140,110,250,0.34)" },
      { blur: 96, spread: 26, color: "rgba(110,80,230,0.16)" },
    ]
  );

  const ringGrad = ctx.createLinearGradient(x, top, x + size, top + size);
  ringGrad.addColorStop(0, PURPLE_RING_STOPS[0]);
  ringGrad.addColorStop(0.5, PURPLE_RING_STOPS[1]);
  ringGrad.addColorStop(1, PURPLE_RING_STOPS[2]);
  ctx.save();
  roundedRectPath(ctx, x, top, size, size, PODCAST_RADIUS);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.restore();

  const innerX = x + inset;
  const innerY = top + inset;
  const innerSize = size - inset * 2;
  ctx.save();
  roundedRectPath(ctx, innerX, innerY, innerSize, innerSize, innerRadius);
  ctx.fillStyle = MARK_WELL;
  ctx.fill();
  if (image) {
    ctx.clip();
    drawImageCover(ctx, image as never, innerX, innerY, innerSize, innerSize);
  }
  ctx.restore();

  if (!image) {
    const initials = initialsOf(name);
    if (initials) {
      ctx.save();
      ctx.font = `600 ${Math.round(innerSize * 0.34)}px "Author", sans-serif`;
      ctx.fillStyle = "rgba(167,139,250,0.60)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials, innerX + innerSize / 2, innerY + innerSize / 2 + 1);
      ctx.restore();
    }
  }
}

/**
 * The gold double chevron.
 *
 * The template builds each arm from an 8x8 box wearing only its top and right
 * borders, rotated 45deg — which is a stroked ">" whose tip is half a diagonal
 * to the right. Drawn here as that polyline directly, since the rotation was
 * only ever a way to get it out of CSS.
 */
function drawChevrons(ctx: CanvasRenderingContext2D): void {
  const arm = 8 / Math.SQRT2; // the rotated box's half-diagonal: 5.66
  const spacing = 9;
  const cy = y(PAIR_CY);

  ctx.save();
  ctx.strokeStyle = CHEVRON_GOLD;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const offset of [-spacing / 2, spacing / 2]) {
    const cx = CHEVRON_CX + offset;
    ctx.beginPath();
    ctx.moveTo(cx - arm / 2, cy - arm);
    ctx.lineTo(cx + arm / 2, cy);
    ctx.lineTo(cx - arm / 2, cy + arm);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The headline, with the ordinal in gold.
 *
 * Drawn inside the template's horizontal compression rather than beside it: the
 * scale is applied to the context so the two runs cannot drift apart at the seam,
 * and the gradient is built in PRE-SCALE coordinates for the same reason.
 */
function drawHeadline(ctx: CanvasRenderingContext2D, voterNumber: number): void {
  const ordinal = `#${voterNumber.toLocaleString("en-US")}`;
  const bandTop = y(HEAD_TOP);
  const bandBottom = bandTop + HEAD_SIZE;

  ctx.save();
  ctx.translate(HEAD_X, 0);
  ctx.scale(HEAD_SCALE_X, 1);
  setTrackedFont(ctx, HEAD_FONT, HEAD_TRACKING);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  // `line-height: 1`, so the line box is exactly the font size.
  const baseline = cssBaseline(ctx, bandTop, HEAD_SIZE);

  ctx.fillStyle = NAME_WHITE;
  ctx.fillText(HEAD_LEAD, 0, baseline);
  const leadWidth = ctx.measureText(HEAD_LEAD).width;

  ctx.fillStyle = verticalGradient(ctx, bandTop, bandBottom, GOLD_NUM_STOPS);
  ctx.fillText(ordinal, leadWidth, baseline);
  ctx.restore();
}

/** Trim to fit, with a real ellipsis rather than a hard cut mid-word. */
function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}…`;
}

/**
 * "{speaker} x {show}", in the template's three inks.
 *
 * THE TEMPLATE OVERFLOWS HERE BY DESIGN — its own comment says to cap the
 * speaker at ~14 characters and the show at ~20 "or add a text-fitting step".
 * Real pairings break that immediately (the All-In feed's name alone is 44),
 * so this is that step: shrink the line until it fits, and only once it has hit
 * a floor start taking characters off the longer of the two names. A card that
 * runs off its own edge is worse than one set a few points smaller.
 */
function drawNameLine(
  ctx: CanvasRenderingContext2D,
  speakerName: string,
  podcastName: string
): void {
  const available = NAME_MAX_RIGHT - NAME_X;

  let size = NAME_SIZE;
  const widthAt = (px: number, a: string, b: string): number => {
    // Tracking scales with the size, exactly as `-0.005em` does.
    setTrackedFont(ctx, nameFont(px), NAME_TRACKING_EM * px);
    return (
      ctx.measureText(a).width +
      ctx.measureText(NAME_SEPARATOR).width +
      ctx.measureText(b).width
    );
  };
  while (size > NAME_MIN_SIZE && widthAt(size, speakerName, podcastName) > available) {
    size -= 1;
  }

  let speaker = speakerName;
  let podcast = podcastName;
  if (widthAt(size, speaker, podcast) > available) {
    const separatorWidth = ctx.measureText(NAME_SEPARATOR).width;
    const budget = available - separatorWidth;
    // Take from whichever name is longer, so one runaway title cannot erase a
    // short one next to it.
    const speakerWidth = ctx.measureText(speaker).width;
    const podcastWidth = ctx.measureText(podcast).width;
    if (podcastWidth >= speakerWidth) {
      podcast = ellipsize(ctx, podcast, Math.max(budget - speakerWidth, budget * 0.3));
    } else {
      speaker = ellipsize(ctx, speaker, Math.max(budget - podcastWidth, budget * 0.3));
    }
  }

  const lineBox = size * NAME_LINE_HEIGHT;
  const bandTop = y(NAME_TOP);

  ctx.save();
  setTrackedFont(ctx, nameFont(size), NAME_TRACKING_EM * size);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const baseline = cssBaseline(ctx, bandTop, lineBox);

  let cursor = NAME_X;
  ctx.fillStyle = verticalGradient(ctx, bandTop, bandTop + lineBox, GOLD_NAME_STOPS);
  ctx.fillText(speaker, cursor, baseline);
  cursor += ctx.measureText(speaker).width;

  ctx.fillStyle = NAME_WHITE;
  ctx.fillText(NAME_SEPARATOR, cursor, baseline);
  cursor += ctx.measureText(NAME_SEPARATOR).width;

  ctx.fillStyle = NAME_PURPLE;
  ctx.fillText(podcast, cursor, baseline);
  ctx.restore();
}

export function drawVoterCard(
  ctx: CanvasRenderingContext2D,
  data: VoterCardData,
  images: VoterCardImages
): void {
  ctx.fillStyle = CANVAS_INK;
  ctx.fillRect(0, 0, W, H);
  if (images.background) {
    // `center / cover`, the template's own background sizing.
    drawImageCover(ctx, images.background as never, 0, 0, W, H);
  }

  drawHeadline(ctx, data.voterNumber);
  drawSpeakerMark(ctx, images.speaker, data.speakerName);
  drawChevrons(ctx);
  drawPodcastMark(ctx, images.podcast, data.podcastName);
  drawNameLine(ctx, data.speakerName, data.podcastName);
}

/** The register family: one fan's vote card over the pair (`nomination-voter`). Withheld without an ordinal. */
export function drawNominationVoter(
  ctx: CanvasRenderingContext2D,
  _p: CandidatePalette,
  d: NominationVoterData,
  img: CandidateImages,
): void {
  drawVoterCard(
    ctx,
    { voterNumber: d.voterNumber ?? 0, speakerName: d.guest.name, podcastName: d.podcast.name },
    { background: img.cardArt ?? null, speaker: img.person ?? null, podcast: img.show ?? null },
  );
}
