"use client";

import { shareImageEntry, shareImagesOf, type ShareImageKey } from "@/lib/share-templates/registry";
import { ShareImageCarousel, type ShareSlide } from "@/app/_shared/share/ShareImageCarousel";

/**
 * "Share this nomination"'s cards: the nomination's stored share cards (the registry's og
 * entries: the vote card in its five voices), then the admin's uploaded slides, in the one share
 * carousel (`ShareImageCarousel`: a missing card is drawn on the server when its slide is on
 * screen, with the skeleton until it loads).
 */

/** The nomination's stored cards this section offers, in registry order. */
export const NOMINATION_SECTION_CARDS: ShareImageKey[] = shareImagesOf("nomination", { role: "og", scope: "page" });

interface Props {
  podcast: string;
  /** The nominee's slug (the cards are addressed by slugs only). */
  person: string;
  guestName: string;
  podcastName: string;
  customSlides: { slot: number; imageUrl: string }[];
  /** `dlogos-<nominee>`: the downloaded files' stem. */
  fileStem: string;
}

export function NominationShareCarousel({ podcast, person, guestName, podcastName, customSlides, fileStem }: Props) {
  const fileFor = (label: string) => `${fileStem}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`;
  const slides: ShareSlide[] = [
    ...NOMINATION_SECTION_CARDS.map((image) => ({
      key: image,
      request: { ref: { page: "nomination" as const, ids: { podcast, person } }, image },
      alt: shareImageEntry(image).alt({ guest: guestName, podcast: podcastName }),
      filename: fileFor(shareImageEntry(image).label),
    })),
    ...customSlides.map((c) => ({
      key: `c-${c.slot}`,
      src: c.imageUrl,
      token: `c${c.slot}`,
      alt: `Custom share card ${c.slot} for ${guestName} on ${podcastName}`,
      filename: fileFor(`custom-${c.slot}`),
    })),
  ];
  return <ShareImageCarousel slides={slides} themed />;
}
