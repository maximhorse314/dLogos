/**
 * Canvas Share — the backer card's browser half: load the fonts and the three
 * images the draw wants, then draw.
 *
 * IT DOES NOT UPLOAD, AND THAT IS THE DIFFERENCE FROM `render-boosted`. Its
 * caller there writes the finished canvas into the Supabase `seo-images` bucket
 * so a booster's `?t=boost-{code}` link unfurls server-side, which is right for
 * a card minted against a real nomination the booster has already paid into.
 * This renderer's caller is a share step drawing a preview for the fan in front
 * of it, so the result stays a data URL in the tab. Anything that wants the
 * stored variant should call the `ensure*` helpers in `generate.ts` deliberately
 * rather than getting storage as a side effect of drawing.
 *
 * EVERY IMAGE LOAD IS ALLOWED TO FAIL. A cold proxy, a dead pbs.twimg URL and a
 * missing wordmark are all ordinary, and the draw degrades on each: no avatar,
 * no artwork, no lockup. A card missing a photograph is worth more than a
 * rejected promise the step has to render an error for.
 */

import { ensureShareFonts } from "../../../../lib/share-templates/shared/fonts";
import { loadImageCORS } from "../../../../lib/share-templates/shared/loadImage";
import { drawBackerCard, type BackerCardData } from "../../../../lib/share-templates/boost/draw-backer-card";

const DLOGOS_WORDMARK = "/dLogos_full_text_white.png";

export interface BackerCardInput extends BackerCardData {
  guestImageUrl?: string;
  podcastImageUrl?: string;
}

export async function renderBackerCard(
  canvas: HTMLCanvasElement,
  input: BackerCardInput
): Promise<void> {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  await ensureShareFonts();
  const [guest, podcast, logo] = await Promise.all([
    input.guestImageUrl ? loadImageCORS(input.guestImageUrl).catch(() => null) : Promise.resolve(null),
    input.podcastImageUrl ? loadImageCORS(input.podcastImageUrl).catch(() => null) : Promise.resolve(null),
    loadImageCORS(DLOGOS_WORDMARK).catch(() => null),
  ]);

  drawBackerCard(
    ctx,
    {
      kind: input.kind,
      guestName: input.guestName,
      podcastName: input.podcastName,
      amountLabel: input.amountLabel,
      backerName: input.backerName,
    },
    { guest, podcast, logo }
  );
}
