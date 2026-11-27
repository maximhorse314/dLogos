import { cache } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { callService } from "@/lib/services/callService";
import {
  getEpisodeGate,
  getEpisodeLive,
  getEpisodePageContent,
  getEpisodePageOnward,
  getEpisodeViewer,
  isSyncStale,
  syncEpisodeCatalogOnMiss,
  type EpisodeCounts,
  type EpisodeGate,
  type EpisodePageContent,
  type EpisodePageOnward,
  type EpisodeViewerBundle,
} from "@/services/episodes";
import type { Episode } from "@/interfaces/episode";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { timedQuery } from "@/app/_shared/sections/episode/timing";
import { formatTimeAgo } from "@/lib/episodes/time";
import { inWave2 } from "@/app/_shared/lib/waves";
import type { EpisodeCommentRow } from "@/app/_shared/sections/episode/reads";

/**
 * THE EPISODE PAGE'S READS, by the route's two slugs. Every loader is `cache()`-wrapped and takes
 * primitives, so a region asking later gets the in-flight promise; `firstWave.ts` starts them all at
 * once (docs/routes/episode.md, "The bundle map"):
 *
 * - the gate (entity tier): the show by slug and its episode by `(podcast_id, slug)`: the 404, the
 *   `<head>`, the nav and the hero;
 * - the content statement and the onward statement (content tier, `services/episodes`
 *   `getEpisodePageContent` / `getEpisodePageOnward`): each resolves the pair itself, so neither waits
 *   for the gate's ids. A failed read is held seconds inside the cache (never saved in a page) and
 *   degrades to the empty parts outside it;
 * - the live counts and the viewer's own (per request, `getEpisodeLive` / `getEpisodeViewer`).
 *
 * An episode the catalog has not synced yet is not a 404 while the show's catalog is stale: the
 * show's feed is synced once, per request (never inside the cache), and the gate read again. A
 * miss on a fresh catalog is a 404 at once. `missing` is the only 404; a failed read is
 * `unavailable` and throws to `error.tsx`, never a false "not found".
 */

export interface GatePodcast {
  id: string;
  slug: string;
  name: string;
  /** Raw (unproxied) artwork: proxied where it renders. */
  image_url: string | null;
}

/** When the show's catalog was last synced from its feed (the stale-catalog refresh reads it). */
export interface CatalogState {
  podcastId: string;
  lastSyncedAt: string | null;
}

export type EpisodeGateResult =
  | { kind: "ok"; podcast: GatePodcast; episode: Episode; catalog: CatalogState | null }
  | { kind: "missing" }
  | { kind: "unavailable" };

type Ctx = { slug: string; episode: string };

export const loadEpisodeGate = cache(async (podcastSlug: string, episodeSlug: string): Promise<EpisodeGateResult> => {
  const ctx = { slug: podcastSlug, episode: episodeSlug };
  try {
    const read = await timedQuery("gate", loadEpisodeEntity(podcastSlug, episodeSlug), ctx);
    if (!read) return { kind: "unavailable" };
    let gate = read.gate;
    if (gate && !gate.episode) gate = await syncOnMiss(podcastSlug, episodeSlug, ctx);
    if (!gate?.episode) return { kind: "missing" };
    const { podcast } = gate;
    return {
      kind: "ok",
      podcast: { id: podcast.id, slug: podcast.slug, name: podcast.name, image_url: podcast.image_url },
      episode: gate.episode,
      catalog: podcast.feed_url ? { podcastId: podcast.id, lastSyncedAt: podcast.last_episodes_synced_at } : null,
    };
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[episode] gate failed", { ...ctx, error });
    return { kind: "unavailable" };
  }
});

/** The gate (`gate: null` for an unknown show), cached in the entity tier: the hero renders from
 *  it, so it is in the saved page. A miss is held `MISS_LIFE` (refreshed after 30 s); a failed read
 *  (`null`, `nullOnFailure`) seconds. */
async function gateCached(podcastSlug: string, episodeSlug: string): Promise<{ gate: EpisodeGate | null } | null> {
  "use cache";
  const read = await nullOnFailure("gate", async () => ({ gate: await readGate(podcastSlug, episodeSlug) }), {
    page: "episode",
    slug: podcastSlug,
    episode: episodeSlug,
  });
  if (read?.gate?.episode) cacheLife("entity");
  else if (read) cacheLife(MISS_LIFE); // a miss; a failed read is already held seconds (nullOnFailure)
  return read;
}

/** The gate statement once per request: the page's wave 1 (`firstWave.ts`), which the rest of its reads start after. */
export const loadEpisodeEntity = cache((podcastSlug: string, episodeSlug: string) => gateCached(podcastSlug, episodeSlug));

async function readGate(podcastSlug: string, episodeSlug: string): Promise<EpisodeGate | null> {
  return (await callService(getEpisodeGate, { podcastSlug, episodeSlug })).data;
}

/**
 * A known show without the episode: read again uncached (the cached miss may predate a sync), and
 * when the show's catalog is stale, sync its feed once and read once more. Per request
 * (`connection()`): a side effect never runs inside a cache or a saved-page render.
 */
async function syncOnMiss(podcastSlug: string, episodeSlug: string, ctx: Ctx): Promise<EpisodeGate | null> {
  await connection();
  const fresh = await readGate(podcastSlug, episodeSlug);
  if (!fresh || fresh.episode) return fresh;
  const { podcast } = fresh;
  if (!podcast.feed_url || !isSyncStale(podcast.last_episodes_synced_at)) return fresh;
  try {
    await timedQuery(
      "gate:sync",
      callService(syncEpisodeCatalogOnMiss, { id: podcast.id, feed_url: podcast.feed_url, episode_auto_process: podcast.episode_auto_process }),
      ctx,
    );
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[episode] lazy sync failed", { ...ctx, error });
    return fresh;
  }
  return readGate(podcastSlug, episodeSlug);
}

const NO_COUNTS: EpisodeCounts = { favorites: 0, watchlist: 0, notes: 0, rating: { average: null, count: 0 } };

/** A comment row dated as of the read (a cached region cannot read the clock). */
const dated = (rows: EpisodePageContent["comments"]): EpisodeCommentRow[] => rows.map((row) => ({ ...row, ago: formatTimeAgo(row.created_at) }));

/** The content statement as the sections render it (comments dated). */
export interface EpisodeContent extends Omit<EpisodePageContent, "comments"> {
  comments: EpisodeCommentRow[];
}

const NO_CONTENT: EpisodeContent = {
  breakdown: { takeaways: [], chapters: [], claims: [] },
  ratings: { average: null, count: 0, reviews: [] },
  comments: [],
  campaignGuest: null,
};
const NO_ONWARD: EpisodePageOnward = { followUps: [], moreEpisodes: [], followUpOffers: {} };

/** A cached statement for the pair, its failure degraded outside the cache (logged). */
function cachedPart<T>(label: string, empty: T, read: (slug: string, episodeSlug: string) => Promise<T | null>) {
  return cache((slug: string, episodeSlug: string): Promise<T> =>
    inWave2(() => read(slug, episodeSlug))
      .then((value) => value ?? empty)
      .catch((error: unknown) => {
        rethrowNextErrors(error);
        console.error(`[episode] ${label} failed`, { slug, episode: episodeSlug, error });
        return empty;
      }),
  );
}

/** The episode's content: the breakdown, the ratings and reviews, the discussion, the campaign guest (content tier). */
export const loadEpisodeContent = cachedPart("content", NO_CONTENT, (slug, episodeSlug) => contentCached(slug, episodeSlug));

async function contentCached(podcastSlug: string, episodeSlug: string): Promise<EpisodeContent | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "content",
    async () => {
      const { data } = await timedQuery("content", callService(getEpisodePageContent, { podcastSlug, episodeSlug }), { slug: podcastSlug, episode: episodeSlug });
      return { ...data, comments: dated(data.comments) };
    },
    { page: "episode", slug: podcastSlug, episode: episodeSlug },
  );
}

/** The show's follow-ups and more episodes, less this one (content tier). */
export const loadEpisodeOnward = cachedPart("onward", NO_ONWARD, (slug, episodeSlug) => onwardCached(slug, episodeSlug));

async function onwardCached(podcastSlug: string, episodeSlug: string): Promise<EpisodePageOnward | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "onward",
    async () => (await timedQuery("onward", callService(getEpisodePageOnward, { podcastSlug, episodeSlug }), { slug: podcastSlug, episode: episodeSlug })).data,
    { page: "episode", slug: podcastSlug, episode: episodeSlug },
  );
}

/**
 * The hero's live numbers (stats strip, rating chip), never cached. Degrades to zeros. Started in the
 * request's second wave on a request render (`firstWave.ts`, `inWave2`); a hole awaits it after `connection()`.
 */
export const loadEpisodeLive = cache(async (slug: string, episodeSlug: string): Promise<EpisodeCounts> => {
  const ctx = { slug, episode: episodeSlug };
  try {
    return (await inWave2(() => timedQuery("live", callService(getEpisodeLive, { podcastSlug: slug, episodeSlug }), ctx))).data;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[episode] live counts failed", { ...ctx, error });
    return NO_COUNTS;
  }
});

/** The viewer's own, as the holes render it (the thread dated). */
export interface EpisodeViewer extends Omit<EpisodeViewerBundle, "comments"> {
  comments: EpisodeCommentRow[];
}

/**
 * The verified viewer's own on this episode (one statement, never cached): their saves, rating and
 * avatar, their hearts, and the thread as of now. `null` when the read failed (logged): every viewer
 * hole then keeps its signed-out default.
 */
export const loadEpisodeViewer = cache(async (slug: string, episodeSlug: string, profileId: string): Promise<EpisodeViewer | null> => {
  const ctx = { slug, episode: episodeSlug };
  try {
    const { data } = await timedQuery("viewer", callService(getEpisodeViewer, { podcastSlug: slug, episodeSlug, profileId }), ctx);
    return { ...data, comments: dated(data.comments) };
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[episode] viewer read failed", { ...ctx, error });
    return null;
  }
});
