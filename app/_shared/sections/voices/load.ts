import { cache } from "react";
import { cacheLife } from "next/cache";
import { formatDistanceToNow, isValid } from "date-fns";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { getTweet, type Tweet } from "react-tweet/api";
import { callService } from "@/lib/services/callService";
import { listVoicesPage, type EmbeddedListRow, type VoicesPage } from "@/services/media";
import { isDemoMode } from "@/mocks/demo/flags";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { timedQuery } from "../../lib/timing";
import type { VoicesSubject, VoicesSurface } from "./types";

/**
 * Approved `podcast_embedded_media` rows for a subject (`services/media`): ordered `order` asc then
 * `created_at` desc, with the submitter the card's meta block renders. The `show_on_*` flag (and the
 * nominee / speaker profile) follow the surface. A page of the section is ONE statement
 * (`listVoicesPage`): one list, media first and links after (the "All" order), with each kind's
 * total; the "Others" tab adds the links on their own to the same statement.
 *
 * Tweets are fetched here and rendered on the server (react-tweet) — no client
 * fetch, no second skeleton — and Reddit posts get their oEmbed title/author.
 *
 * `cache()`-wrapped on primitives only, so the page's first render and a swap
 * action asking for the same slice share one read within a request.
 */

export type RedditEmbed = { title?: string; author_name?: string };

export interface VoicesMedia {
  rows: PodcastEmbeddedMedia[];
  total: number;
  /** Tweet id → syndication payload (undefined = not found / failed). */
  tweets: Record<string, Tweet | undefined>;
  /** Reddit URL → oEmbed title/author. */
  reddit: Record<string, RedditEmbed>;
}

const EMPTY: VoicesMedia = { rows: [], total: 0, tweets: {}, reddit: {} };

// Third-party embed payloads change rarely; an hour matches the oEmbed proxy's
// own s-maxage. Explicit revalidate survives a route's `revalidate = 0`.
const EMBED_FETCH: RequestInit = { next: { revalidate: 3600 } } as RequestInit;

/** A subject the query can actually scope (a person is keyed by profile id; a nomination may be named by its slugs). */
export function isValidVoicesSubject(s: VoicesSubject): boolean {
  if (s.surface === "podcast") return !!s.podcastId;
  if (s.surface === "nomination") return (!!s.podcastId && !!s.profileId) || !!s.pair;
  return !!s.profileId;
}

/** The pair's slugs as one cache-key primitive, and back (a slug never holds "/"). */
export const pairSlugsOf = (s: Pick<VoicesSubject, "pair">): string | null => (s.pair ? `${s.pair.podcastSlug}/${s.pair.nomineeSlug}` : null);
const pairOf = (slugs: string | null) => {
  if (!slugs) return null;
  const [podcastSlug, nomineeSlug] = slugs.split("/");
  return { podcastSlug, nomineeSlug };
};

/** A media row in the shape the cards render (`PodcastEmbeddedMedia`). */
function cardRow(r: EmbeddedListRow): PodcastEmbeddedMedia {
  return {
    id: r.id,
    podcast_id: r.podcastId,
    x_handle: null,
    asset_url: r.assetUrl,
    description: r.description,
    status: r.status,
    order: r.order,
    creator_id: r.creatorId,
    approver_id: r.approverId,
    approved_at: r.approvedAt,
    show_on_podcast: r.showOnPodcast,
    show_on_speaker: r.showOnSpeaker,
    show_on_nomination: r.showOnNomination,
    asset_type: r.assetType,
    created_at: r.createdAt ?? "",
    updated_at: r.updatedAt ?? "",
    submitter: r.submitter
      ? { id: r.submitter.id, first_name: r.submitter.firstName, last_name: r.submitter.lastName, x_handle: r.submitter.xHandle, image_url: r.submitter.imageUrl, slug: r.submitter.slug }
      : null,
  };
}

/** A list of link rows (`listEmbeddedMedia`'s shape, read in another statement) as the cards render them: the nomination page's Deep Dive card. */
export function toEmbeddedLinks(page: { rows: EmbeddedListRow[]; total: number }): EmbeddedLinks {
  return { rows: page.rows.map(cardRow), total: page.total };
}

export function tweetIdOf(url: string): string | null {
  return url.match(/status\/(\d+)/)?.[1] ?? null;
}

async function fetchTweet(id: string): Promise<Tweet | undefined> {
  if (isDemoMode()) return undefined;
  try {
    return await getTweet(id, EMBED_FETCH);
  } catch (error) {
    console.error("[voices] tweet fetch failed", id, error);
    return undefined;
  }
}

/** Server copy of /api/v2/oembed/reddit. */
async function fetchRedditEmbed(url: string): Promise<RedditEmbed> {
  if (isDemoMode()) return {};
  try {
    const res = await fetch(`https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`, {
      ...EMBED_FETCH,
      headers: { "User-Agent": "dLogos/1.0" },
    });
    if (!res.ok) return {};
    const data = await res.json();
    return { title: data?.title, author_name: data?.author_name };
  } catch (error) {
    console.error("[voices] reddit oembed failed", url, error);
    return {};
  }
}

function timeAgoOf(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isValid(d) ? formatDistanceToNow(d, { addSuffix: true }) : "";
}

export interface EmbeddedLinks {
  rows: PodcastEmbeddedMedia[];
  total: number;
}

/** A page of the section: its media (with their embeds) and its links. */
export interface VoicesPageData {
  media: VoicesMedia;
  links: EmbeddedLinks;
}

/**
 * The first `limit` rows of the section (page n of size s asks for `n * s`) in ONE statement: the
 * media among them and their true total, plus the tweets and Reddit embeds of exactly those rows,
 * and the links that fill the slots media leaves (`linkList`: the first `limit` links on their own,
 * for "Others"). `logPage` is the calling route's timing keyword. Throws on a failed read.
 */
async function fetchVoicesPage(surface: VoicesSurface, podcastId: string | null, profileId: string | null, pairSlugs: string | null, limit: number, linkList: boolean, logPage: string): Promise<VoicesPageData> {
  const subject: VoicesSubject = { surface, podcastId, profileId, pair: pairOf(pairSlugs) };
  if (!isValidVoicesSubject(subject)) return NO_PAGE;
  const ctx = { page: logPage, surface, podcastId, profileId };
  const { data: page } = await timedQuery("voices:page", callService(listVoicesPage, { surface, podcastId, nomineeProfileId: profileId, ...(subject.pair ? { pair: subject.pair } : {}), shown: limit, linkList }), ctx);
  return withEmbeds(page);
}

/**
 * A page of the section as it renders: card rows, "3 days ago", and the tweets and Reddit embeds of
 * exactly its media rows. For a page read elsewhere too (the nomination page's swap reads it in its
 * own statement, `services/nominations` `readVoicesSwap`).
 */
export async function withEmbeds(page: VoicesPage): Promise<VoicesPageData> {
  // "3 days ago" is computed with the rows (inside the content cache on a cached page), so a
  // saved page renders deterministically.
  const rows = page.media.rows.map(cardRow).map((row) => ({ ...row, time_ago: timeAgoOf(row.created_at) }));

  const redditUrls = Array.from(new Set(rows.map((r) => r.asset_url).filter((u) => /(?:reddit\.com|redd\.it)\//i.test(u))));
  const tweetIds = Array.from(new Set(rows.map((r) => tweetIdOf(r.asset_url)).filter((id): id is string => !!id)));
  const [tweets, reddit] = await Promise.all([
    Promise.all(tweetIds.map(async (id) => [id, await fetchTweet(id)] as const)),
    Promise.all(redditUrls.map(async (u) => [u, await fetchRedditEmbed(u)] as const)),
  ]);

  return {
    media: { rows, total: page.media.total, tweets: Object.fromEntries(tweets), reddit: Object.fromEntries(reddit) },
    links: { rows: page.links.rows.map(cardRow), total: page.links.total },
  };
}

/** A failed read logs and renders the empty list; Next's own errors pass through. */
function degrade<T>(label: string, fallback: T) {
  return (error: unknown): T => {
    rethrowNextErrors(error);
    console.error(`[voices] ${label} load failed`, error);
    return fallback;
  };
}

const NO_LINKS: EmbeddedLinks = { rows: [], total: 0 };
const NO_PAGE: VoicesPageData = { media: EMPTY, links: NO_LINKS };

type PageArgs = [surface: VoicesSurface, podcastId: string | null, profileId: string | null, pairSlugs: string | null, limit: number, linkList: boolean, logPage: string];

/** A page of the section, read per request. */
export const loadVoicesPage = cache((...args: PageArgs) => fetchVoicesPage(...args).catch(degrade("page", NO_PAGE)));

/**
 * The same read in the content tier (`"use cache"` + `cacheLife("content")`), for a page whose
 * section lands in its saved page. The rows are viewer-agnostic; a failed read is held seconds
 * inside the cache (`nullOnFailure`) and degrades outside it.
 */
export const loadVoicesPageCached = cache((...args: PageArgs) =>
  pageCached(...args)
    .then((page) => page ?? NO_PAGE)
    .catch(degrade("page", NO_PAGE)),
);

// Explicit parameters, not a rest tuple: the cache key is built from the declared arguments.
async function pageCached(
  surface: VoicesSurface,
  podcastId: string | null,
  profileId: string | null,
  pairSlugs: string | null,
  limit: number,
  linkList: boolean,
  logPage: string,
): Promise<VoicesPageData | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("voices page", () => fetchVoicesPage(surface, podcastId, profileId, pairSlugs, limit, linkList, logPage), { page: logPage, surface });
}

/**
 * A page the caller already read (the nomination page's section pages, beside other first pages) as it
 * renders: `withEmbeds` in the content tier, so the tweets and Reddit embeds are fetched once per
 * lifetime and the saved page renders deterministically. Keyed by the page's rows. A failed embed
 * fetch is already no embed (`fetchTweet`, `fetchRedditEmbed`); anything else is held seconds and the
 * section renders empty, as a failed page read does.
 */
export const loadVoicesEmbedsCached = cache((page: VoicesPage) =>
  embedsCached(page)
    .then((data) => data ?? NO_PAGE)
    .catch(degrade("embeds", NO_PAGE)),
);

async function embedsCached(page: VoicesPage): Promise<VoicesPageData | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("voices embeds", () => withEmbeds(page), { page: "voices" });
}
