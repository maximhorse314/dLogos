/**
 * Canvas Share — CORS-Safe Image Loading
 *
 * Every external image is drawn through Next's image optimizer (same-origin),
 * which satisfies canvas CORS (needed for toBlob/toDataURL).
 * Results are cached by URL so switching tones doesn't re-fetch.
 */

import { getHighResTwitterAvatar } from "@/utils/utils";
import { optimizedImageSrc, unwrapProxiedImage } from "@/lib/images/renderable";

const imageCache = new Map<string, HTMLImageElement>();

function isExternal(url: string): boolean {
  if (!url) return false;
  if (url.startsWith("/") || url.startsWith("data:")) return false;
  try {
    const u = new URL(url, window.location.origin);
    return u.origin !== window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Unwrap an old proxied URL, upgrade Twitter avatars to high-res and route
 * external URLs through the Next.js image optimizer (same-origin, so canvas
 * CORS is free) capped at 480px. Every draw-*.ts template draws these photos at
 * well under 260px (drawGuestAvatar/drawPodcastArtwork radius ~115-125px, the
 * biggest across all templates is draw-sponsor.ts's ~250px orbit), so a
 * 3000x3000 imgix source (~158KB) arrives at the size it is drawn.
 */
function prepareUrl(url: string): string {
  if (!url) return url;
  const prepared = getHighResTwitterAvatar(unwrapProxiedImage(url));
  return isExternal(prepared) ? optimizedImageSrc(prepared, 480) : prepared;
}

function loadOnce(url: string, prepared: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageCache.set(prepared, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = prepared;
  });
}

/**
 * Load a single image with CORS headers.
 * External URLs go through Next's image optimizer (same-origin).
 *
 * ONE RETRY on failure, after a short delay: a cold CDN render (imgix's own
 * first-hit-is-slow behaviour — see `smallImgix`'s doc comment) or a momentary
 * optimizer hiccup fails the FIRST attempt often enough that, without a retry, the
 * draw permanently falls back to initials for that one nomination — and for
 * the production default card specifically, that broken render then gets
 * uploaded and cached at a deterministic storage path, so the one bad attempt
 * sticks forever. A second attempt costs nothing when the first succeeds and
 * costs one image's worth of latency when it doesn't; every caller already
 * treats a rejected load as "draw initials instead," so this only improves
 * the odds of not needing to.
 */
export function loadImageCORS(url: string): Promise<HTMLImageElement> {
  const prepared = prepareUrl(url);
  const cached = imageCache.get(prepared);
  if (cached) return Promise.resolve(cached);

  return loadOnce(url, prepared).catch(
    () => new Promise<HTMLImageElement>((resolve, reject) => {
      setTimeout(() => {
        loadOnce(url, prepared).then(resolve, reject);
      }, 400);
    })
  );
}
