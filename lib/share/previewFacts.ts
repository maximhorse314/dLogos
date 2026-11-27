import { ctaFromOpts } from "@/lib/share-templates/shared/fromGenerateOpts";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import type { NominationFacts, NominationFanFacts } from "@/lib/share-templates/builders";

/**
 * The facts a BROWSER preview of a nomination card is built from (`buildShareImage`), out of
 * what a fan surface already holds: names, raw image URLs, the honest count, the printed link.
 * The server builds the stored copy from the database through the same builder, so a preview
 * and its stored image state the same things. Pure.
 */

export interface NominationPreviewInput {
  guestName: string;
  /** Raw `image_url` (a profile filename or a URL): resolved as a person. */
  guestImageUrl?: string | null;
  podcastName: string;
  podcastImageUrl?: string | null;
  /** The real count, or null when unknown (the counting cards are then withheld). */
  votes: number | null;
  customTitle?: string | null;
  /** The page's share link as printed (`dlogos.xyz/d/<alias>`). */
  siteLabel?: string | null;
  /** Spin's pitch (headline + one line), for `nomination.pitch`. */
  pitch?: { headline: string; body: string | null } | null;
}

export function nominationPreviewFacts(input: NominationPreviewInput): NominationFacts {
  return {
    card: {
      guest: { name: input.guestName, imageUrl: resolvePersonImage(input.guestImageUrl) },
      podcast: { name: input.podcastName, imageUrl: resolveShowImage(input.podcastImageUrl) },
      votes: input.votes,
      customTitle: input.customTitle ?? null,
      cta: ctaFromOpts({ siteLabel: input.siteLabel }) ?? null,
    },
    customTitle: input.customTitle ?? null,
    pitch: input.pitch ?? null,
  };
}

export interface NominationFanPreviewInput {
  /** As the fan is listed publicly, or null for a fan who chose privacy (no name, no stand-in). */
  name?: string | null;
  /** Raw profile `image_url`; drawn only beside a named fan. */
  imageUrl?: string | null;
  comment?: string | null;
  voterNumber?: number | null;
  /** A confirmed pledge's total, or null. */
  pledgeAmountCents?: number | null;
  beneficiary?: { name: string; logoUrl: string | null } | null;
  /** A confirmed boost's total, or null. */
  boostAmountCents?: number | null;
}

export function nominationFanPreviewFacts(input: NominationFanPreviewInput): NominationFanFacts {
  const name = input.name?.trim();
  return {
    fan: name ? { name, imageUrl: resolvePersonImage(input.imageUrl) } : null,
    comment: input.comment?.trim() || null,
    voterNumber: input.voterNumber ?? null,
    pledge:
      input.pledgeAmountCents != null || input.beneficiary
        ? { amountCents: input.pledgeAmountCents ?? null, beneficiary: input.beneficiary ?? null }
        : null,
    boostAmountCents: input.boostAmountCents ?? null,
  };
}
