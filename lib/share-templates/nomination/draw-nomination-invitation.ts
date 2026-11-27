/**
 * PUBLIC INVITATION, 2026-10 redesign (nomination-invitation template): the
 * ask-card for a pairing, no counts. The pair centred over "Your vote gets
 * {guest} closer to / {podcast}", the share link bottom-right, no CTA button.
 */

import type { CandidatePalette } from "../shared/palette";
import type { NominationInvitationData } from "../shared/types";
import type { CandidateImages } from "../shared/images";
import type { CopySegment } from "../shared/copy";
import { W, EDGE, drawGround, drawLogo, drawPairStack, drawShareLink, fitRows, inkFor, paintRows, rowsHeight, type Block } from "../shared/draw-redesign";

export const INVITATION_LEAD = "Your vote gets";
export const INVITATION_CLOSER = "closer to";

const HEADLINE: Block = { size: 52, weight: 460, lineHeight: 1.1, em: -0.02 };
const ROW_GAP = 4;
/** The headline's measure: the content box less a small gutter, so a near-fit line never touches the frame. */
const MAX_W = W - 2 * (EDGE + 32);

export function invitationRows(d: NominationInvitationData): CopySegment[][] {
  return [
    [
      { text: `${INVITATION_LEAD} `, tone: "ink" },
      { text: d.guest.name, tone: "person" },
      { text: ` ${INVITATION_CLOSER}`, tone: "ink" },
    ],
    [{ text: d.podcast.name, tone: "show" }],
  ];
}

export function drawNominationInvitation(ctx: CanvasRenderingContext2D, p: CandidatePalette, d: NominationInvitationData, img: CandidateImages): void {
  const ink = inkFor(p);
  drawGround(ctx, ink, img, { pool: true });
  drawLogo(ctx, img);
  const fit = fitRows(ctx, invitationRows(d), MAX_W, HEADLINE, 32);
  const top = drawPairStack(ctx, ink, img, { guest: d.guest.name, podcast: d.podcast.name }, rowsHeight(fit, ROW_GAP));
  paintRows(ctx, ink, fit, MAX_W, top, ROW_GAP);
  drawShareLink(ctx, ink, d.cta);
}
