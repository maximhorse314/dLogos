/**
 * Inventory (stretch) — NOMINATION JOURNEY, the "every other chair" chart
 * (`image (15) 1.png`) in the register: editorial headline left, and on the
 * right a rising dotted path from the guest's gold circle through the shows
 * they have already sat on, ending at the asked-for show — larger, wearing a
 * gold "?" badge. Prior shows are real appearances the caller supplies; fewer
 * than three and the family is not offered (a path of one is not a path).
 */

import type { CandidatePalette } from "../shared/palette";
import { GOLD_FILL } from "../shared/palette";
import type { NominationJourneyData, ShowMark } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { CTA_VOTE, JOURNEY_NEXT_LABEL, journeyEarlierNote, journeyHeadline, journeySub } from "../shared/copy";
import { truncateByWord } from "../shared/layout";
import {
  PAD_X,
  PAD_TOP,
  W,
  drawPaper,
  drawWordmark,
  drawPersonCircle,
  drawShowPlate,
  drawRichText,
  drawLine,
  drawFooter,
  measureWith,
} from "../shared/draw-shared";

/** How many prior chairs the chart draws before the collapse note kicks in. */
export const JOURNEY_MAX_PRIOR = 5;

/**
 * The chairs the chart draws, and how many collapsed. Past the cap the MOST
 * RECENT chairs stay and the earliest fold into a visible "+N earlier shows"
 * note at the path's start — the chart plus the note always account for every
 * show the sub counts, never a silent drop (review round 3, J1 / the g65
 * class). The image loader slices with THIS helper so photos stay aligned.
 */
export function journeyDrawnPriors(priorShows: ShowMark[]): { drawn: ShowMark[]; earlierCount: number } {
  if (priorShows.length <= JOURNEY_MAX_PRIOR) return { drawn: priorShows, earlierCount: 0 };
  return { drawn: priorShows.slice(-JOURNEY_MAX_PRIOR), earlierCount: priorShows.length - JOURNEY_MAX_PRIOR };
}

export function drawNominationJourney(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationJourneyData, img: CandidateImages): void {
  drawPaper(ctx, p, img.background);
  drawWordmark(ctx, img.wordmark, PAD_X, PAD_TOP, 40);

  // Left column.
  const leftW = 404;
  const head = drawRichText(ctx, p, journeyHeadline(d), {
    x: PAD_X,
    y: 224,
    maxWidth: leftW,
    maxLines: 3,
    maxSize: 48,
    minSize: 32,
    weight: 500,
    lineHeight: 1.1,
    letterSpacing: -0.8,
  });
  drawRichText(ctx, p, journeySub(d), {
    x: PAD_X,
    y: head.lastBaseline + 56,
    maxWidth: leftW,
    maxLines: 3,
    maxSize: 25,
    minSize: 21,
    weight: 500,
    lineHeight: 1.3,
  });

  // The chart: guest -> prior chairs -> the next chair, rising left to right.
  // Five drawn chairs need the compact geometry (smaller plates, a wider
  // span) or the target's ring overlaps the last prior's on the shallow tail.
  const { drawn: priors, earlierCount } = journeyDrawnPriors(d.priorShows);
  const count = priors.length + 2;
  const compact = count >= 7;
  const x0 = compact ? 540 : 566;
  const x1 = 1042;
  const yBottom = 452;
  const yTop = 172;
  const pts = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    // Ease-in rise (slow, then steep), the reference's own curve.
    return { x: Math.round(x0 + (x1 - x0) * t), y: Math.round(yBottom - (yBottom - yTop) * Math.pow(t, 1.25)) };
  });

  // Dotted path under the marks: violet through the sat chairs, gold for the
  // final hop to the asked-for show.
  ctx.save();
  ctx.setLineDash([3, 9]);
  ctx.lineWidth = 2.5;
  ctx.lineCap = "round";
  for (let i = 0; i < count - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.strokeStyle = i === count - 2 ? (p.theme === "dark" ? GOLD_FILL : p.goldInk) : p.accent;
    ctx.stroke();
  }
  ctx.restore();

  // Guest circle at the path's start; prior chairs as small plates.
  const R = 44;
  drawPersonCircle(ctx, p, img.person, d.guest.name, pts[0].x, pts[0].y, R);
  const PLATE = compact ? 58 : 66;
  priors.forEach((show, i) => {
    const pt = pts[i + 1];
    drawShowPlate(ctx, p, img.shows?.[i] ?? null, show.name, pt.x - PLATE / 2, pt.y - PLATE / 2, PLATE);
  });

  // Names on ONE shared axis row (the reference's own layout — under-the-mark
  // labels collide with the neighbouring mark on a rising path), each tied to
  // its column by a faint dotted drop line. The budget per label is the column
  // spacing, so neighbours can never run into each other.
  const axisY = 546;
  const spacing = (pts[1].x - pts[0].x) || 120;
  const labelBudget = Math.min(130, spacing - 10);
  ctx.save();
  ctx.setLineDash([2, 6]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = p.hairlineStrong;
  for (let i = 0; i < count - 1; i++) {
    const half = i === 0 ? R + 10 : PLATE / 2 + 12;
    const top = pts[i].y + half;
    if (axisY - 22 > top + 6) {
      ctx.beginPath();
      ctx.moveTo(pts[i].x + 0.5, top);
      ctx.lineTo(pts[i].x + 0.5, axisY - 22);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Axis labels truncate by WORD ("Dario", never "Dario Amo…" — review round
  // 3, J2), and the guest's is INK: 17px gold is below the gold text floor
  // (GOLD_TEXT_MIN_SIZE), and the headline already names them in gold. When
  // chairs collapsed, the guest's slot carries the "+N earlier shows" note
  // instead — the guest is named right beside the chart; the count is not.
  const measure = measureWith(ctx);
  if (earlierCount > 0) {
    const note = journeyEarlierNote(earlierCount);
    if (measure(note, { size: 15, weight: 500 }) <= labelBudget) {
      drawLine(ctx, note, pts[0].x, axisY, { size: 15, weight: 500, color: p.mutedText, align: "center" });
    } else {
      const words = note.split(" ");
      drawLine(ctx, words.slice(0, 2).join(" "), pts[0].x, axisY - 9, { size: 15, weight: 500, color: p.mutedText, align: "center" });
      drawLine(ctx, words.slice(2).join(" "), pts[0].x, axisY + 9, { size: 15, weight: 500, color: p.mutedText, align: "center" });
    }
  } else {
    drawLine(ctx, truncateByWord(d.guest.name, measure, { size: 17, weight: 600 }, labelBudget), pts[0].x, axisY, {
      size: 17,
      weight: 600,
      color: p.ink,
      align: "center",
    });
  }
  priors.forEach((show, i) => {
    const label = truncateByWord(show.name, measure, { size: 16, weight: 500 }, labelBudget);
    drawLine(ctx, label, pts[i + 1].x, axisY, { size: 16, weight: 500, color: p.mutedText, align: "center" });
  });

  // The next chair: the target plate, larger, gold "?" badge on its corner.
  const target = pts[count - 1];
  const T = compact ? 100 : 112;
  drawShowPlate(ctx, p, img.show, d.podcast.name, target.x - T / 2, target.y - T / 2, T);
  const bx = target.x + T / 2 + 2;
  const by = target.y - T / 2 - 2;
  ctx.beginPath();
  ctx.arc(bx, by, 20, 0, Math.PI * 2);
  ctx.fillStyle = GOLD_FILL;
  ctx.fill();
  drawLine(ctx, "?", bx, by + 8, { size: 23, weight: 700, color: p.onGold, align: "center" });
  // The target's name sits under its plate, centred in the FREE span right of
  // the last prior plate — a centred-on-the-plate label runs into that plate's
  // column whenever the final hop is shallow (the 3-prior case).
  const lastPriorRight = pts[count - 2].x + PLATE / 2;
  const labelLeft = Math.max(target.x - 150, lastPriorRight + 14);
  const labelRight = W - 44;
  const labelCx = (labelLeft + labelRight) / 2;
  // By WORD, like the axis (J2): "Comprehensible Russian", never
  // "Comprehensible Russ…" — the sub above spells the show out in full.
  const name = truncateByWord(d.podcast.name, measure, { size: 20, weight: 600 }, labelRight - labelLeft);
  drawLine(ctx, name, labelCx, target.y + T / 2 + 40, { size: 20, weight: 600, color: p.accentStrong, align: "center" });
  drawLine(ctx, JOURNEY_NEXT_LABEL, labelCx, target.y + T / 2 + 66, { size: 17, weight: 500, color: p.mutedText, align: "center" });

  drawFooter(ctx, p, CTA_VOTE, d.cta);
}
