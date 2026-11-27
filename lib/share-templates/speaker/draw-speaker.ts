/**
 * SPEAKER DEFAULT, 2026-10 redesign (speaker-default template; backs sd.jpg).
 *
 * A centred stack: the speaker's gold ring, "Fans want {speaker}" /
 * "on {n} shows", then a row of up to three show plates beside "{votes} votes
 * so far · {show} leads". The share link bottom-right, no CTA button.
 *
 * The counts follow the null-not-zero rule the old card kept: a count of one
 * is a name ("on {show}"), an unknown or empty board asks the page's own
 * question ("Where do fans want {speaker}?") rather than claim a number, and
 * any part of the facts line that is unknown is left out.
 */

import type { CandidatePalette } from "../shared/palette";
import type { SpeakerCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment } from "../shared/copy";
import { formatCount, plural, pluralWord } from "../shared/copy";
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
  fitBlock,
  fitRows,
  fitSpans,
  inkFor,
  paintBlock,
  paintSpans,
  personSpec,
  showSpec,
  type Block,
  type Ink,
  type Span,
} from "../shared/draw-redesign";

const HEADLINE: Block = { size: 52, weight: 460, lineHeight: 1.1, em: -0.02 };
const MAX_W = W - 2 * (EDGE + 32);
const MARK = 152;
const TILE = 48;
const TILE_GAP = 8;
const FACTS = 22;

export function speakerDefaultRows(d: SpeakerCardData): CopySegment[][] {
  const name: CopySegment = { text: d.speaker.name, tone: "person" };
  if (d.showsCount === 1 && d.topShows.length >= 1) {
    return [[{ text: "Fans want ", tone: "ink" }, name], [{ text: "on ", tone: "ink" }, { text: d.topShows[0].show.name, tone: "show" }]];
  }
  if (d.showsCount !== null && d.showsCount > 1) {
    return [[{ text: "Fans want ", tone: "ink" }, name], [{ text: `on ${plural(d.showsCount, "show")}`, tone: "ink" }]];
  }
  return [[{ text: "Where do fans want ", tone: "ink" }, name, { text: "?", tone: "ink" }]];
}

/** "403 votes so far · {show} leads", each part only when known. With one show the headline already names it. */
function factsSpans(ink: Ink, d: SpeakerCardData): Span[] {
  const spans: Span[] = [];
  if (d.votesTotal !== null && d.votesTotal > 0) spans.push({ text: `${formatCount(d.votesTotal)} ${pluralWord(d.votesTotal, "vote")} so far`, color: ink.muted });
  if (d.topShows.length >= 2) {
    if (spans.length) spans.push({ text: " · ", color: ink.muted });
    spans.push({ text: d.topShows[0].show.name, color: ink.violet, weight: 460, name: true }, { text: " leads", color: ink.muted });
  }
  return spans;
}

export function drawSpeakerDefault(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const rows = speakerDefaultRows(d);
  // The template's rows, each on one line down to 40px; when a long name will
  // not fit a row even then, the sentence wraps as one balanced block instead (up to 3 lines),
  // which keeps it readable rather than shrinking it to fine print.
  let head = fitRows(ctx, rows, MAX_W, HEADLINE, 32);
  let lines = head.rows.flat();
  if (head.block.size < 40) {
    const block = fitBlock(ctx, rows.flatMap((r, i) => (i ? [{ text: " ", tone: "ink" as const }, ...r] : r)), MAX_W, 3, HEADLINE, 32, true);
    head = { block: block.block, rows: [block.lines] };
    lines = block.lines;
  }
  const headH = lines.length * head.block.size * head.block.lineHeight;
  const shows = d.topShows.slice(0, 3);
  const facts = factsSpans(ink, d);
  const hasRow = shows.length > 0 || facts.length > 0;
  const colH = MARK + 40 + headH + (hasRow ? 28 + TILE : 0);
  let y = centredTop(84, H - 60, colH);

  drawMark(ctx, ink, "person", img.person, d.speaker.name, (W - MARK) / 2, y, personSpec(ink, MARK, 4.5, 3, { blur: 36, y: 16 }));
  y += MARK + 40;
  paintBlock(ctx, ink, lines, head.block, (W - MAX_W) / 2, y, MAX_W, "center");
  y += headH + 28;
  if (!hasRow) {
    drawShareLink(ctx, ink, d.cta);
    return;
  }

  // The row: plates, 16px, the facts line; centred as one, the line fitted to what the plates leave.
  const tilesW = shows.length ? shows.length * TILE + (shows.length - 1) * TILE_GAP : 0;
  const gap = shows.length && facts.length ? 16 : 0;
  const line = facts.length ? fitSpans(ctx, facts, MAX_W - tilesW - gap, { size: FACTS, weight: 400 }, 16) : null;
  const rowW = tilesW + gap + (line?.width ?? 0);
  let x = (W - rowW) / 2;
  const spec = showSpec(ink, TILE, 2, 2, 13);
  shows.forEach((s, i) => {
    drawMark(ctx, ink, "show", img.shows?.[i] ?? null, s.show.name, x + i * (TILE + TILE_GAP), y, spec);
  });
  x += tilesW + gap;
  if (line) paintSpans(ctx, line.spans, x, centredBaseline(ctx, y, TILE, line.size, 400), line.size, 400);

  drawShareLink(ctx, ink, d.cta);
}
