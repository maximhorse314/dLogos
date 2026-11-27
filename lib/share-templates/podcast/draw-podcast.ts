/**
 * PODCAST DEFAULT, 2026-10 redesign (podcast-default template; backs pd.jpg).
 *
 * The show's violet plate large on the left, "Who do you want on" /
 * "{podcast}?" beside it, then "{votes} votes across {n} guests". The share
 * link bottom-right, no CTA button.
 *
 * "Guests" is `nominationsCount` (distinct guests nominated on the show).
 * Unknown parts of the facts line are left out (null-not-zero), and a known
 * empty board prints no facts line at all.
 */

import type { CandidatePalette } from "../shared/palette";
import type { PodcastCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment } from "../shared/copy";
import { formatCount, plural, pluralWord } from "../shared/copy";
import {
  H,
  W,
  EDGE,
  centredTop,
  drawGround,
  drawLogo,
  drawMark,
  drawShareLink,
  fitRows,
  fitSpans,
  inkFor,
  lineBaseline,
  paintBlock,
  paintSpans,
  rowsHeight,
  showSpec,
  type Block,
  type Ink,
  type Span,
} from "../shared/draw-redesign";

const HEADLINE: Block = { size: 52, weight: 460, lineHeight: 1.1, em: -0.02 };
const PLATE = 232;
const LEFT = 96;
const COL_X = LEFT + PLATE + 56;
const COL_W = W - EDGE - COL_X;

export function podcastDefaultRows(d: PodcastCardData): CopySegment[][] {
  return [[{ text: "Who do you want on", tone: "ink" }], [{ text: d.podcast.name, tone: "show" }, { text: "?", tone: "ink" }]];
}

/** "3,107 votes across 218 guests", each part only when known; a known empty board prints nothing. */
function factsSpans(ink: Ink, d: PodcastCardData): Span[] {
  if (d.nominationsCount === 0) return [];
  const spans: Span[] = [];
  if (d.votesTotal !== null) spans.push({ text: `${formatCount(d.votesTotal)} ${pluralWord(d.votesTotal, "vote")}`, color: ink.ink, weight: 460 });
  if (d.nominationsCount !== null) spans.push({ text: `${spans.length ? " across " : ""}${plural(d.nominationsCount, "guest")}${spans.length ? "" : " nominated"}`, color: ink.muted });
  return spans;
}

export function drawPodcastDefault(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: PodcastCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  // The content box is 96..H-72 tall; plate and column both centre in it.
  const top = 96;
  const bottom = H - 72;
  drawMark(ctx, ink, "show", img.show, d.podcast.name, LEFT, centredTop(top, bottom, PLATE), showSpec(ink, PLATE, 4.5, 3, 38, { blur: 48, y: 24 }));

  // Two rows, each on one line down to 40px; then the show's name may take two lines.
  const fit = fitRows(ctx, podcastDefaultRows(d), COL_W, HEADLINE, 30);
  const headH = rowsHeight(fit, 0);
  const facts = factsSpans(ink, d);
  const line = facts.length ? fitSpans(ctx, facts, COL_W, { size: 22, weight: 400 }, 16) : null;
  const colH = headH + (line ? 24 + line.size * 1.3 : 0);
  let y = centredTop(top, bottom, colH);
  // The column is left-aligned (paintRows centres on the card), so each row is painted here.
  let rowY = y;
  for (const lines of fit.rows) rowY += paintBlock(ctx, ink, lines, fit.block, COL_X, rowY, COL_W, "left");
  y += headH;
  if (line) paintSpans(ctx, line.spans, COL_X, lineBaseline(ctx, y + 24, line.size, 400, 1.3), line.size, 400);

  drawShareLink(ctx, ink, d.cta);
}
