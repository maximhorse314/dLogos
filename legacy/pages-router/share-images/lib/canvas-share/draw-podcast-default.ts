/**
 * Canvas Share — Podcast Default Template
 *
 * Draws `podcast_seo_bg_v1.png` as full background, then overlays:
 *  - Title: "Which guest should {podcast} have on next?" — Author 58px, max 2 lines
 *  - Podcast rounded-rect artwork (x=682, y=226, w=217, h=217, r=16)
 *
 * The background already includes the speaker silhouette, gold ring,
 * chevrons, VOTE NOW button, arc, and dLogos branding.
 *
 * Positions match the Go renderer (share_podcast.go).
 */

import type { CanvasShareData, LoadedImages } from "../../../../lib/canvas-share/types";
import {
  W,
  H,
  drawImageCover,
  roundedRectPath,
  fillRoundedRect,
  measureText,
} from "../../../../lib/share-templates/shared/draw-utils";
import {
  PURPLE_GRADIENT_FILL,
  PURPLE_RING_STOPS,
  RING_W,
  SPACER_W,
  SPACER_COLOR,
} from "./draw-default";

// ─── Colors ───────────────────────────────────────────────────────────────

const WHITE = "#FFFFFF";

// ─── Layout (matches Go renderer) ────────────────────────────────────────

const TITLE_CENTER_X = 600;
const TITLE_START_Y = 54;
const TITLE_MAX_W = 858;
const TITLE_LINE_H = 60;
const TITLE_FONT_SIZE = 58;
const TITLE_MAX_LINES = 2;

const POD_X = 682;
const POD_Y = 226;
const POD_W = 217;
const POD_H = 217;
const POD_CORNER = 16;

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

    // Purple gradient sweep across the podcast name (matches the podcast ring).
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    for (const lt of ln) {
      if (lt.color === PURPLE_GRADIENT_FILL) {
        const sx = lt.x + drawOffset;
        const ex = sx + measure(lt.text, lt.bold);
        if (sx < pMinX) pMinX = sx;
        if (ex > pMaxX) pMaxX = ex;
      }
    }
    let purpleGrad: CanvasGradient | null = null;
    if (pMaxX > pMinX) {
      purpleGrad = ctx.createLinearGradient(pMinX, 0, pMaxX, 0);
      purpleGrad.addColorStop(0, PURPLE_RING_STOPS[0]);
      purpleGrad.addColorStop(0.5, PURPLE_RING_STOPS[1]);
      purpleGrad.addColorStop(1, PURPLE_RING_STOPS[2]);
    }

    for (const lt of ln) {
      const font = lt.bold ? boldFont : regularFont;
      ctx.save();
      ctx.font = font;
      ctx.fillStyle =
        lt.color === PURPLE_GRADIENT_FILL && purpleGrad ? purpleGrad : lt.color;
      ctx.textBaseline = "middle";
      ctx.fillText(lt.text, lt.x + drawOffset, y);
      ctx.restore();
    }
  }
}

// ─── Template ─────────────────────────────────────────────────────────────

export function drawPodcastDefaultTemplate(
  ctx: CanvasRenderingContext2D,
  data: CanvasShareData,
  images: LoadedImages
): void {
  const { podcastName } = data;

  // 1. Draw background image (silhouette, ring, arc, chevrons, button, branding baked in)
  if (images.background) {
    ctx.drawImage(images.background, 0, 0, W, H);
  } else {
    // Fallback solid black (matches the baked black background)
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Title — "Which guest should {podcast} have on next?"
  const segments: TitleSegment[] = [
    { text: "Which guest should ", color: WHITE, bold: false },
    { text: podcastName, color: PURPLE_GRADIENT_FILL, bold: true },
    { text: " have on next?", color: WHITE, bold: false },
  ];
  drawWrappedTitle(ctx, segments, TITLE_CENTER_X, TITLE_START_Y, TITLE_MAX_W, TITLE_LINE_H, TITLE_FONT_SIZE, TITLE_MAX_LINES);

  // 3. Podcast rounded-rect artwork — purple gradient ring + dark spacer, then art
  if (images.podcast) {
    const pad = SPACER_W + RING_W;
    const ringGrad = ctx.createLinearGradient(
      POD_X - pad, POD_Y - pad,
      POD_X + POD_W + pad, POD_Y + POD_H + pad
    );
    ringGrad.addColorStop(0, PURPLE_RING_STOPS[0]);
    ringGrad.addColorStop(0.5, PURPLE_RING_STOPS[1]);
    ringGrad.addColorStop(1, PURPLE_RING_STOPS[2]);
    fillRoundedRect(ctx, POD_X - pad, POD_Y - pad, POD_W + pad * 2, POD_H + pad * 2, POD_CORNER + pad, ringGrad);
    fillRoundedRect(ctx, POD_X - SPACER_W, POD_Y - SPACER_W, POD_W + SPACER_W * 2, POD_H + SPACER_W * 2, POD_CORNER + SPACER_W, SPACER_COLOR);

    ctx.save();
    roundedRectPath(ctx, POD_X, POD_Y, POD_W, POD_H, POD_CORNER);
    ctx.clip();
    drawImageCover(ctx, images.podcast, POD_X, POD_Y, POD_W, POD_H);
    ctx.restore();
  }
}
