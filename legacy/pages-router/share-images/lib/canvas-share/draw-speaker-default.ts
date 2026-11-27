/**
 * Canvas Share — Speaker Default Template
 *
 * Draws `speaker_seo_bg_v1.png` as full background, then overlays:
 *  - Title: "Which podcast should {speaker} go on next?" — Author 58px, max 2 lines
 *  - Speaker circular photo (cx=408, cy=328, r=110.77)
 *
 * The background already includes the gold ring, arc, sparkle,
 * podcast "?" square, chevrons, VOTE NOW button, and dLogos branding.
 *
 * Positions match the Go renderer (share_speaker.go).
 */

import type { CanvasShareData, LoadedImages } from "../../../../lib/canvas-share/types";
import {
  W,
  H,
  drawImageCover,
  measureText,
} from "../../../../lib/share-templates/shared/draw-utils";
import {
  GOLD_GRADIENT_FILL,
  GOLD_RING_STOPS,
  RING_W,
  SPACER_W,
  SPACER_COLOR,
} from "./draw-default";

// ─── Colors ───────────────────────────────────────────────────────────────

const WHITE = "#FFFFFF";

// ─── Layout (matches Go renderer) ────────────────────────────────────────

const TITLE_CENTER_X = 600;
const TITLE_START_Y = 54;
const TITLE_MAX_W = 807;
const TITLE_LINE_H = 60;
const TITLE_FONT_SIZE = 58;
const TITLE_MAX_LINES = 2;

const SPEAKER_CX = 408;
const SPEAKER_CY = 328;
const SPEAKER_R = 110.77;

// ─── Title helpers ───────────────────────────────────────────────────────

interface TitleSegment {
  text: string;
  color: string;
  bold: boolean;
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

    // Gold gradient sweep across the speaker name (matches the speaker ring).
    let gMinX = Infinity;
    let gMaxX = -Infinity;
    for (const lt of ln) {
      if (lt.color === GOLD_GRADIENT_FILL) {
        const sx = lt.x + drawOffset;
        const ex = sx + measure(lt.text, lt.bold);
        if (sx < gMinX) gMinX = sx;
        if (ex > gMaxX) gMaxX = ex;
      }
    }
    let goldGrad: CanvasGradient | null = null;
    if (gMaxX > gMinX) {
      goldGrad = ctx.createLinearGradient(gMinX, 0, gMaxX, 0);
      goldGrad.addColorStop(0, GOLD_RING_STOPS[0]);
      goldGrad.addColorStop(0.5, GOLD_RING_STOPS[1]);
      goldGrad.addColorStop(1, GOLD_RING_STOPS[2]);
    }

    for (const lt of ln) {
      const font = lt.bold ? boldFont : regularFont;
      ctx.save();
      ctx.font = font;
      ctx.fillStyle =
        lt.color === GOLD_GRADIENT_FILL && goldGrad ? goldGrad : lt.color;
      ctx.textBaseline = "middle";
      ctx.fillText(lt.text, lt.x + drawOffset, y);
      ctx.restore();
    }
  }
}

// ─── Template ─────────────────────────────────────────────────────────────

export function drawSpeakerDefaultTemplate(
  ctx: CanvasRenderingContext2D,
  data: CanvasShareData,
  images: LoadedImages
): void {
  const { guestName } = data;

  // 1. Draw background image (ring, arc, sparkle, podcast "?" square, chevrons, button, branding baked in)
  if (images.background) {
    ctx.drawImage(images.background, 0, 0, W, H);
  } else {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Title — "Which podcast should {speaker} go on next?"
  const segments: TitleSegment[] = [
    { text: "Which podcast should ", color: WHITE, bold: false },
    { text: guestName, color: GOLD_GRADIENT_FILL, bold: true },
    { text: " go on next?", color: WHITE, bold: false },
  ];
  drawWrappedTitle(ctx, segments, TITLE_CENTER_X, TITLE_START_Y, TITLE_MAX_W, TITLE_LINE_H, TITLE_FONT_SIZE, TITLE_MAX_LINES);

  // 3. Speaker circular photo — gold gradient ring + dark spacer, then photo
  if (images.guest) {
    const outerR = SPEAKER_R + SPACER_W + RING_W;
    const goldGrad = ctx.createLinearGradient(
      SPEAKER_CX - outerR, SPEAKER_CY,
      SPEAKER_CX + outerR, SPEAKER_CY
    );
    goldGrad.addColorStop(0, GOLD_RING_STOPS[0]);
    goldGrad.addColorStop(0.5, GOLD_RING_STOPS[1]);
    goldGrad.addColorStop(1, GOLD_RING_STOPS[2]);

    ctx.save();
    ctx.beginPath();
    ctx.arc(SPEAKER_CX, SPEAKER_CY, outerR, 0, Math.PI * 2);
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(SPEAKER_CX, SPEAKER_CY, SPEAKER_R + SPACER_W, 0, Math.PI * 2);
    ctx.fillStyle = SPACER_COLOR;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(SPEAKER_CX, SPEAKER_CY, SPEAKER_R, 0, Math.PI * 2);
    ctx.clip();
    drawImageCover(ctx, images.guest,
      SPEAKER_CX - SPEAKER_R, SPEAKER_CY - SPEAKER_R,
      SPEAKER_R * 2, SPEAKER_R * 2,
      "top center"
    );
    ctx.restore();
  }
}
