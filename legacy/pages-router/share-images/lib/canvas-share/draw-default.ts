/**
 * Canvas Share — Guest Default Template
 *
 * Draws `nomination_seo_bg_v1.png` as full background, then overlays:
 *  - Title: "Get {guest} on {podcast}" — Author 58px, multi-color, max 2 lines
 *  - Guest circular photo (cx=395, cy=315, r=115.38)
 *  - Podcast rounded-rect artwork (x=698, y=204, w=221, h=221, r=16)
 *
 * Positions match the Go renderer (share_guest.go).
 */

import type { CanvasShareData, LoadedImages } from "../../../../lib/canvas-share/types";
import {
  W,
  H,
  drawImageCover,
  drawText,
  roundedRectPath,
  fillRoundedRect,
  measureText,
  drawSponsorFooter,
} from "../../../../lib/share-templates/shared/draw-utils";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";

// ─── Colors ───────────────────────────────────────────────────────────────

const WHITE = "#FFFFFF";

// Sentinel colors marking tokens filled with a gradient rather than a solid hex.
// Resolved to a CanvasGradient at draw time. Gold matches the speaker ring /
// footer rotator (bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3);
// purple matches the podcast ring (#a78bfa → #7c3aed → #6d28d9).
export const GOLD_GRADIENT_FILL = "gold-gradient";
export const PURPLE_GRADIENT_FILL = "purple-gradient";

// ─── Avatar / artwork rings (match AppFooter + guests page) ────────────────
// Speaker: gold gradient ring `bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3`.
// Podcast: purple gradient ring `linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)`.
// Each ring hugs the image with a thin dark spacer, like the guests-page V3 frames.

export const GOLD_RING_STOPS = ["#947845", "#FFCC5F", "#E0C995"] as const;
export const PURPLE_RING_STOPS = ["#a78bfa", "#7c3aed", "#6d28d9"] as const;
export const RING_W = 6; // gradient ring thickness
export const SPACER_W = 4; // dark gap between ring and image
export const SPACER_COLOR = "#090909"; // matches dark:bg-[#090909] / gray-950

// ─── Layout (matches Go renderer) ────────────────────────────────────────

const TITLE_CENTER_X = 600;
const TITLE_START_Y = 54;
const TITLE_MAX_W = 932;
const TITLE_LINE_H = 60;
const TITLE_FONT_SIZE = 58;
const TITLE_MAX_LINES = 2;

const SPEAKER_CX = 395;
const SPEAKER_CY = 315;
const SPEAKER_R = 115.38;

const POD_X = 698;
const POD_Y = 204;
const POD_W = 221;
const POD_H = 221;
const POD_CORNER = 16;

/**
 * ── THE PLEDGE LINE'S BAND (P6a U6, corrected by A7 2026-08-19) ──
 *
 * WHAT WENT WRONG. The baseline was derived from the MARK geometry alone —
 * "492 clears both by ~50px" — and the marks are only half of what is on this
 * card. The "VOTE NOW" pill is BAKED INTO THE BACKGROUND ASSET, so this file
 * cannot see it, and 492 put a 30px gold line straight through its top edge.
 * Measured on `public/images/share/nomination_seo_bg_v1.png`: the pill's stroke
 * begins at y=491 and runs x 484..716, which is exactly where a centred line at
 * baseline 492 sits.
 *
 * NOT THE TITLE. The founder's report guessed a long two-line headline pushed
 * the stack down; it cannot. Everything below the title is at fixed coordinates
 * (the title's own band is 54..~173 and the marks start at ~190), so the
 * collision is the same for a one-word title and for the longest one the
 * template can wrap. The All-In fixture is in the suite anyway, as the worst case
 * for the TITLE's band.
 *
 * THE BAND IS NOW DERIVED FROM BOTH NEIGHBOURS and the line is centred inside it,
 * so a future change to either the marks or the asset moves a number that is
 * written down rather than one somebody has to re-measure by eye.
 */
export const MARKS_BOTTOM_Y = Math.max(
  SPEAKER_CY + SPEAKER_R + RING_W + SPACER_W,
  POD_Y + POD_H + RING_W + SPACER_W
);
/**
 * The top of the baked "VOTE NOW" pill, with 2px of slack under its measured
 * stroke. A MEASUREMENT OF THE ASSET, not a guess — re-measure it if the
 * background is ever re-cut, which is why it is a named constant and why the
 * suite asserts the line stays clear of it.
 */
export const CTA_TOP_Y = 489;
export const PLEDGE_LINE_FONT_SIZE = 30;
/**
 * Author's vertical metrics, near enough for a clearance check: the ascent and
 * descent an alphabetic baseline actually occupies. Deliberately generous, so a
 * band that passes here passes on a canvas.
 */
export const PLEDGE_LINE_ASCENT = PLEDGE_LINE_FONT_SIZE * 0.75;
export const PLEDGE_LINE_DESCENT = PLEDGE_LINE_FONT_SIZE * 0.21;
/** Centred in the band, so the clearance above and below is the same. */
const PLEDGE_LINE_Y = Math.round(
  (MARKS_BOTTOM_Y + CTA_TOP_Y) / 2 + (PLEDGE_LINE_ASCENT - PLEDGE_LINE_DESCENT) / 2
);
const PLEDGE_LINE_FONT = `600 ${PLEDGE_LINE_FONT_SIZE}px "Author", sans-serif`;
/** The gold ink from the ring's own triple -- the card's existing gold family. */
const PLEDGE_LINE_COLOR = GOLD_RING_STOPS[2];

/**
 * The box the pledge line actually paints, for the layout suite.
 *
 * Exported so the collision is checked by BOUNDS MATH rather than by looking at
 * a screenshot: the pill is in a baked image, so a rendered-pixel test would be
 * asserting against an asset the drawing code cannot read either.
 */
export const PLEDGE_LINE_BOUNDS = Object.freeze({
  baselineY: PLEDGE_LINE_Y,
  top: PLEDGE_LINE_Y - PLEDGE_LINE_ASCENT,
  bottom: PLEDGE_LINE_Y + PLEDGE_LINE_DESCENT,
});

// ─── Title helpers ───────────────────────────────────────────────────────

interface TitleSegment {
  text: string;
  color: string;
  bold: boolean;
}

/**
 * Build the title segments for the default guest share template.
 *
 * When `customTitle` is set, returns a single white-bold segment so the
 * admin's override renders in the same heading typography (Author 58px
 * bold) as the existing tri-color heading. The wrap behavior is unchanged
 * — drawWrappedTitle handles single- and multi-segment input identically.
 *
 * When `customTitle` is null/undefined/empty, returns the legacy tri-color
 * "Get {guest} on {podcast}" segments.
 */
export function buildDefaultTitleSegments(
  customTitle: string | null | undefined,
  guestName: string,
  podcastName: string
): TitleSegment[] {
  if (customTitle && customTitle.trim().length > 0) {
    return [{ text: customTitle, color: WHITE, bold: true }];
  }
  return [
    { text: "Get ", color: WHITE, bold: false },
    { text: guestName, color: GOLD_GRADIENT_FILL, bold: true },
    { text: " on ", color: WHITE, bold: false },
    { text: podcastName, color: PURPLE_GRADIENT_FILL, bold: true },
  ];
}

interface LayoutToken {
  text: string;
  color: string;
  bold: boolean;
  x: number;
}

function drawWrappedTitle(
  ctx: CanvasRenderingContext2D,
  segments: TitleSegment[],
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  fontSize: number,
  maxLines: number
): void {
  const regularFont = `400 ${fontSize}px "Author", serif`;
  const boldFont = `700 ${fontSize}px "Author", serif`;

  function measure(text: string, bold: boolean): number {
    return measureText(ctx, text, bold ? boldFont : regularFont);
  }

  interface Token { text: string; color: string; bold: boolean; }
  const tokens: Token[] = [];
  for (const seg of segments) {
    const words = seg.text.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      let w = words[i];
      if (i === 0 && tokens.length > 0) w = " " + w;
      tokens.push({ text: w, color: seg.color, bold: seg.bold });
    }
  }

  const spaceW = measure(" ", false);
  const lines: LayoutToken[][] = [];
  let currentLine: LayoutToken[] = [];
  let currentX = 0;

  for (let tok of tokens) {
    let w = measure(tok.text, tok.bold);
    if (currentX + w > maxWidth && currentLine.length > 0) {
      lines.push(currentLine);
      currentLine = [];
      currentX = 0;
      const trimmed = tok.text.replace(/^\s+/, "");
      w = measure(trimmed, tok.bold);
      tok = { ...tok, text: trimmed };
    }
    currentLine.push({ ...tok, x: currentX });
    currentX += w + spaceW;
  }
  if (currentLine.length > 0) lines.push(currentLine);

  if (maxLines > 0 && lines.length > maxLines) {
    lines.length = maxLines;
    const lastLine = lines[maxLines - 1];
    const ellipsis = "...";
    const ellipsisW = measure(ellipsis, false);
    while (lastLine.length > 0) {
      const last = lastLine[lastLine.length - 1];
      const endX = last.x + measure(last.text, last.bold);
      if (endX + ellipsisW <= maxWidth) break;
      lastLine.pop();
    }
    let ellipsisX = 0;
    if (lastLine.length > 0) {
      const last = lastLine[lastLine.length - 1];
      ellipsisX = last.x + measure(last.text, last.bold);
    }
    lastLine.push({ text: ellipsis, color: WHITE, bold: false, x: ellipsisX });
  }

  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    if (ln.length === 0) continue;
    const y = startY + li * lineHeight + lineHeight / 2;
    const last = ln[ln.length - 1];
    const lastW = measure(last.text, last.bold);
    const lineWidth = last.x + lastW - ln[0].x;
    const drawOffset = centerX - ln[0].x - lineWidth / 2;

    // For each gradient sentinel, build one horizontal gradient spanning all of
    // its tokens on this line, so a multi-word name (e.g. "Michael Saylor")
    // reads as a single left→right sweep — matching `bg-gradient-to-r`.
    const gradients: Record<string, CanvasGradient> = {};
    const gradientDefs: [string, readonly string[]][] = [
      [GOLD_GRADIENT_FILL, GOLD_RING_STOPS],
      [PURPLE_GRADIENT_FILL, PURPLE_RING_STOPS],
    ];
    for (const [sentinel, stops] of gradientDefs) {
      let minX = Infinity;
      let maxX = -Infinity;
      for (const lt of ln) {
        if (lt.color === sentinel) {
          const sx = lt.x + drawOffset;
          const ex = sx + measure(lt.text, lt.bold);
          if (sx < minX) minX = sx;
          if (ex > maxX) maxX = ex;
        }
      }
      if (maxX > minX) {
        const g = ctx.createLinearGradient(minX, 0, maxX, 0);
        g.addColorStop(0, stops[0]);
        g.addColorStop(0.5, stops[1]);
        g.addColorStop(1, stops[2]);
        gradients[sentinel] = g;
      }
    }

    for (const lt of ln) {
      const font = lt.bold ? boldFont : regularFont;
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = gradients[lt.color] ?? lt.color;
      ctx.textBaseline = "middle";
      ctx.fillText(lt.text, lt.x + drawOffset, y);
      ctx.restore();
    }
  }
}

// ─── Template ─────────────────────────────────────────────────────────────

/** Draw the share-card background (baked decorations) or a black fallback. */
export function drawCardBackground(
  ctx: CanvasRenderingContext2D,
  background: HTMLImageElement | null
): void {
  if (background) {
    ctx.drawImage(background, 0, 0, W, H);
  } else {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
  }
}

/**
 * Draw the guest circular photo with the gold gradient ring + dark spacer.
 * Position/size default to the baked-background layout; pass overrides to place
 * the avatar elsewhere (e.g. the sponsor-forward card that shifts it down).
 */
export function drawGuestAvatar(
  ctx: CanvasRenderingContext2D,
  guest: HTMLImageElement | null,
  cx: number = SPEAKER_CX,
  cy: number = SPEAKER_CY,
  r: number = SPEAKER_R
): void {
  if (!guest) return;
  const outerR = r + SPACER_W + RING_W;
  const goldGrad = ctx.createLinearGradient(cx - outerR, cy, cx + outerR, cy);
  goldGrad.addColorStop(0, GOLD_RING_STOPS[0]);
  goldGrad.addColorStop(0.5, GOLD_RING_STOPS[1]);
  goldGrad.addColorStop(1, GOLD_RING_STOPS[2]);

  ctx.save();
  // gradient ring
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = goldGrad;
  ctx.fill();
  // dark spacer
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

/**
 * Draw the podcast rounded-rect artwork with the purple gradient ring + dark
 * spacer. Position/size default to the baked-background layout; pass overrides
 * to place it elsewhere.
 */
export function drawPodcastArtwork(
  ctx: CanvasRenderingContext2D,
  podcast: HTMLImageElement | null,
  x: number = POD_X,
  y: number = POD_Y,
  w: number = POD_W,
  h: number = POD_H,
  corner: number = POD_CORNER
): void {
  if (!podcast) return;
  const pad = SPACER_W + RING_W;
  const purpleGrad = ctx.createLinearGradient(x - pad, y - pad, x + w + pad, y + h + pad);
  purpleGrad.addColorStop(0, PURPLE_RING_STOPS[0]);
  purpleGrad.addColorStop(0.5, PURPLE_RING_STOPS[1]);
  purpleGrad.addColorStop(1, PURPLE_RING_STOPS[2]);

  // gradient ring
  fillRoundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, corner + pad, purpleGrad);
  // dark spacer
  fillRoundedRect(ctx, x - SPACER_W, y - SPACER_W, w + SPACER_W * 2, h + SPACER_W * 2, corner + SPACER_W, SPACER_COLOR);

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, corner);
  ctx.clip();
  drawImageCover(ctx, podcast, x, y, w, h);
  ctx.restore();
}

/**
 * Draw the "Get {guest} on {podcast}" tri-color title at a custom Y.
 * Used by sponsor cards that reflow the layout.
 */
export function drawGuestTitleAt(
  ctx: CanvasRenderingContext2D,
  guestName: string,
  podcastName: string,
  startY: number,
  opts?: { centerX?: number; maxWidth?: number; fontSize?: number; lineHeight?: number; maxLines?: number; customTitle?: string }
): void {
  const segments = buildDefaultTitleSegments(opts?.customTitle, guestName, podcastName);
  drawWrappedTitle(
    ctx,
    segments,
    opts?.centerX ?? TITLE_CENTER_X,
    startY,
    opts?.maxWidth ?? TITLE_MAX_W,
    opts?.lineHeight ?? TITLE_LINE_H,
    opts?.fontSize ?? TITLE_FONT_SIZE,
    opts?.maxLines ?? TITLE_MAX_LINES
  );
}

export function drawDefaultTemplate(
  ctx: CanvasRenderingContext2D,
  data: CanvasShareData,
  images: LoadedImages
): void {
  const { guestName, podcastName, customTitle } = data;

  // 1. Background image (all decorations are baked in)
  drawCardBackground(ctx, images.background);

  // 2. Title — custom override or "Get {guest} on {podcast}"
  const segments = buildDefaultTitleSegments(customTitle, guestName, podcastName);
  drawWrappedTitle(ctx, segments, TITLE_CENTER_X, TITLE_START_Y, TITLE_MAX_W, TITLE_LINE_H, TITLE_FONT_SIZE, TITLE_MAX_LINES);

  // 3. Guest circular photo + 4. Podcast rounded-rect artwork
  drawGuestAvatar(ctx, images.guest);
  drawPodcastArtwork(ctx, images.podcast);

  // 5. The pledge line, ONLY when this nomination carries real money (P6a U6).
  //
  // ABSENT AT ZERO, like every other passive pledge surface: saving is off and no
  // pledge exists, so this renders on nothing today and the card is byte-identical
  // to the one it ships now. That is why the guard is here rather than at the
  // caller -- one place decides, and it decides on the figures themselves.
  //
  // BOTH OR NEITHER (D7). A caller that supplies only an amount gets no line.
  const pledgeLine = pledgeShareLine(data);
  if (pledgeLine) {
    drawText(ctx, pledgeLine, TITLE_CENTER_X, PLEDGE_LINE_Y, {
      font: PLEDGE_LINE_FONT,
      color: PLEDGE_LINE_COLOR,
      align: "center",
      baseline: "alphabetic",
    });
  }

  // Sponsor footer strip
  if (data.sponsorName) {
    drawSponsorFooter(ctx, images.sponsorLogo, data.sponsorName, data.sponsorAccentColor);
  }
}

/**
 * What the pledge line says, decided away from the canvas so it can be pinned
 * without one -- the same split `backerCardLines` uses.
 *
 * `null` whenever there is nothing honest to say: no amount, no countable backer,
 * or either figure non-finite. Copy comes from the register-netted module, so the
 * wording on the image has one source shared with the discovery chip.
 */
export function pledgeShareLine(data: CanvasShareData): string | null {
  const cents = data.pledgeTotalCents;
  const backers = data.pledgeBackerCount;
  if (typeof cents !== "number" || !Number.isFinite(cents) || cents <= 0) return null;
  if (typeof backers !== "number" || !Number.isFinite(backers) || backers <= 0) return null;
  return PLEDGE_DISCOVERY_COPY.chipLabel(formatCents(cents), backers);
}
