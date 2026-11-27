/**
 * The episode moment card: the episode's artwork as a full-height column, then
 * the show, the episode title, the moment's timestamp and the site line, on the
 * purple brand field. A canvas port of the share popover's HTML card (which the
 * browser used to capture with html-to-image): same sizes, same colours, one
 * design, drawn on the server for the `?t=<seconds>` unfurl and in the browser
 * for the popover's preview.
 */

import { drawImageCover } from "../shared/draw-utils";
import { W, H, fontOf, footerSiteLabel } from "../shared/draw-shared";
import { wrapText } from "../shared/wrapText";
import type { CandidatePalette } from "../shared/palette";
import type { CandidateImages } from "../shared/images";
import type { EpisodeMomentData } from "../shared/types";

const ART_W = 420;
const GUTTER = 64;
const ACCENT = "#826bff";
const EYEBROW = "#c4b5fd";
const TEXT = "#ffffff";
const SUBTEXT = "rgba(255,255,255,0.55)";
const TITLE_MAX_LINES = 3;

/** mm:ss, or h:mm:ss past the hour. */
export function momentTimestamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

function drawPlay(ctx: CanvasRenderingContext2D, x: number, cy: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x, cy - size / 2);
  ctx.lineTo(x + size * 0.87, cy);
  ctx.lineTo(x, cy + size / 2);
  ctx.closePath();
  ctx.fill();
}

export function drawEpisodeMoment(ctx: CanvasRenderingContext2D, _p: CandidatePalette, d: EpisodeMomentData, img: CandidateImages): void {
  const field = ctx.createLinearGradient(0, 0, W, H);
  field.addColorStop(0, "#272630");
  field.addColorStop(0.55, "#3b3170");
  field.addColorStop(1, "#5d4fab");
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, W, H);

  const art = img.thumb ?? null;
  if (art) drawImageCover(ctx, art, 0, 0, ART_W, H);
  const x = (art ? ART_W : 0) + GUTTER;
  const maxW = W - x - GUTTER;

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  ctx.font = fontOf(44, 700);
  const title = wrapText(ctx, d.episodeTitle, maxW, TITLE_MAX_LINES);
  const titleLine = 51;
  // The stack (eyebrow 22 + 20 + title + 36 + time 64 + 40 + footer 20), centred like the HTML's flex column.
  const stackH = 22 + 20 + title.length * titleLine + 36 + 64 + 40 + 20;
  let y = Math.max(48, (H - stackH) / 2);

  ctx.save();
  ctx.font = fontOf(22, 600);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "2px";
  ctx.fillStyle = EYEBROW;
  ctx.fillText(wrapText(ctx, d.podcastName.toUpperCase(), maxW, 1)[0] ?? "", x, y + 20);
  ctx.restore();
  y += 22 + 20;

  ctx.font = fontOf(44, 700);
  ctx.fillStyle = TEXT;
  for (const line of title) {
    ctx.fillText(line, x, y + 40);
    y += titleLine;
  }
  y += 36;

  ctx.fillStyle = ACCENT;
  drawPlay(ctx, x, y + 32, 46);
  ctx.font = fontOf(64, 700);
  ctx.fillText(momentTimestamp(d.seconds), x + 64, y + 56);
  y += 64 + 40;

  ctx.font = fontOf(20, 600);
  ctx.fillStyle = SUBTEXT;
  const site = footerSiteLabel(ctx, d.cta, 0);
  ctx.fillText(`A moment worth hearing · ${site}`, x, y + 18);
}
