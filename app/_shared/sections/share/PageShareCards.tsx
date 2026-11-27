"use client";

import { useShare } from "@/hooks/useShare";
import { shareImageEntry, storedShareImagesOf, type ShareImageRef } from "@/lib/share-templates/registry";
import { SHARE_SECTION_SURFACE, shareSectionTarget, shareSectionText, shareSectionUrl, type ShareSubject } from "@/lib/share/pageShareLogic";
import { ShareImageCarousel, ShareImageSkeleton, type ShareSlide } from "@/app/_shared/share/ShareImageCarousel";

/**
 * "Share this podcast" / "Share this speaker"'s cards: the page's stored share images (the
 * registry's stored entries for the page, by its slug) in the one share carousel, in the fan's
 * light/dark pick. A saved card is recorded through the `useShare` chokepoint (platform
 * "download"), the same `share_v1:*` event as every other way off the page.
 */
export function PageShareCards({ subject, origin }: { subject: ShareSubject; origin: string }) {
  const { share } = useShare({
    target: shareSectionTarget(subject),
    surface: SHARE_SECTION_SURFACE[subject.kind],
    url: shareSectionUrl(subject, origin),
    text: shareSectionText(subject),
  });
  const ref: ShareImageRef | null =
    subject.kind === "podcast" ? { page: "podcast", ids: { podcast: subject.slug } } : subject.slug ? { page: "speaker", ids: { person: subject.slug } } : null;
  if (!ref) return <ShareImageSkeleton />;
  const stem = `dlogos-${(ref.page === "podcast" ? ref.ids.podcast : ref.ids.person).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const slides: ShareSlide[] = storedShareImagesOf(ref.page).map((image) => ({
    key: image,
    request: { ref, image },
    alt: shareImageEntry(image).alt(subject.kind === "podcast" ? { podcast: subject.name } : { guest: subject.name }),
    filename: `${stem}-${shareImageEntry(image).label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.jpg`,
  }));
  return <ShareImageCarousel slides={slides} themed onDownload={(slide) => void share("download", { card_kind: slide.request?.image ?? slide.key })} />;
}
