/**
 * NOMINATION MILESTONE, 2026-10 redesign (nomination-milestone template).
 * Count-led: the real vote count as the hero numeral on the left with its
 * offset violet shadow, "votes for {guest}" and "on {podcast}" under it; the
 * pair large on the right over a soft violet glow. The share link
 * bottom-right, no CTA button. The hub only offers this card from the first
 * rung up (`availability.ts`); with no count the numeral is simply not drawn.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationCardData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { formatCount, pluralWord } from "../shared/copy";
import {
  EDGE,
  H,
  W,
  drawGlow,
  drawGround,
  drawLogo,
  drawPairRow,
  drawShareLink,
  fitSpans,
  inkFor,
  lineBaseline,
  paintSpans,
  paintText,
  pairWidth,
  textWidth,
  type PairSpec,
} from "../shared/draw-redesign";

const COL_W = 560;
const NUMERAL = { size: 196, weight: 540, lineHeight: 0.86, em: -0.045 };
const PAIR: PairSpec = { size: 184, ring: 4.5, spacer: 3, radii: [26, 21.5, 19], gap: 48, arrow: 48, shadow: { color: "rgba(0, 0, 0, 0.22)", blur: 40, y: 18 } };

export function drawNominationMilestone(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCardData, img: CandidateImages): void {
  const ink = inkFor(p, "cool");
  drawGround(ctx, ink, img);
  drawLogo(ctx, img);

  // Right: the pair over its glow, centred in the box 600..W-48 x 84..H-72.
  const top = 84;
  const bottom = H - 72;
  const rcx = (600 + W - EDGE) / 2;
  const rcy = (top + bottom) / 2;
  drawGlow(ctx, rcx, rcy, 480, ink.dark ? "rgba(123, 92, 250, 0.22)" : "rgba(123, 92, 250, 0.12)");
  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, rcx - pairWidth(PAIR) / 2, rcy - PAIR.size / 2, PAIR);

  // Left: numeral, "votes for {guest}", "on {podcast}", centred as a column.
  const votes = d.votes;
  const numeral = votes !== null ? formatCount(votes) : null;
  let nSize = NUMERAL.size;
  while (numeral && nSize > 96 && textWidth(ctx, numeral, nSize, NUMERAL.weight, NUMERAL.em * nSize) > COL_W - 8) nSize -= 4;
  const numeralH = numeral ? nSize * NUMERAL.lineHeight : 0;

  const lead = `${pluralWord(votes ?? 0, "vote")} for `;
  const line = fitSpans(ctx, [{ text: lead, color: ink.ink }, { text: d.guest.name, color: ink.gold, name: true }], COL_W, { size: 42, weight: 460, letterSpacing: (s) => -0.015 * s }, 28);
  const sub = fitSpans(ctx, [{ text: "on ", color: ink.muted }, { text: d.podcast.name, color: ink.violet, weight: 540, name: true }], COL_W, { size: 24, weight: 400 }, 18);
  const lineH = line.size * 1.15;
  const subH = sub.size * 1.35;
  const colH = (numeral ? numeralH - 6 + 16 : 0) + lineH + 8 + subH;
  let y = top + (bottom - top - colH) / 2;

  if (numeral) {
    y -= 6;
    const baseline = lineBaseline(ctx, y, nSize, NUMERAL.weight, NUMERAL.lineHeight);
    const ls = NUMERAL.em * nSize;
    paintText(ctx, numeral, EDGE + 5, baseline + 5, { size: nSize, weight: NUMERAL.weight, color: ink.numeralShadow, letterSpacing: ls });
    paintText(ctx, numeral, EDGE, baseline, { size: nSize, weight: NUMERAL.weight, color: ink.ink, letterSpacing: ls });
    y += numeralH + 16;
  }
  paintSpans(ctx, line.spans, EDGE, lineBaseline(ctx, y, line.size, 460, 1.15), line.size, 460, { letterSpacing: -0.015 * line.size });
  y += lineH + 8;
  paintSpans(ctx, sub.spans, EDGE, lineBaseline(ctx, y, sub.size, 400, 1.35), sub.size, 400);

  drawShareLink(ctx, ink, d.cta);
}
