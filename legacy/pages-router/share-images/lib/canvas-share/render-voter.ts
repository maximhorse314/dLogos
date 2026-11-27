/**
 * Canvas Share — the voter card's browser half: load the fonts and the three
 * images the draw wants, then draw.
 *
 * IT DOES NOT UPLOAD, for the same reason `render-backer` does not. The `ensure*`
 * helpers in `generate.ts` write into the Supabase `seo-images` bucket; this
 * renderer's caller is the rally deck drawing a preview for the fan in front of
 * it, so the result stays a data URL in the tab. A voter card is also per-FAN
 * rather than per-nomination — every voter on a board has a different one — so
 * there is no deterministic path it could share anyway.
 *
 * EVERY IMAGE LOAD IS ALLOWED TO FAIL. A cold proxy, a dead pbs.twimg URL and a
 * missing background are all ordinary, and the draw degrades on each: initials
 * instead of a photograph, flat ink instead of the artwork. A card missing a
 * picture is worth more than a rejected promise the step has to render an error
 * for.
 */

import { ensureShareFonts } from "../../../../lib/share-templates/shared/fonts";
import { loadImageCORS } from "../../../../lib/share-templates/shared/loadImage";
import { drawVoterCard, type VoterCardData } from "../../../../lib/share-templates/nomination/draw-voter-card";

/** The authored ballot-box artwork, 1920x1080, drawn `center / cover`. */
export const VOTER_BG = "/images/share/voter_seo_bg_v1.jpg";

export interface VoterCardInput extends VoterCardData {
  speakerImageUrl?: string;
  podcastImageUrl?: string;
}

export async function renderVoterCard(
  canvas: HTMLCanvasElement,
  input: VoterCardInput
): Promise<void> {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  await ensureShareFonts();
  const [background, speaker, podcast] = await Promise.all([
    loadImageCORS(VOTER_BG).catch(() => null),
    input.speakerImageUrl ? loadImageCORS(input.speakerImageUrl).catch(() => null) : Promise.resolve(null),
    input.podcastImageUrl ? loadImageCORS(input.podcastImageUrl).catch(() => null) : Promise.resolve(null),
  ]);

  drawVoterCard(
    ctx,
    {
      voterNumber: input.voterNumber,
      speakerName: input.speakerName,
      podcastName: input.podcastName,
    },
    { background, speaker, podcast }
  );
}
