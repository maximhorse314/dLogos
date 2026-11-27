import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { extractMediaType } from "@/utils/utils";

export type PlatformId =
  | "youtube"
  | "twitter"
  | "reddit"
  | "tiktok"
  | "instagram"
  | "facebook";
export type SayingTabId = "all" | "dlogos" | "others" | PlatformId;

const DLOGOS_HANDLES = new Set(["dlogosxyz", "dlogos", "artofdialogos"]);
const DLOGOS_SUBREDDITS = new Set(["artofdialogos"]);
const DLOGOS_YOUTUBE_CHANNEL_IDS = new Set(["uca-nx6ojjdj2fkifwmmpaoq"]);
const RESERVED_PATH_SEGMENTS = new Set([
  "explore",
  "groups",
  "hashtag",
  "i",
  "intent",
  "p",
  "photo",
  "plugins",
  "reel",
  "reels",
  "search",
  "share",
  "stories",
  "story.php",
  "tv",
  "watch",
]);

/**
 * Every platform the section can filter by, in display order. The nomination page shows ALL of
 * them from the start (not just the ones with posts), so the filter row tells a fan which kinds
 * of post belong here before anyone has submitted one.
 */
export const CANONICAL_PLATFORM_ORDER: PlatformId[] = [
  "youtube",
  "twitter",
  "reddit",
  "tiktok",
  "instagram",
  "facebook",
];

/** The house Icon atom variant for each platform (X's atom is "x", not "twitter"). */
export const PLATFORM_ICON_VARIANT: Record<PlatformId, string> = {
  youtube: "youtube",
  twitter: "x",
  reddit: "reddit",
  tiktok: "tiktok",
  instagram: "instagram",
  facebook: "facebook",
};

export function detectPlatform(url: string): PlatformId | null {
  const t = extractMediaType(url);
  if (
    t === "twitter" ||
    t === "youtube" ||
    t === "tiktok" ||
    t === "instagram" ||
    t === "facebook"
  ) {
    return t;
  }
  const lower = url.toLowerCase();
  if (lower.includes("reddit.com") || lower.includes("redd.it")) return "reddit";
  return null;
}

function normalizeHandle(value?: string | null): string | null {
  const normalized = value?.replace(/^@/, "").trim().toLowerCase();
  return normalized || null;
}

function firstAccountPathSegment(url: string): string | null {
  try {
    const parsed = new URL(url);
    const [first, second] = parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));

    if (!first) return null;

    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host.includes("tiktok.com")) {
      return first.startsWith("@") ? normalizeHandle(first) : null;
    }
    if (
      host.includes("x.com") ||
      host.includes("twitter.com") ||
      host.includes("instagram.com") ||
      host.includes("facebook.com") ||
      host.includes("fb.com")
    ) {
      const candidate = first === "@" ? second : first;
      const handle = normalizeHandle(candidate);
      return handle && !RESERVED_PATH_SEGMENTS.has(handle) ? handle : null;
    }
  } catch {
    return null;
  }
  return null;
}

function isDLogosOwnedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const [first, second] = parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((part) => decodeURIComponent(part));

    if (host.includes("youtube.com")) {
      if (
        first?.toLowerCase() === "channel" &&
        second &&
        DLOGOS_YOUTUBE_CHANNEL_IDS.has(second.toLowerCase())
      ) {
        return true;
      }
      const handle = first?.startsWith("@") ? normalizeHandle(first) : null;
      return Boolean(handle && DLOGOS_HANDLES.has(handle));
    }

    if (host.includes("reddit.com")) {
      return Boolean(
        first?.toLowerCase() === "r" &&
          second &&
          DLOGOS_SUBREDDITS.has(second.toLowerCase()),
      );
    }
  } catch {
    return false;
  }
  return false;
}

export function isDLogosMediaItem(item: PodcastEmbeddedMedia): boolean {
  if (isDLogosOwnedUrl(item.asset_url)) return true;
  const handle = firstAccountPathSegment(item.asset_url);
  if (handle && DLOGOS_HANDLES.has(handle)) return true;
  return /(^|\s)@(?:dlogosxyz|dlogos|artofdialogos)\b/i.test(item.description ?? "");
}

/**
 * Returns the platform ids that have ≥1 media item, in canonical order.
 */
export function derivePlatformTabs(media: PodcastEmbeddedMedia[]): PlatformId[] {
  const present = new Set<PlatformId>();
  for (const item of media) {
    const p = detectPlatform(item.asset_url);
    if (p) present.add(p);
  }
  return CANONICAL_PLATFORM_ORDER.filter((p) => present.has(p));
}

/**
 * For the All tab — pages are computed against a virtual list `[...media, ...links]`.
 * Slices a single page worth of items in that combined order.
 */
export function pageSliceCombined<T>(
  media: T[],
  links: T[],
  pageIndex: number,
  pageSize: number,
): T[] {
  const combined = [...media, ...links];
  const start = pageIndex * pageSize;
  return combined.slice(start, start + pageSize);
}
