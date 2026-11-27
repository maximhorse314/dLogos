/**
 * NOMINATION CATALYST, 2026-10 redesign (nomination-catalyst template): the
 * catalyst's portrait large on the left; "Now backing this campaign", their
 * name, their descriptor (the sanitized X bio) and the nomination pair with
 * "{guest} on {podcast}" in a column beside it. The share link bottom-right,
 * no CTA button.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationCatalystData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import { CATALYST_EYEBROW, sanitizeDescriptor } from "../shared/copy";
import {
  EDGE,
  W,
  H,
  centredBaseline,
  drawGround,
  drawLogo,
  drawMark,
  drawPairRow,
  drawShareLink,
  fitSpans,
  inkFor,
  lineBaseline,
  paintBlock,
  paintSpans,
  paintText,
  pairSpans,
  pairWidth,
  wrapBlock,
  type Block,
  type PairSpec,
} from "../shared/draw-redesign";

const PORTRAIT = 240;
const COL_X = 96 + PORTRAIT + 56;
const COL_W = W - EDGE - COL_X;
const PAIR: PairSpec = { size: 76, ring: 3, spacer: 2, radii: [20, 17, 15], gap: 24, arrow: 34 };
const BIO: Block = { size: 25, weight: 400, lineHeight: 1.42 };

export function drawNominationCatalyst(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationCatalystData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);
  drawShareLink(ctx, ink, d.cta);
  if (!d.catalyst) return;

  const top = 96;
  const bottom = H - 72;
  const mid = (top + bottom) / 2;

  drawMark(ctx, ink, "person", img.catalyst, d.catalyst.name, 96, mid - PORTRAIT / 2, {
    size: PORTRAIT,
    ring: 4.5,
    spacer: 3,
    shadow: { color: ink.dark ? "rgba(0, 0, 0, 0.35)" : ink.markShadow, blur: 36, y: 16 },
  });

  const name = fitSpans(ctx, [{ text: d.catalyst.name, color: ink.ink, name: true }], COL_W, { size: 60, weight: 460, letterSpacing: (s) => -0.02 * s }, 36);
  const descriptor = sanitizeDescriptor(d.descriptor);
  const bio = descriptor ? wrapBlock(ctx, [{ text: descriptor, tone: "muted" }], Math.min(680, COL_W), 2, BIO) : null;
  const bioH = bio ? 14 + bio.lines.length * BIO.size * BIO.lineHeight : 0;
  const nameH = name.size * 1.1;
  const colH = 17 + 18 + nameH + bioH + 32 + PAIR.size;
  let y = mid - colH / 2;

  paintText(ctx, CATALYST_EYEBROW.toUpperCase(), COL_X, lineBaseline(ctx, y, 17, 460, 1), { size: 17, weight: 460, color: ink.gold, letterSpacing: 17 * 0.14 });
  y += 17 + 18;
  paintSpans(ctx, name.spans, COL_X, lineBaseline(ctx, y, name.size, 460, 1.1), name.size, 460, { letterSpacing: -0.02 * name.size });
  y += nameH;
  if (bio) {
    paintBlock(ctx, ink, bio.lines, BIO, COL_X, y + 14, Math.min(680, COL_W));
    y += bioH;
  }
  y += 32;

  drawPairRow(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, COL_X, y, PAIR);
  const textX = COL_X + pairWidth(PAIR) + 24 + 10;
  const pair = fitSpans(ctx, pairSpans(ink, "", d.guest.name, " on ", d.podcast.name, 460), COL_X + COL_W - textX, { size: 23, weight: 400 }, 16);
  paintSpans(ctx, pair.spans, textX, centredBaseline(ctx, y, PAIR.size, pair.size, 400), pair.size, 400);
}
