/**
 * The poll card: "POLL" and what it is about, the question set large, the first
 * three options as pills, and the count with the site line. A canvas port of the
 * share dialog's HTML preview (`PollShareCard.tsx`), at 1200×630 so it is the
 * poll page's og:image too: what the dialog shows is now what a link unfurls to.
 */

import { roundedRectPath } from "../shared/draw-utils";
import { W, H, fontOf, footerSiteLabel } from "../shared/draw-shared";
import { wrapText } from "../shared/wrapText";
import type { CandidatePalette } from "../shared/palette";
import type { CandidateImages } from "../shared/images";
import type { PollCardData } from "../shared/types";

const PAPER = "#fbf6f0";
const INK = "#251633";
const MUTED = "#6e6577";
const HAIRLINE = "rgba(37, 22, 51, 0.16)";
const VIOLET = "#826bff";
const PAD_X = 72;
const PAD_Y = 64;

/** Long questions step down so four lines still fit. */
function questionSize(question: string): number {
  if (question.length <= 48) return 74;
  if (question.length <= 84) return 62;
  return 50;
}

export function drawPoll(ctx: CanvasRenderingContext2D, _p: CandidatePalette, d: PollCardData, _img: CandidateImages): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const maxW = W - PAD_X * 2;

  ctx.save();
  ctx.font = fontOf(24, 600);
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "2px";
  ctx.fillStyle = VIOLET;
  ctx.fillText("POLL", PAD_X, PAD_Y + 22);
  const eyebrowW = ctx.measureText("POLL").width;
  ctx.restore();
  const about = [d.subject, d.room].filter(Boolean).join(" · ");
  if (about) {
    ctx.font = fontOf(26, 500);
    ctx.fillStyle = MUTED;
    ctx.fillText(wrapText(ctx, about, maxW - eyebrowW - 24, 1)[0] ?? "", PAD_X + eyebrowW + 24, PAD_Y + 22);
  }

  const size = questionSize(d.question);
  ctx.font = fontOf(size, 400);
  ctx.fillStyle = INK;
  const lines = wrapText(ctx, d.question, maxW, 4);
  const lineH = Math.round(size * 1.18);
  const top = PAD_Y + 22 + Math.max(40, (H - 2 * PAD_Y - 22 - 72 - lines.length * lineH) / 2);
  lines.forEach((line, i) => ctx.fillText(line, PAD_X, top + size + i * lineH));

  const footY = H - PAD_Y;
  let x = PAD_X;
  ctx.font = fontOf(24, 500);
  const votes = d.votes === null ? null : `${d.votes.toLocaleString("en-US")} ${d.votes === 1 ? "vote" : "votes"}`;
  const right = [votes, footerSiteLabel(ctx, d.cta, W / 2)].filter(Boolean).join(" · ");
  const rightW = ctx.measureText(right).width;
  for (const option of d.options.slice(0, 3)) {
    const label = wrapText(ctx, option, 300, 1)[0] ?? "";
    const w = ctx.measureText(label).width + 40;
    if (x + w > W - PAD_X - rightW - 32) break;
    ctx.strokeStyle = HAIRLINE;
    ctx.lineWidth = 2;
    roundedRectPath(ctx, x, footY - 44, w, 52, 26);
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.fillText(label, x + 20, footY - 10);
    x += w + 12;
  }
  ctx.textAlign = "right";
  ctx.fillStyle = MUTED;
  ctx.fillText(right, W - PAD_X, footY - 10);
  ctx.textAlign = "left";
}
