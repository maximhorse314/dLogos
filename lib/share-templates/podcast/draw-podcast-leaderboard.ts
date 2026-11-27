/**
 * PODCAST LEADERBOARD, 2026-10 redesign (podcast-top-3-guests template).
 *
 * Left: "Most requested guests", "Ranked by fan votes", then the show's plate
 * with its name and "{votes} votes · {n} guests". Right: up to three ranked
 * rows (rank in gold, the guest's gold ring, the name, the count and its
 * unit), hairlines between. The share link bottom-right, no CTA button.
 *
 * The count column is measured per row and the NAME is what gives way: it
 * shrinks 26 to 20 before it is ever ellipsized, the count never is. Offered
 * only with three rows (`availability.ts`); fewer still draw, centred.
 */

import type { CandidatePalette } from "../shared/palette";
import type { PodcastCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { formatCount, leaderboardTitle, plural, pluralWord } from "../shared/copy";
import {
  EDGE,
  H,
  W,
  centredBaseline,
  centredTop,
  drawGround,
  drawLogo,
  drawMark,
  drawShareLink,
  fitLine,
  fitSpans,
  inkFor,
  lineBaseline,
  paintCountUnit,
  paintSpans,
  paintText,
  personSpec,
  showSpec,
  textWidth,
  type Span,
} from "../shared/draw-redesign";

const LEFT = 96;
const LEFT_W = 420;
const LIST_X = 560;
const LIST_W = W - EDGE - LIST_X;
const ROW_H = 108;
const FACE = 72;
const COUNT = { size: 34, weight: 540 };

export function drawPodcastLeaderboard(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const top = 96;
  const bottom = H - 72;

  // Left column: the title on two lines (the template breaks after "requested"), the subtitle, the show row.
  const title = leaderboardTitle();
  const split = title.lastIndexOf(" ");
  const titleRows = split > 0 ? [title.slice(0, split), title.slice(split + 1)] : [title];
  const PLATE = 96;
  const leftH = titleRows.length * 52 * 1.1 + 14 + 22 * 1.35 + 44 + PLATE;
  let y = centredTop(top, bottom, leftH);
  titleRows.forEach((row) => {
    paintText(ctx, row, LEFT, lineBaseline(ctx, y, 52, 460, 1.1), { size: 52, weight: 460, color: ink.ink, letterSpacing: -0.02 * 52 });
    y += 52 * 1.1;
  });
  y += 14;
  paintText(ctx, "Ranked by fan votes", LEFT, lineBaseline(ctx, y, 22, 400, 1.35), { size: 22, weight: 400, color: ink.muted });
  y += 22 * 1.35 + 44;

  drawMark(ctx, ink, "show", img.show, d.podcast.name, LEFT, y, showSpec(ink, PLATE, 3.5, 3, 24, { blur: 36, y: 16 }));
  const textX = LEFT + PLATE + 20;
  const textW = LEFT_W - PLATE - 20;
  const facts: string[] = [];
  if (d.votesTotal !== null) facts.push(plural(d.votesTotal, "vote"));
  if (d.nominationsCount !== null) facts.push(plural(d.nominationsCount, "guest"));
  const nameLine = fitLine(ctx, d.podcast.name, textW, 22, 460, 16);
  const blockH = 22 * 1.25 + (facts.length ? 6 + 18 * 1.3 : 0);
  const textTop = y + (PLATE - blockH) / 2;
  paintText(ctx, nameLine.text, textX, lineBaseline(ctx, textTop, nameLine.size, 460, 1.25), { size: nameLine.size, weight: 460, color: ink.violet });
  if (facts.length) {
    const sub = fitSpans(ctx, [{ text: facts.join(" · "), color: ink.muted }] as Span[], textW, { size: 18, weight: 400 }, 14);
    paintSpans(ctx, sub.spans, textX, lineBaseline(ctx, textTop + 22 * 1.25 + 6, sub.size, 400, 1.3), sub.size, 400);
  }

  // Right column: the ranked rows, centred in the box.
  const rows = d.topGuests.slice(0, 3);
  let rowTop = centredTop(top, bottom, rows.length * ROW_H);
  const face = personSpec(ink, FACE, 2.5, 2);
  rows.forEach((r, i) => {
    let x = LIST_X;
    paintText(ctx, String(i + 1), x, centredBaseline(ctx, rowTop, ROW_H, 30, 540), { size: 30, weight: 540, color: ink.gold });
    x += 28 + 24;
    drawMark(ctx, ink, "person", img.people?.[i] ?? null, r.guest.name, x, rowTop + (ROW_H - FACE) / 2, face);
    x += FACE + 24;

    const count = formatCount(r.votes);
    const unit = pluralWord(r.votes, "vote");
    const countW = textWidth(ctx, count, COUNT.size, COUNT.weight, -0.02 * COUNT.size) + 6 + textWidth(ctx, unit, 16, 400);
    const right = LIST_X + LIST_W;
    const baseline = centredBaseline(ctx, rowTop, ROW_H, COUNT.size, COUNT.weight);
    paintCountUnit(ctx, ink, count, unit, right - countW, baseline, {
      count: { ...COUNT, color: ink.ink, letterSpacing: -0.02 * COUNT.size },
      unitSize: 16,
      gap: 6,
    });

    const name = fitLine(ctx, r.guest.name, right - countW - 24 - x, 26, 460, 20, -0.01);
    paintText(ctx, name.text, x, centredBaseline(ctx, rowTop, ROW_H, name.size, 460), { size: name.size, weight: 460, color: ink.ink, letterSpacing: -0.01 * name.size });

    if (i < rows.length - 1) {
      ctx.save();
      ctx.fillStyle = ink.dark ? "rgba(255, 255, 255, 0.08)" : ink.hairline;
      ctx.fillRect(LIST_X, rowTop + ROW_H - 1, LIST_W, 1);
      ctx.restore();
    }
    rowTop += ROW_H;
  });

  if (rows.length === 0) {
    paintText(ctx, "No guests nominated yet", LIST_X, centredBaseline(ctx, centredTop(top, bottom, ROW_H), ROW_H, 26, 460), { size: 26, weight: 460, color: ink.muted });
  }

  drawShareLink(ctx, ink, d.cta);
}
