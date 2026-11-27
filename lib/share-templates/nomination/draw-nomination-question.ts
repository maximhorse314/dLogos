/**
 * NOMINATION TOP QUESTION, 2026-10 redesign (nomination-question template).
 * A "Fan question" eyebrow, the most-upvoted question verbatim in quote
 * marks, "{N} fans want this asked" under it, the mini pair top-right, "For
 * {guest} on {podcast}" and the share link along the bottom. No CTA button.
 * The design draws no asker mark, so the asker is not drawn.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationQuestionData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { questionWantLine, quoted } from "../shared/copy";
import {
  EDGE,
  W,
  H,
  drawFootLine,
  drawGround,
  drawLogo,
  drawPairRow,
  drawShareLink,
  fitBlock,
  inkFor,
  lineBaseline,
  paintBlock,
  paintText,
  pairSpans,
  pairWidth,
  type Block,
  type PairSpec,
} from "../shared/draw-redesign";

const PAIR: PairSpec = { size: 92, ring: 3, spacer: 2, radii: [22, 19, 17], gap: 28, arrow: 36 };
const QUESTION: Block = { size: 42, weight: 400, lineHeight: 1.22, em: -0.015 };
const EYEBROW = "Fan question";

export function drawNominationQuestion(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationQuestionData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);
  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, W - EDGE - pairWidth(PAIR), 36, PAIR);

  const maxW = Math.min(1020, W - EDGE * 2);
  const fit = fitBlock(ctx, [{ text: quoted(d.question ?? ""), tone: "ink" }], maxW, 4, QUESTION, 30);
  const want = questionWantLine(d.wantCount);
  const qH = fit.lines.length * fit.block.size * fit.block.lineHeight;
  const colH = 16 + 22 + qH + (want ? 22 + 26 : 0);
  const top = 136;
  const bottom = H - 100;
  const y = top + Math.max(0, (bottom - top - colH) / 2);

  paintText(ctx, EYEBROW.toUpperCase(), EDGE, lineBaseline(ctx, y, 16, 460, 1), { size: 16, weight: 460, color: ink.gold, letterSpacing: 16 * 0.14 });
  paintBlock(ctx, ink, fit.lines, fit.block, EDGE, y + 16 + 22, maxW);
  if (want) paintText(ctx, want, EDGE, lineBaseline(ctx, y + 16 + 22 + qH + 22, 20, 400, 1.3), { size: 20, weight: 400, color: ink.muted });

  const linkW = drawShareLink(ctx, ink, d.cta);
  drawFootLine(ctx, pairSpans(ink, "For ", d.guest.name, " on ", d.podcast.name, 460), linkW);
}
