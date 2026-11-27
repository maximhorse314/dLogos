"use client";

/**
 * ShareImagePreview: a page's stored share card in a share sheet (the file its link unfurls to),
 * followed, for a nomination, by the nomination's admin-uploaded slides, in the one share carousel
 * (`ShareImageCarousel`). A card that is missing is drawn on the server and polled into place,
 * the skeleton until then. `onShown` tells the sheet which slide is on screen and whether its
 * image exists, so its link carries that slide's `?t=` only then.
 */

import { useEffect, useState } from "react";
import type { ShareImageRequest } from "@/lib/share-templates/registry";
import { loadNominationShareSlides } from "./shareTemplatesAction";
import { ShareImageCarousel, ShareImageSkeleton, type ShareSlide, type ShownSlide } from "./ShareImageCarousel";

export interface ShareImagePreviewProps {
  /** The stored card to show (a page's default), or null when the page has no identity. */
  request: ShareImageRequest | null;
  /** The nomination whose admin-uploaded slides follow the card. */
  customSlidesFor?: { podcastId: string; nominee: string };
  /** The slide on screen and whether its image exists. */
  onShown?: (shown: ShownSlide) => void;
  /** Names the downloaded file. */
  downloadName: string;
  alt: string;
  /** next/image `sizes` for the slide box. */
  slideSizes?: string;
  className?: string;
}

interface CustomSlide {
  slot: number;
  image_url: string;
}

/** The nomination's admin-uploaded slides (`services/shareTemplates`). Best-effort. */
function useCustomSlides(target: ShareImagePreviewProps["customSlidesFor"]): CustomSlide[] {
  const [slides, setSlides] = useState<{ key: string; rows: CustomSlide[] } | null>(null);
  const key = target ? `${target.podcastId}|${target.nominee}` : null;
  useEffect(() => {
    if (!target || !key) return;
    let live = true;
    loadNominationShareSlides(target)
      .then((result) => {
        if (live && result.success) setSlides({ key, rows: result.data ?? [] });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  return slides?.key === key ? slides.rows : [];
}

export function ShareImagePreview({ request, customSlidesFor, onShown, downloadName, alt, slideSizes = "(min-width: 640px) 600px, 92vw", className }: ShareImagePreviewProps) {
  const custom = useCustomSlides(customSlidesFor);
  const slides: ShareSlide[] = [
    ...(request ? [{ key: "card", request, alt, filename: downloadName }] : []),
    ...custom.map((c) => ({
      key: `c-${c.slot}`,
      src: c.image_url,
      token: `c${c.slot}`,
      alt: `Custom share card ${c.slot}`,
      filename: downloadName.replace(/\.jpg$/, `-custom-${c.slot}.jpg`),
    })),
  ];
  if (!slides.length) return <ShareImageSkeleton className={className} />;
  return <ShareImageCarousel slides={slides} onShown={onShown} sizes={slideSizes} className={className} />;
}
