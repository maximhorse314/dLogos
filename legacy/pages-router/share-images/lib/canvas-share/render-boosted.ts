/**
 * Canvas Share — Boosted guest card renderer (browser).
 *
 * Loads the guest/podcast images, dLogos wordmark, purple-glow background and
 * (optional) booster avatar, then draws the boost-led card. The result is keyed
 * by the booster's referral/invite code so each booster's shared link unfurls
 * to their own card: stored at share/guest/{slug}/{handle}/boost-{refCode}.jpg.
 */

import { backerShareParam } from "../../../../lib/canvas-share/backerShareParam";
import { ensureShareFonts } from "../../../../lib/share-templates/shared/fonts";
import { loadImageCORS } from "../../../../lib/share-templates/shared/loadImage";
import { drawBoostedCard, type BoostedCardData } from "./draw-boosted";

export { isBoostShareParam } from "../../../../lib/canvas-share/backerShareParam";

const DLOGOS_WORDMARK = "/dLogos_full_text_white.png";
const BOOST_BG = "/images/share/boosted_seo_bg_v1.jpg";

export interface BoostedCardInput extends BoostedCardData {
  guestImageUrl?: string;
  podcastImageUrl?: string;
  boosterAvatarUrl?: string;
}

/**
 * Storage + share param for a booster's card, keyed by their invite (referral)
 * code.
 *
 * A THIN SHIM over `backerShareParam`, which is where the vocabulary now lives:
 * that module imports nothing and is therefore safe to reach from
 * `getServerSideProps`, which is why the guest page had inlined a copy of the
 * regex rather than importing from this file. The signature is preserved so the
 * admin share preview is unchanged.
 *
 * An empty code yields `"boost-"`, which `isBoostShareParam` deliberately does
 * NOT match: a code-less card has no per-backer identity, and a param that fails
 * its own guard is better than one that quietly points every such fan at the
 * same storage object.
 */
export function boostShareParam(refCode: string): string {
  return backerShareParam("boost", refCode) ?? "boost-";
}

export async function renderGuestBoostedCard(
  canvas: HTMLCanvasElement,
  input: BoostedCardInput
): Promise<void> {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  await ensureShareFonts();
  const [background, guest, podcast, logo, boosterAvatar] = await Promise.all([
    loadImageCORS(BOOST_BG).catch(() => null),
    input.guestImageUrl ? loadImageCORS(input.guestImageUrl).catch(() => null) : Promise.resolve(null),
    input.podcastImageUrl ? loadImageCORS(input.podcastImageUrl).catch(() => null) : Promise.resolve(null),
    loadImageCORS(DLOGOS_WORDMARK).catch(() => null),
    input.boosterAvatarUrl ? loadImageCORS(input.boosterAvatarUrl).catch(() => null) : Promise.resolve(null),
  ]);

  drawBoostedCard(
    ctx,
    {
      guestName: input.guestName,
      podcastName: input.podcastName,
      boostAmountLabel: input.boostAmountLabel,
      boosterName: input.boosterName,
      boosterHandle: input.boosterHandle,
    },
    { background, guest, podcast, logo, boosterAvatar }
  );
}
