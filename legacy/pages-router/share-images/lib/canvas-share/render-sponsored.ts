/**
 * Canvas Share — Sponsored guest card ("Presented by") renderer.
 *
 * Client-side render of the sponsor-forward guest card (drawPresentedByTopCard):
 * loads the guest photo, podcast artwork, dLogos wordmark and each sponsor logo,
 * then draws the card. Used when a nomination has gold-tier sponsors (or in promo
 * mode) so the sponsored card becomes the default share template for the page.
 */

import { ensureShareFonts } from "../../../../lib/share-templates/shared/fonts";
import { loadImageCORS } from "../../../../lib/share-templates/shared/loadImage";
import { drawPresentedByTopCard, type SponsorBadge } from "./draw-sponsor";
import { tierOf } from "@/lib/nomination/sponsorTiers";
import type { NominationSponsor } from "@/services/nominations";

const DLOGOS_WORDMARK = "/dLogos_full_text_white.png";

/** Panel plates stay legible up to ~4 logos; cap to protect the layout. */
const MAX_SPONSORS = 4;

export interface SponsoredCardSponsor {
  name: string;
  logoUrl: string | null;
}

export interface SponsoredCardInput {
  guestName: string;
  podcastName: string;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  sponsors: SponsoredCardSponsor[];
}

/**
 * Example gold sponsors shown on the card in promo/pitch mode (?promo=1), when a
 * page has no real sponsors yet but wants to preview the sponsored treatment.
 */
export const EXAMPLE_PRESENTED_SPONSORS: SponsoredCardSponsor[] = [
  { name: "Strike", logoUrl: "/logos/sponsors/strike.png" },
  { name: "River", logoUrl: "/logos/sponsors/river.png" },
  { name: "Casa", logoUrl: "/logos/sponsors/casa.png" },
];

/**
 * Gold-tier sponsors mapped to the card's `{ name, logoUrl }` shape — mirrors
 * the on-page NominationPresentedByStrip, which shows the Gold tier. Returns an
 * empty array when there are no gold sponsors (→ the sponsored card is skipped).
 */
export function goldPresentedSponsors(sponsors: NominationSponsor[]): SponsoredCardSponsor[] {
  return sponsors
    .filter((s) => tierOf(s) === "gold")
    .map((s) => ({ name: s.name, logoUrl: s.logo_url }));
}

/**
 * Render the "Presented by" sponsored guest card onto a 1200×630 canvas.
 * Non-throwing per-image (missing logos render as blanks); rejects only on a
 * catastrophic draw error so callers can fall back to the default card.
 */
export async function renderGuestPresentedByCard(
  canvas: HTMLCanvasElement,
  input: SponsoredCardInput
): Promise<void> {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  const sponsors = input.sponsors.slice(0, MAX_SPONSORS);

  await ensureShareFonts();
  const [guest, podcast, logo, ...sponsorLogos] = await Promise.all([
    input.guestImageUrl ? loadImageCORS(input.guestImageUrl).catch(() => null) : Promise.resolve(null),
    input.podcastImageUrl ? loadImageCORS(input.podcastImageUrl).catch(() => null) : Promise.resolve(null),
    loadImageCORS(DLOGOS_WORDMARK).catch(() => null),
    ...sponsors.map((s) => (s.logoUrl ? loadImageCORS(s.logoUrl).catch(() => null) : Promise.resolve(null))),
  ]);

  const badges: SponsorBadge[] = sponsors.map((s, i) => ({ name: s.name, logo: sponsorLogos[i] ?? null }));

  drawPresentedByTopCard(
    ctx,
    { guestName: input.guestName, podcastName: input.podcastName },
    { guest, podcast, logo },
    badges
  );
}
