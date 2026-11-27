import { getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";

/**
 * The retired image proxy's path, named here only (noImageProxy.test.ts). Rows can still hold
 * `<it>?url=<encoded source>`, relative or on one of our origins, but the route is gone
 * (retired to legacy/pages-router/api/v2/): every read of a stored image URL unwraps it, through
 * the helpers below or `unwrapProxiedImage`. The data cleanup is logged in docs/tech-debt.md.
 */
const RETIRED_PROXY_PATH = "/api/v2/image-proxy";

/** The source inside an old proxied URL ("" when it carries none); any other value, trimmed. */
export function unwrapProxiedImage(raw: string): string {
  const url = raw.trim();
  const at = url.indexOf(`${RETIRED_PROXY_PATH}?`);
  if (at < 0 || (at > 0 && !/^https?:\/\/[^/?#]+$/.test(url.slice(0, at)))) return url;
  return new URLSearchParams(url.slice(at + RETIRED_PROXY_PATH.length + 1)).get("url")?.trim() ?? "";
}

/**
 * A stored image URL as `next/image` takes it, or null (the mark draws initials). No proxy
 * (CLAUDE.md §3 rule 11): `remotePatterns` allows every https host. A person's bare storage
 * filename resolves to the avatars bucket and an X `_normal` avatar to its large size; an old
 * proxied URL is unwrapped; generic placeholders and anything not https or same-origin are none.
 */
const PLACEHOLDERS = ["/images/podcast_banner.png", "/images/fallback.png"];

export function renderableImage(raw: string | null | undefined, kind: "person" | "show"): string | null {
  let url = unwrapProxiedImage(typeof raw === "string" ? raw : "");
  if (!url || PLACEHOLDERS.some((p) => url.endsWith(p))) return null;
  if (kind === "person" && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(url)) url = getAvatarImageUrl(url) ?? "";
  if (kind === "person") url = getHighResTwitterAvatar(url) ?? url;
  if (url.startsWith("https://")) return url;
  return url.startsWith("/") && !url.startsWith("//") ? url : null;
}

/**
 * A stored image URL as `next/image` takes it, unchanged, or `fallback`: the retired
 * `getProxiedImageUrl`'s replacement (`imageUrlOr(url, fallback)`). An old proxied URL is unwrapped;
 * anything not https, same-origin, `data:` or `blob:` gives the fallback.
 */
export function imageUrlOr(raw: string | null | undefined, fallback = "/images/podcast_banner.png"): string {
  const url = unwrapProxiedImage(typeof raw === "string" ? raw : "");
  if (/^(https:\/\/|data:|blob:)/.test(url)) return url;
  return url.startsWith("/") && !url.startsWith("//") ? url : fallback;
}

/**
 * Same-origin, RESIZED source for an image that a plain <img> has to keep —
 * an offscreen card being captured to canvas, a `crossOrigin` draw source.
 *
 * Next's optimizer is the only thing in this codebase that resizes, and going
 * through it is same-origin, so canvas CORS comes free. Use `next/image`
 * wherever the markup can be a component; this is for the cases where it
 * cannot.
 *
 * `width` must be one of next.config.js `deviceSizes`/`imageSizes` — the
 * optimizer rejects anything else with a 400 before it fetches upstream.
 */
export function optimizedImageSrc(url: string, width: number, quality: number = 75): string {
  if (!url) return url;
  // Already a resized source (or one the optimizer cannot take): as it is.
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/_next/image")) return url;
  return `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=${quality}`;
}
