import { and, count, desc, eq, max, sql, type SQL } from "drizzle-orm";
import { episodeRatings, episodeSaves, episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, type IdRef } from "@/db/bundle";
import type { EpisodeActor, SaveKind, WatchlistItem } from "./types";

/**
 * A FAN'S OWN MARKS ON AN EPISODE: their saves (favorite, listen later) and their rating. The
 * actor is the verified viewer (`guard`).
 */

type SaveInput = EpisodeActor & { episodeId: string; kind: SaveKind };

/** Saves an episode under `kind`; idempotent. */
export async function saveEpisode(db: Db, { episodeId, profileId, kind }: SaveInput): Promise<{ saved: boolean; kind: SaveKind }> {
  await db.insert(episodeSaves).values({ episodeId, profileId, kind }).onConflictDoNothing();
  return { saved: true, kind };
}

/** Removes a save; idempotent. */
export async function unsaveEpisode(db: Db, { episodeId, profileId, kind }: SaveInput): Promise<{ saved: boolean; kind: SaveKind }> {
  await db.delete(episodeSaves).where(and(eq(episodeSaves.episodeId, episodeId), eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, kind)));
  return { saved: false, kind };
}

/** Rates an episode (half stars, 0.5–5) with an optional review; a second rating replaces the first. */
export async function rateEpisode(
  db: Db,
  { episodeId, profileId, stars, review }: EpisodeActor & { episodeId: string; stars: number; review: string | null },
): Promise<{ id: string; stars: number; review: string | null }> {
  const now = new Date().toISOString();
  const [row] = await db
    .insert(episodeRatings)
    .values({ episodeId, profileId, stars: String(stars), review })
    .onConflictDoUpdate({ target: [episodeRatings.episodeId, episodeRatings.profileId], set: { stars: String(stars), review, updatedAt: now } })
    .returning({ id: episodeRatings.id, stars: episodeRatings.stars, review: episodeRatings.review });
  return { id: row.id, stars: Number(row.stars), review: row.review };
}

/**
 * The core of a profile's saved-episode lists: its saves of one `kind`, newest first, each with
 * its episode and podcast (null when the episode has none).
 */
async function listSavedEpisodes(db: Db, { profileId, kind, limit }: { profileId: string; kind: SaveKind; limit: number }): Promise<WatchlistItem[]> {
  return (await savedEpisodesQuery(db, { profileId, kind, limit })).map(toWatchlistItem);
}

/**
 * `listSavedEpisodes`' builder (unawaited, `db/bundle.ts`), in two steps: the page (the saves of one
 * `kind` with their episode and show, newest first, a tie by the episode's id, the first `limit`), then
 * `n` numbering only the page's rows, for a bundle's `jsonRows(q, sql\`s.n\`)`. `profileId` in hand,
 * or an expression the statement resolves (`IdRef`); `limit` a number or an expression. Map with
 * `toWatchlistItem`.
 */
export function savedEpisodesQuery(db: Db, { profileId, kind, limit }: { profileId: IdRef; kind: SaveKind; limit: number | SQL }) {
  const page = db
    .select({
      // The sort key as a timestamp (the JSON-safe `createdAt` is text).
      sortAt: sql<string>`${episodeSaves.createdAt}`.as("sort_at"),
      ...jsonFields({
        createdAt: episodeSaves.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        imageUrl: episodes.imageUrl,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
        podcastImage: podcasts.imageUrl,
      }),
    })
    .from(episodeSaves)
    .innerJoin(episodes, eq(episodes.id, episodeSaves.episodeId))
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, kind)))
    .orderBy(desc(episodeSaves.createdAt), desc(episodes.id))
    .limit(limit as number)
    .as("page");
  return db
    .select({
      createdAt: page.createdAt,
      id: page.id,
      slug: page.slug,
      title: page.title,
      imageUrl: page.imageUrl,
      podcastSlug: page.podcastSlug,
      podcastName: page.podcastName,
      podcastImage: page.podcastImage,
      n: sql<number>`row_number() over (order by ${page.sortAt} desc, ${page.id} desc)`.as("n"),
    })
    .from(page)
    .orderBy(desc(page.sortAt), desc(page.id));
}

/** One `savedEpisodesQuery` row (awaited or from a bundle's JSON) as a saved episode. */
export function toWatchlistItem(raw: unknown): WatchlistItem {
  const r = raw as Record<string, string | null>;
  return {
    created_at: r.createdAt as string,
    episode: {
      id: r.id as string,
      slug: r.slug as string,
      title: r.title as string,
      image_url: r.imageUrl,
      podcast: r.podcastSlug ? { slug: r.podcastSlug, name: r.podcastName ?? "", image_url: r.podcastImage ?? null } : null,
    },
  };
}

/**
 * A profile's watchlist, newest first (24). Private to its owner: callers pass the requester's own
 * profile id, never one from the URL.
 */
export async function listWatchlist(db: Db, { profileId }: { profileId: string }): Promise<{ items: WatchlistItem[] }> {
  return { items: await listSavedEpisodes(db, { profileId, kind: "watchlist", limit: 24 }) };
}

/** A profile's hearted episodes, newest first: public (the profile's shelf, the sidebar's favourites). */
export async function listFavoriteEpisodes(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<WatchlistItem[]> {
  return listSavedEpisodes(db, { profileId, kind: "favorite", limit });
}

/**
 * What a profile's hearted episodes ARE, in one short string: their count and newest save time.
 * Any heart or unheart changes it (see `services/favorites` `getFavoritesStamp`, its pair).
 */
export async function getFavoriteEpisodesStamp(db: Db, { profileId }: { profileId: string }): Promise<string> {
  const [row] = await db
    .select({ n: count(), at: max(episodeSaves.createdAt) })
    .from(episodeSaves)
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, "favorite")));
  return `episodes:${row?.n ?? 0}:${row?.at ?? ""}`;
}
