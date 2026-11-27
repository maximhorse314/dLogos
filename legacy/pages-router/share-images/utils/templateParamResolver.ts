/**
 * Template Param Resolver
 *
 * Server-side utility that resolves a ?t= query param value to a share image URL.
 * Used in getServerSideProps on the guest page (and reusable for other pages).
 *
 * Resolution logic:
 *  1. If templateParam is present → build URL, HEAD check, return if exists
 *  2. If no param (or resolution failed) → try the default (gc = guest_casual)
 *     - Exists → return it
 *     - Doesn't exist → trigger generation server-side, return URL
 *  3. If all else fails → return fallbackImageUrl
 */

import { getGuestShareImageUrl } from "@/lib/share-templates/storage";
import {
  isValidShareParam,
  DEFAULT_SHARE_PARAM,
} from "@/lib/share-templates/config";

async function headCheck(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Trigger generation of the default (casual) share image server-side.
 * Calls our own generate API so it goes through the same validation/caching logic.
 * Non-throwing — returns false on failure.
 */
async function triggerDefaultGeneration(
  podcastSlug: string,
  xHandle: string,
  podcastName: string
): Promise<boolean> {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "https://dlogos.xyz";

  try {
    const res = await fetch(`${baseUrl}/api/v2/share-image/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateId: "guest_share",
        toneId: "casual",
        podcastSlug,
        podcastName,
        xHandle,
      }),
    });

    return res.ok || res.status === 202;
  } catch {
    return false;
  }
}

/**
 * Resolve a ?t= param value to a full share image URL for the guest/nomination page.
 *
 * @param templateParam - Value of the ?t= query param (2-char code or 8-char hash), or null
 * @param podcastSlug   - Podcast slug for path building
 * @param xHandle       - Guest X handle for path building
 * @param podcastName   - Used when auto-generating the default image
 * @param fallbackImageUrl - Returned if everything else fails
 */
export async function resolveGuestShareImageUrl(
  templateParam: string | null,
  podcastSlug: string,
  xHandle: string,
  podcastName: string,
  fallbackImageUrl: string
): Promise<string> {
  // 1. Explicit param present and valid — try it first
  if (templateParam && isValidShareParam(templateParam)) {
    const url = getGuestShareImageUrl(podcastSlug, xHandle, templateParam);
    if (url && (await headCheck(url))) {
      return url;
    }
  }

  // 2. No param (or param image not found) — try the default (casual)
  const defaultUrl = getGuestShareImageUrl(
    podcastSlug,
    xHandle,
    DEFAULT_SHARE_PARAM
  );

  if (defaultUrl) {
    const defaultExists = await headCheck(defaultUrl);
    if (defaultExists) return defaultUrl;

    // Not found — trigger generation and return the URL optimistically
    // (it will be ready on next request; this one falls back below)
    triggerDefaultGeneration(podcastSlug, xHandle, podcastName);
  }

  // 3. Final fallback
  return fallbackImageUrl;
}
