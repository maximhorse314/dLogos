/**
 * SPEAKER MOMENTUM, 2026-10 redesign (speaker-momentum template).
 *
 * A centred stack: the speaker's gold ring, the windowed delta as the hero
 * numeral ("+1,208") with its offset violet shadow, "votes for {speaker} in
 * the last {n} days", then up to three show plates each with its own windowed
 * count. The window printed is the one measured (`windowDays`), never the
 * template's sample. The share link bottom-right, no CTA button.
 *
 * An unmeasured window draws no numeral and says so; `availability.ts` keeps
 * that card (and one below the small-count floor) off the hub either way.
 */

import type { CandidatePalette } from "../shared/palette";
import type { SpeakerMomentumData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { formatCount, momentumHero, pluralWord, windowLabel } from "../shared/copy";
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
  fitNumeral,
  fitSpans,
  inkFor,
  lineBaseline,
  paintCountUnit,
  paintNumeral,
  paintSpans,
  personSpec,
  showSpec,
  textWidth,
  type NumeralSpec,
  type Span,
} from "../shared/draw-redesign";

const NUMERAL: NumeralSpec = { size: 152, weight: 540, em: -0.045, shadow: 5 };
const NUMERAL_LH = 0.82;
const MAX_W = W - 2 * (EDGE + 32);
const MARK = 104;
const TILE = 52;
const ITEM_GAP = 32;
const COUNT = { size: 22, weight: 540 };
const UNIT = 16;

export function drawSpeakerMomentum(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: SpeakerMomentumData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const hero = momentumHero(d);
  const n = hero ? fitNumeral(ctx, hero, NUMERAL, MAX_W, 88) : null;
  const numeralH = n ? n.size * NUMERAL_LH : 0;

  const name: Span = { text: d.speaker.name, color: ink.gold, weight: 460, name: true };
  const spans: Span[] = hero
    ? [{ text: `${pluralWord(d.votesInWindow ?? 0, "vote")} for `, color: ink.ink }, name, { text: ` ${windowLabel(d.windowDays)}`, color: ink.ink }]
    : [name, { text: `: not measured ${windowLabel(d.windowDays)}`, color: ink.muted }];
  const line = fitSpans(ctx, spans, MAX_W, { size: 30, weight: 400, letterSpacing: (s) => -0.01 * s }, 20);
  const lineH = line.size * 1.25;

  const rows = d.topShowsInWindow.slice(0, 3);
  const colH = MARK + (n ? 32 + numeralH : 0) + 24 + lineH + (rows.length ? 28 + TILE : 0);
  let y = centredTop(84, H - 60, colH);

  drawMark(ctx, ink, "person", img.person, d.speaker.name, (W - MARK) / 2, y, personSpec(ink, MARK, 3.5, 3, { blur: 36, y: 16 }));
  y += MARK;
  if (n && hero) {
    y += 32;
    paintNumeral(ctx, ink, hero, W / 2, lineBaseline(ctx, y, n.size, n.weight, NUMERAL_LH), n, "center");
    y += numeralH;
  }
  y += 24;
  paintSpans(ctx, line.spans, W / 2, lineBaseline(ctx, y, line.size, 400, 1.25), line.size, 400, { align: "center", letterSpacing: -0.01 * line.size });
  y += lineH + 28;

  if (rows.length) {
    // Each item: plate, 12px, the count and its unit on one baseline, centred on the plate.
    const widths = rows.map((r) => TILE + 12 + textWidth(ctx, formatCount(r.votes), COUNT.size, COUNT.weight) + 6 + textWidth(ctx, pluralWord(r.votes, "vote"), UNIT, 400));
    const total = widths.reduce((a, b) => a + b, 0) + ITEM_GAP * (rows.length - 1);
    let x = (W - total) / 2;
    const spec = showSpec(ink, TILE, 2, 2, 14);
    const baseline = centredBaseline(ctx, y, TILE, COUNT.size, COUNT.weight);
    rows.forEach((r, i) => {
      drawMark(ctx, ink, "show", img.shows?.[i] ?? null, r.show.name, x, y, spec);
      paintCountUnit(ctx, ink, formatCount(r.votes), pluralWord(r.votes, "vote"), x + TILE + 12, baseline, {
        count: { ...COUNT, color: ink.ink },
        unitSize: UNIT,
        gap: 6,
      });
      x += widths[i] + ITEM_GAP;
    });
  }

  drawShareLink(ctx, ink, d.cta);
}
