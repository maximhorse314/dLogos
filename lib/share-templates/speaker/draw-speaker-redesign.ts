/**
 * The speaker print families redrawn to the 2026-10 designs: tally-centred
 * (speaker-tally-centred template), rooms (speaker-rooms) and the duel
 * (speaker-head-to-head). They moved out of draw-speaker-print.ts, which keeps
 * the families the designer did not redraw (tally, crowd, plinth) on the old
 * register. Same data, same availability rules; the share link bottom-right,
 * no CTA button.
 */

import type { CandidatePalette } from "../shared/palette";
import type { SpeakerCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { formatCount, plural, pluralWord } from "../shared/copy";
import {
  EDGE,
  H,
  W,
  centredTop,
  drawGround,
  drawLogo,
  drawMark,
  drawShareLink,
  fitLine,
  fitNumeral,
  fitSpans,
  inkFor,
  lineBaseline,
  paintCountUnit,
  paintNumeral,
  paintSpans,
  paintText,
  personSpec,
  showSpec,
  type NumeralSpec,
  type Span,
} from "../shared/draw-redesign";

const MAX_W = W - 2 * (EDGE + 32);
const HEAD = { size: 52, weight: 460, letterSpacing: (s: number) => -0.02 * s };

/** The headline the rooms and duel cards set at the top of their box (104), centred. */
function paintTopHeadline(ctx: CanvasRenderingContext2D, spans: Span[]): number {
  const fit = fitSpans(ctx, spans, MAX_W, HEAD, 32);
  paintSpans(ctx, fit.spans, W / 2, lineBaseline(ctx, 104, fit.size, 460, 1.1), fit.size, 460, { align: "center", letterSpacing: -0.02 * fit.size });
  return 104 + fit.size * 1.1;
}

// ─── Tally, centred ──────────────────────────────────────────────────────

const TALLY: NumeralSpec = { size: 184, weight: 540, em: -0.05, shadow: 6 };
const TALLY_LH = 0.8;

export function drawSpeakerTallyCentred(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const MARK = 152;
  const total = d.votesTotal ?? 0;
  const numeral = formatCount(total);
  const n = fitNumeral(ctx, numeral, TALLY, MAX_W, 96);
  const across = d.showsCount !== null && d.showsCount >= 1 ? ` across ${plural(d.showsCount, "show")}` : "";
  const line = fitSpans(
    ctx,
    [{ text: `${pluralWord(total, "vote")} for `, color: ink.ink }, { text: d.speaker.name, color: ink.gold, name: true }, ...(across ? [{ text: across, color: ink.ink }] : [])],
    MAX_W,
    { size: 32, weight: 460, letterSpacing: (s) => -0.015 * s },
    20,
  );
  const colH = MARK + 36 + n.size * TALLY_LH + 28 + line.size * 1.25;
  let y = centredTop(84, H - 60, colH);
  drawMark(ctx, ink, "person", img.person, d.speaker.name, (W - MARK) / 2, y, personSpec(ink, MARK, 4.5, 3, { blur: 36, y: 16 }));
  y += MARK + 36;
  paintNumeral(ctx, ink, numeral, W / 2, lineBaseline(ctx, y, n.size, n.weight, TALLY_LH), n, "center");
  y += n.size * TALLY_LH + 28;
  paintSpans(ctx, line.spans, W / 2, lineBaseline(ctx, y, line.size, 460, 1.25), line.size, 460, { align: "center", letterSpacing: -0.015 * line.size });

  drawShareLink(ctx, ink, d.cta);
}

// ─── Rooms ───────────────────────────────────────────────────────────────

export function drawSpeakerRooms(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const headBottom = paintTopHeadline(ctx, [
    { text: "Where fans want ", color: ink.ink },
    { text: d.speaker.name, color: ink.gold, name: true },
    { text: " next", color: ink.ink },
  ]);

  // Up to three columns of 272, 24 apart, centred in what the headline leaves above the box's bottom (H - 72).
  const COL = 272;
  const PLATE = 144;
  const shows = d.topShows.slice(0, 3);
  const colH = PLATE + 20 + 21 * 1.25 + 8 + 18 * 1.2;
  const top = centredTop(headBottom, H - 72, colH);
  const rowW = shows.length * COL + Math.max(0, shows.length - 1) * 24;
  const spec = showSpec(ink, PLATE, 4.5, 3, 31, { blur: 36, y: 16 });
  shows.forEach((s, i) => {
    const cx = (W - rowW) / 2 + i * (COL + 24) + COL / 2;
    drawMark(ctx, ink, "show", img.shows?.[i] ?? null, s.show.name, cx - PLATE / 2, top, spec);
    const nameTop = top + PLATE + 20;
    const name = fitLine(ctx, s.show.name, COL, 21, 460, 16);
    paintText(ctx, name.text, cx, lineBaseline(ctx, nameTop, name.size, 460, 1.25), { size: name.size, weight: 460, color: ink.ink, align: "center" });
    paintText(ctx, plural(s.votes, "vote"), cx, lineBaseline(ctx, nameTop + 21 * 1.25 + 8, 18, 400, 1.2), { size: 18, weight: 400, color: ink.muted, align: "center" });
  });

  drawShareLink(ctx, ink, d.cta);
}

// ─── Duel (head to head) ─────────────────────────────────────────────────

/**
 * "{speaker}'s next mic: you decide", the leader's plate on the left with its
 * count in gold, the speaker between, the runner-up on the right with its
 * count in ink: the template's three-column grid (260 / 160 / 260, 48 apart).
 * `availability.ts` offers it only with two known shows.
 */
export function drawSpeakerDuel(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerCardData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const headBottom = paintTopHeadline(ctx, [
    { text: d.speaker.name, color: ink.gold, name: true },
    { text: "’s next mic: you decide", color: ink.ink },
  ]);

  const [first, second] = d.topShows;
  if (!first || !second) {
    drawShareLink(ctx, ink, d.cta);
    return;
  }

  const PLATE = 152;
  const MARK = 160;
  const COL = 260;
  const colH = PLATE + 18 + 20 * 1.25 + 8 + 48;
  const top = centredTop(headBottom, H - 72, colH);
  const mid = top + colH / 2;
  const gridLeft = (W - (COL * 2 + MARK + 96)) / 2;
  const centres = [gridLeft + COL / 2, W / 2, gridLeft + COL + 48 + MARK + 48 + COL / 2];

  drawMark(ctx, ink, "person", img.person, d.speaker.name, W / 2 - MARK / 2, mid - MARK / 2, personSpec(ink, MARK, 4.5, 3, { blur: 40, y: 18 }));

  const spec = showSpec(ink, PLATE, 4.5, 3, 31, { blur: 36, y: 16 });
  [first, second].forEach((s, i) => {
    const cx = centres[i * 2];
    drawMark(ctx, ink, "show", img.shows?.[i] ?? null, s.show.name, cx - PLATE / 2, top, spec);
    const nameTop = top + PLATE + 18;
    const name = fitLine(ctx, s.show.name, COL, 20, 460, 15);
    paintText(ctx, name.text, cx, lineBaseline(ctx, nameTop, name.size, 460, 1.25), { size: name.size, weight: 460, color: ink.ink, align: "center" });
    const countTop = nameTop + 20 * 1.25 + 8;
    const count = formatCount(s.votes);
    const n = fitLine(ctx, count, COL - 60, 48, 540, 28, -0.03);
    paintCountUnit(ctx, ink, count, pluralWord(s.votes, "vote"), cx, lineBaseline(ctx, countTop, n.size, 540, 1), {
      count: { size: n.size, weight: 540, color: i === 0 ? ink.gold : ink.ink, letterSpacing: -0.03 * n.size },
      unitSize: 18,
      gap: 8,
      center: true,
    });
  });

  drawShareLink(ctx, ink, d.cta);
}
