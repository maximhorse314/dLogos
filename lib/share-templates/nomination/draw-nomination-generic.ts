/**
 * NOMINATION GENERIC, 2026-10 redesign (nomination-generic-composer template):
 * the composer's freeform card. The pair centred over the headline and the
 * body, both rendered VERBATIM (trimmed; a canvas wraps newlines away) and
 * balanced the way the template's text-wrap: balance sets them. The share
 * link bottom-right, no CTA button.
 *
 * The template's headline reads "The conversation {count} fans keep asking
 * for", but the composer card carries no count: the composer's own headline
 * is the text. With no headline the card falls back to the template's wording
 * without the count (and, with no body either, the template's own body line),
 * so it can never render blank.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationGenericData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment } from "../shared/copy";
import { W, drawGround, drawLogo, drawPairStack, drawShareLink, fitBlock, inkFor, paintBlock, type Block } from "../shared/draw-redesign";

export const GENERIC_FALLBACK_HEADLINE = "The conversation fans keep asking for";
export const GENERIC_FALLBACK_BODY = "Every vote is public and counted, one per fan. Add yours and move it up the board.";

const HEADLINE: Block = { size: 52, weight: 460, lineHeight: 1.1, em: -0.02 };
const BODY: Block = { size: 24, weight: 400, lineHeight: 1.4 };
const HEAD_W = 920;
const BODY_W = 900;
const GAP = 16;

export function drawNominationGeneric(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationGenericData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);

  const headline = d.headline.trim();
  const body = d.body?.trim() || (headline ? "" : GENERIC_FALLBACK_BODY);
  const headSegs: CopySegment[] = [{ text: headline || GENERIC_FALLBACK_HEADLINE, tone: "ink" }];
  const head = fitBlock(ctx, headSegs, HEAD_W, 3, HEADLINE, 36, true);
  const bodyFit = body ? fitBlock(ctx, [{ text: body, tone: "muted" }], BODY_W, 2, BODY, 20, true) : null;
  const headH = head.lines.length * head.block.size * head.block.lineHeight;
  const bodyH = bodyFit ? GAP + bodyFit.lines.length * bodyFit.block.size * bodyFit.block.lineHeight : 0;

  const top = drawPairStack(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, headH + bodyH);
  paintBlock(ctx, ink, head.lines, head.block, (W - HEAD_W) / 2, top, HEAD_W, "center");
  if (bodyFit) paintBlock(ctx, ink, bodyFit.lines, bodyFit.block, (W - BODY_W) / 2, top + headH + GAP, BODY_W, "center");

  drawShareLink(ctx, ink, d.cta);
}
