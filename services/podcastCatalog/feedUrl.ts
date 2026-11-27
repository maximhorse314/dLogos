import { asc, inArray } from "drizzle-orm";
import { podcasts } from "@/db/schema";
import type { Db } from "@/db/client";

/**
 * RSS URL -> dLogos podcast, for callers that hold a feed and need our id/slug
 * (the partner API's process route takes a podcast id or slug, never a feed).
 *
 * MATCHING IS EXACT-ON-A-FEW-SPELLINGS, not a normalised column. `feed_url` is
 * stored as the importer received it, so one feed can be spelled with either
 * scheme or with or without a trailing slash, and a few rows keep a mixed-case
 * host ("Https://anchor.fm/...", "https://SFCAthleticsPodcast.podbean.com/...").
 * We try the caller's own spelling first, then the URL-normalised spellings
 * (lowercased scheme/host, default port dropped, percent-encoded) with both
 * schemes and both slash forms, and let an index on `feed_url` answer one
 * `IN (...)`. Query strings are kept verbatim: they are part of a feed's
 * identity (private, tokenised feeds differ only by them). Fragments are
 * dropped.
 *
 * Not matched: `original_feed_url`. A feed that moved host since import is only
 * found by its current URL (see docs/tech-debt.md).
 *
 * The URL is never fetched here - this is a database lookup, so a caller cannot
 * use it to make us request an arbitrary host.
 */

export const FEED_URL_MAX_LENGTH = 2000;

/** `https://x/feed/` <-> `https://x/feed`, leaving any query string alone. */
function flipTrailingSlash(u: string): string {
  const q = u.indexOf("?");
  const base = q === -1 ? u : u.slice(0, q);
  const rest = q === -1 ? "" : u.slice(q);
  return (base.endsWith("/") ? base.replace(/\/+$/, "") : `${base}/`) + rest;
}

/**
 * Spellings of `input` worth matching, the caller's own spelling first.
 * At most six. `null` = not a usable feed URL.
 */
export function feedUrlCandidates(input: string): string[] | null {
  const raw = input.trim();
  if (!raw || raw.length > FEED_URL_MAX_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  // Serialising percent-encodes, so a short input can grow several-fold; an
  // over-long candidate list would be refused by the gateway (414), not by us.
  if (url.href.length > FEED_URL_MAX_LENGTH) return null;

  const out = new Set<string>();

  // 1. Exactly what the caller pasted (fragment dropped). A spelling holding
  //    `"`, `\` or whitespace is never a stored feed URL; it is left to the
  //    normalised forms below, where those are percent-encoded.
  const literal = raw.split("#")[0];
  if (!/["\\\s]/.test(literal)) {
    out.add(literal);
    out.add(flipTrailingSlash(literal));
  }

  // 2. The normalised spelling, both schemes, both slash forms.
  const normalised = url.toString();
  const otherScheme = new URL(normalised);
  otherScheme.protocol = url.protocol === "https:" ? "http:" : "https:";
  for (const base of [normalised, otherScheme.toString()]) {
    out.add(base);
    // A bare host keeps its root slash: `https://x.com/` and `https://x.com`.
    out.add(flipTrailingSlash(base));
  }

  return Array.from(out);
}

export interface FeedPodcast {
  id: string;
  slug: string;
  name: string;
  feed_url: string | null;
}

export type FeedLookup =
  | { kind: "invalid" }
  | { kind: "none" }
  | { kind: "found"; podcast: FeedPodcast };

/**
 * Throws on a database error (a statement timeout, SQLSTATE 57014, is "try again" to a caller,
 * never a false "none").
 *
 * When more than one row matches (two catalog rows carrying the same feed, or an http and an https
 * row), the row stored in the caller's exact spelling wins, then the oldest, then the lowest id,
 * so the answer is deterministic.
 */
export async function findPodcastByFeedUrl(db: Db, feedUrl: string): Promise<FeedLookup> {
  const candidates = feedUrlCandidates(feedUrl);
  if (!candidates) return { kind: "invalid" };

  const rows: FeedPodcast[] = await db
    .select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, feed_url: podcasts.feedUrl })
    .from(podcasts)
    .where(inArray(podcasts.feedUrl, candidates))
    .orderBy(asc(podcasts.createdAt), asc(podcasts.id))
    .limit(10);
  if (rows.length === 0) return { kind: "none" };

  const rank = (row: FeedPodcast) => {
    const i = candidates.indexOf(row.feed_url ?? "");
    return i === -1 ? candidates.length : i;
  };
  // reduce keeps the earlier (older) row on a rank tie.
  const podcast = rows.reduce((best, row) => (rank(row) < rank(best) ? row : best));
  return { kind: "found", podcast };
}
