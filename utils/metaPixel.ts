import { getUserInfo } from "@/utils/userStorage";
import { isTestUser } from "@/utils/analytics";

/**
 * Fire a Meta Pixel standard/custom event via the globally-loaded `fbq`
 * (installed by components/analytics/MetaPixel.tsx).
 *
 * Safe to call anywhere: no-ops when the pixel hasn't loaded (or is blocked),
 * and skips internal @dlogos.xyz test users so they don't pollute ad
 * conversion data — mirroring captureEvent() in utils/analytics.ts.
 */
export function trackMetaPixelEvent(
  event: string,
  params?: Record<string, unknown>,
): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  try {
    const info = getUserInfo();
    if (info?.email && isTestUser(info.email)) return;
    window.fbq("track", event, params);
  } catch {
    // pixel not loaded / blocked by an ad blocker — non-fatal
  }
}
