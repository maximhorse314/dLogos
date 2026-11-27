import type { Tweet } from "react-tweet/api";
import { toHandle } from "@/services/profiles/identity";
import type { XPost, XPostFetchFailure } from "./types";

/**
 * Reads a public X post through X's syndication endpoint (react-tweet's `getTweet`, the
 * same read the Voices section makes): text, time and author, with no API key and no
 * rate-limited account. A deleted or protected post comes back as `not_found`.
 */

const X_HOSTS = new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com", "mobile.x.com"]);
const STATUS_PATH = /^\/[A-Za-z0-9_]{1,15}\/status(?:es)?\/(\d{1,25})(?:\/|$)/;

export function parseXPostId(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (!X_HOSTS.has(url.hostname.toLowerCase())) return null;
  return url.pathname.match(STATUS_PATH)?.[1] ?? null;
}

/** The words the person wrote: reply mentions before the display range dropped, t.co links shown as their target. */
export function postTextOf(tweet: Pick<Tweet, "text" | "display_text_range" | "entities">): string {
  const chars = Array.from(tweet.text ?? "");
  const [start, end] = Array.isArray(tweet.display_text_range) ? tweet.display_text_range : [0, chars.length];
  let text = chars.slice(Number(start) || 0, Number(end) || chars.length).join("");
  for (const link of tweet.entities?.urls ?? []) {
    if (link?.url) text = text.split(link.url).join(link.display_url ?? link.expanded_url ?? link.url);
  }
  return text.replace(/https:\/\/t\.co\/\w+/g, "").replace(/\s+/g, " ").trim();
}

/** X serves `_normal` (48px) avatars; `_400x400` is the same photo at a usable size. */
function largeAvatar(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/_normal(\.\w+)$/, "_400x400$1");
}

export interface XPostDeps {
  getTweet: (id: string) => Promise<Tweet | undefined>;
}

export type FetchXPostResult = { ok: true; post: XPost } | { ok: false; reason: XPostFetchFailure };

export async function fetchXPost(rawUrl: string, deps: XPostDeps): Promise<FetchXPostResult> {
  const id = parseXPostId(rawUrl);
  if (!id) return { ok: false, reason: "invalid_url" };

  let tweet: Tweet | undefined;
  try {
    tweet = await deps.getTweet(id);
  } catch (error) {
    console.error("[catalysts] X post read failed", error);
    return { ok: false, reason: "unavailable" };
  }
  const handle = toHandle(tweet?.user?.screen_name);
  if (!tweet || !handle || !tweet.user?.id_str) return { ok: false, reason: "not_found" };

  return {
    ok: true,
    post: {
      id,
      url: `https://x.com/${handle.slice(1)}/status/${id}`,
      text: postTextOf(tweet),
      postedAt: tweet.created_at ?? null,
      author: {
        handle,
        name: tweet.user.name?.trim() || handle,
        avatarUrl: largeAvatar(tweet.user.profile_image_url_https),
        xUserId: tweet.user.id_str,
      },
    },
  };
}
