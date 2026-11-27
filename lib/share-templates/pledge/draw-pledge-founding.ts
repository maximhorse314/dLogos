/**
 * THE FOUNDING ASK, 2026-10 redesign (nomination-founding-pledge template):
 * the pair centred over "Be the first to pledge" and "Open the fund that
 * brings {guest} to {podcast}". No figures at all, so nothing on it can be
 * wrong; no CTA button; the share link bottom-right. The design names no
 * beneficiary, so the card no longer draws one.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationPledgeFoundingData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { FOUNDING_CARD_HEADLINE, FOUNDING_CARD_LEAD } from "./pledgeCopy";
import {
  EDGE,
  W,
  drawGround,
  drawLogo,
  drawPairStack,
  drawShareLink,
  fitSpans,
  inkFor,
  lineBaseline,
  paintSpans,
  pairSpans,
} from "../shared/draw-redesign";

const HEAD = { size: 52, weight: 460 };
const SUB = { size: 24, weight: 400 };
const MAX_W = W - 2 * (EDGE + 32);

export function drawPledgeFoundingCard(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationPledgeFoundingData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const head = fitSpans(ctx, [{ text: FOUNDING_CARD_HEADLINE, color: ink.ink }], MAX_W, { ...HEAD, letterSpacing: (s) => -0.02 * s }, 32);
  const sub = fitSpans(ctx, pairSpans(ink, `${FOUNDING_CARD_LEAD} `, d.guest.name, " to ", d.podcast.name, 460), MAX_W, SUB, 18);
  const headH = head.size * 1.1;
  const subH = sub.size * 1.4;
  const top = drawPairStack(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, headH + 14 + subH);

  paintSpans(ctx, head.spans, W / 2, lineBaseline(ctx, top, head.size, HEAD.weight, 1.1), head.size, HEAD.weight, { align: "center", letterSpacing: -0.02 * head.size });
  paintSpans(ctx, sub.spans, W / 2, lineBaseline(ctx, top + headH + 14, sub.size, SUB.weight, 1.4), sub.size, SUB.weight, { align: "center" });

  drawShareLink(ctx, ink, d.cta);
}
