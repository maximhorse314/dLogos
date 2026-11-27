/**
 * Canvas Share candidates — image URL resolution, the two non-interchangeable
 * entry points (g66/g67):
 *
 *  - a PERSON's `image_url` arrives raw and is often a bare filename, so it is
 *    resolved against the avatars bucket first; `imageUrlOr` alone would put
 *    podcast placeholder art on a human face.
 *  - a SHOW's artwork is a full URL, sometimes an old proxied one, which
 *    `imageUrlOr` unwraps.
 *
 * Both return null (never a placeholder) when there is nothing usable, so the
 * mark draws initials instead of a stock image. A stored `http://` URL (RSS
 * artwork often is) is asked for over https: `imageUrlOr` drops plain http, so a
 * show that has artwork would otherwise be drawn as initials.
 */

import { getAvatarImageUrl } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

const PLACEHOLDER = "/images/podcast_banner.png";

const overHttps = (url: string) => url.replace(/^http:\/\//i, "https://");

export function resolvePersonImage(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string" || !raw.trim()) return null;
  const resolved = getAvatarImageUrl(overHttps(raw.trim()));
  if (!resolved) return null;
  const url = imageUrlOr(resolved, PLACEHOLDER);
  return url === PLACEHOLDER ? null : url;
}

export function resolveShowImage(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string" || !raw.trim()) return null;
  const url = imageUrlOr(smallImgix(overHttps(raw.trim())), PLACEHOLDER);
  return url === PLACEHOLDER ? null : url;
}

/**
 * Baked imgix artwork URLs ask for `max-w=3000&max-h=3000` (j337); a card
 * draws it at <= 250px, so ask imgix for 640 and skip the cold 3000px render.
 * Any other host is returned untouched.
 */
export function smallImgix(url: string): string {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith("imgix.net")) return url;
    if (u.searchParams.has("max-w")) u.searchParams.set("max-w", "640");
    if (u.searchParams.has("max-h")) u.searchParams.set("max-h", "640");
    return u.toString();
  } catch {
    return url;
  }
}
