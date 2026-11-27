import { cache } from "react";
import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { callService } from "@/lib/services/callService";
import { formatTimeAgo } from "@/lib/episodes/time";
import {
  getCampaignGuest,
  getEpisodeBreakdown,
  getEpisodeCounts,
  getEpisodeRatings,
  getViewerEpisode,
  listEpisodeComments,
  type CampaignGuest,
  type EpisodeBreakdown,
  type EpisodeCommentRow as ServiceCommentRow,
  type EpisodeRatings,
  type ViewerEpisodeState,
} from "@/services/episodes";
import { degrade, timedQuery } from "./timing";

export type { CampaignGuest, EpisodeBreakdown, EpisodeRatings, MoreEpisode, ViewerEpisodeState } from "@/services/episodes";

/**
 * EVERY READ AFTER THE GATE, over `services/episodes` (through `callService`). Each is
 * `cache()`-wrapped over primitives (the episode / podcast id plus the two slugs its timing line
 * carries), so a second caller gets the same in-flight promise, and each degrades to its empty
 * shape on failure: one failing section renders empty, never a 500.
 *
 * Shared reads are the `*Cached` variants (content tier, `"use cache"`), so they land in a saved
 * page: the podcast page's Featured Episode (the episode page reads the same builders by its slugs,
 * in two statements: its `_lib/loaders.ts`). The plain one is read per request: the viewer's saves
 * (the hero's viewer slot on a page that does not pass its own read).
 */

type Log = [slug: string, episode: string];
const ctxOf = ([slug, episode]: Log) => ({ slug, episode });

/** A cached variant (content tier): the read in `"use cache"`, a failure held for seconds there
 *  (`null`, `nullOnFailure`) and degraded to the empty shape outside it. */
function cachedRead<A extends unknown[], T>(label: string, empty: T, read: (...args: A) => Promise<T | null>) {
  return cache((...args: A): Promise<T> =>
    read(...args)
      .then((value) => value ?? empty)
      .catch((error: unknown) => {
        rethrowNextErrors(error);
        console.error(`[episode] ${label} failed`, { error });
        return empty;
      }),
  );
}

/** A service read for a `"use cache"` body's `nullOnFailure`: timed, its data. */
const timed =
  <T,>(label: string, read: () => Promise<{ data: T }>, [slug, episode]: Log) =>
  async (): Promise<T> =>
    (await timedQuery(label, read(), { slug, episode })).data;

const logCtx = (slug: string, episode: string) => ({ page: "episode", slug, episode });

// ─── Hero ───────────────────────────────────────────────────────────────────

export interface EpisodeStats {
  favorites: number;
  watchlist: number;
  notes: number;
}

async function episodeStatsCached(episodeId: string, slug: string, episode: string): Promise<EpisodeStats | null> {
  "use cache";
  cacheLife("content");
  const counts = await nullOnFailure("episodeStats", timed("episodeStats", () => callService(getEpisodeCounts, { episodeId }), [slug, episode]), logCtx(slug, episode));
  return counts && { favorites: counts.favorites, watchlist: counts.watchlist, notes: counts.notes };
}

/** Social-proof counts as of the saved page (the podcast page's Featured Episode). */
export const loadEpisodeStatsCached = cachedRead("stats", { favorites: 0, watchlist: 0, notes: 0 }, (id: string, slug: string, episode: string) => episodeStatsCached(id, slug, episode));

const EMPTY_RATINGS: EpisodeRatings = { average: null, count: 0, reviews: [] };

async function episodeRatingsCached(episodeId: string, slug: string, episode: string): Promise<EpisodeRatings | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("episodeRatings", timed("episodeRatings", () => callService(getEpisodeRatings, { episodeId }), [slug, episode]), logCtx(slug, episode));
}

/** The rating summary (JSON-LD, Reviews subtitle) and the written reviews. */
export const loadEpisodeRatingsCached = cachedRead("ratings", EMPTY_RATINGS, (id: string, slug: string, episode: string) => episodeRatingsCached(id, slug, episode));

async function campaignGuestCached(profileId: string | null, slug: string, episode: string): Promise<CampaignGuest | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("campaignGuest", timed("campaignGuest", () => callService(getCampaignGuest, { profileId }), [slug, episode]), logCtx(slug, episode));
}

/** The fan-funded campaign's guest (hero provenance line, share card). */
export const loadCampaignGuestCached = cachedRead("campaignGuest", null, (id: string | null, slug: string, episode: string) => campaignGuestCached(id, slug, episode));

// ─── Breakdown ──────────────────────────────────────────────────────────────

async function breakdownCached(episodeId: string, slug: string, episode: string): Promise<EpisodeBreakdown | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("breakdown", timed("breakdown", () => callService(getEpisodeBreakdown, { episodeId }), [slug, episode]), logCtx(slug, episode));
}

/** Takeaways, chapters and claims: the waveform's chapter ticks, the Ask suggestions and three sections share it. */
export const loadBreakdownCached = cachedRead("breakdown", { takeaways: [], chapters: [], claims: [] }, (id: string, slug: string, episode: string) => breakdownCached(id, slug, episode));

// ─── Discussion ─────────────────────────────────────────────────────────────

export interface EpisodeCommentRow extends ServiceCommentRow {
  /** "3h ago", as of the read: a cached read dates its rows when it runs (a render cannot read the clock). */
  ago: string;
}

const dated = (rows: ServiceCommentRow[]): EpisodeCommentRow[] => rows.map((row) => ({ ...row, ago: formatTimeAgo(row.created_at) }));

async function commentsCached(episodeId: string, slug: string, episode: string): Promise<EpisodeCommentRow[] | null> {
  "use cache";
  cacheLife("content");
  const rows = await nullOnFailure("comments", timed("comments", () => callService(listEpisodeComments, { episodeId }), [slug, episode]), logCtx(slug, episode));
  return rows && dated(rows);
}

/** The discussion for the saved page (100 newest, like counts, each commenter's rating), and the waveform's markers. */
export const loadCommentsCached = cachedRead("comments", [], (id: string, slug: string, episode: string) => commentsCached(id, slug, episode));

// ─── Per viewer (never shared, never cached) ────────────────────────────────

const SIGNED_OUT: ViewerEpisodeState = { favorite: false, watchlist: false, myRating: null, me: null };

/** The viewer's saves on this episode (nav star, hero pills), their rating (the rail form) and their avatar (the composer). */
export const loadViewerEpisode = cache(async (profileId: string | null, episodeId: string, ...log: Log): Promise<ViewerEpisodeState> => {
  if (!profileId) return SIGNED_OUT;
  return degrade("viewer:episode", callService(getViewerEpisode, { profileId, episodeId }).then((r) => r.data), SIGNED_OUT, ctxOf(log));
});
