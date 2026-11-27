"use client";

import { ShareImageCarousel, type ShareSlide, type ShownSlide } from "@/app/_shared/share/ShareImageCarousel";

/**
 * Every card a fan can post for a pairing, in the one share carousel (`spinDeckSlides`), in the
 * fan's light/dark pick. A link cannot carry the picture, so the card can be saved and posted by
 * hand anywhere that takes an image. Capped in height so the words under it keep their room on a
 * short window.
 */
export function ShareDeck({ slides, maxHeightDvh = 22, onShown }: { slides: ShareSlide[]; maxHeightDvh?: number; onShown?: (shown: ShownSlide) => void }) {
  if (!slides.length) return null;
  return (
    <div className="mx-auto w-full flex-none" style={{ maxWidth: `calc(${maxHeightDvh}dvh * 1200 / 630)` }} data-spin-deck>
      <ShareImageCarousel slides={slides} onShown={onShown} themed sizes="(min-width: 640px) 520px, 92vw" />
    </div>
  );
}
