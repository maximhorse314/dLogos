import { desc, eq, inArray, sql } from "drizzle-orm";
import { podcastFavorites, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { listPodcastCounts } from "@/services/podcasts/counts";
import { rankPodcastNominees } from "@/services/discovery";
import { jsonFields, type IdRef } from "@/db/bundle";
import { addFavorite, favoritesPageQuery, getFavorite, removeFavorite, type FavoriteSpec } from "./core";
import type { FavoritePodcast, FavoritePodcastWithStats } from "./types";

/** A podcast favourite: `podcast_favorites`, keyed by the show. */
export const PODCAST_FAVORITE: FavoriteSpec<typeof podcastFavorites, "podcastId"> = {
  table: podcastFavorites,
  keys: { podcastId: podcastFavorites.podcastId },
};

type PodcastRef = { profileId: string; podcastId: string };
const ref = ({ profileId, podcastId }: PodcastRef) => ({ profileId, target: { podcastId } });

/** Favourite a show (idempotent). Throws `not_found` for a show that does not exist. */
export async function addPodcastFavorite(db: Db, input: PodcastRef): Promise<{ isNew: boolean }> {
  const { isNew } = await addFavorite(db, PODCAST_FAVORITE, ref(input));
  return { isNew };
}

/** Unfavourite a show; `removed: false` when it was not one. */
export async function removePodcastFavorite(db: Db, input: PodcastRef): Promise<{ removed: boolean }> {
  const { removed } = await removeFavorite(db, PODCAST_FAVORITE, ref(input));
  return { removed };
}

/** Has the fan favourited this show? */
export async function isPodcastFavorite(db: Db, input: PodcastRef): Promise<boolean> {
  return Boolean(await getFavorite(db, PODCAST_FAVORITE, ref(input)));
}

/** The fan's favourite shows, newest first: what the cards, stars and pickers draw. One statement (`favoritePodcastsQuery`). */
export async function listFavoritePodcasts(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<FavoritePodcast[]> {
  return (await favoritePodcastsQuery(db, { profileId, limit })).map(toFavoritePodcast);
}

/**
 * `listFavoritePodcasts`' builder (unawaited, `db/bundle.ts`): the fan's newest `limit` favourites
 * (`favoritesPageQuery`) joined to their shows (a favourite whose show is gone is left out), newest
 * first; `n` orders the rows inside a bundle (`jsonRows(q, sql\`s.n\`)`). Map with `toFavoritePodcast`.
 */
export function favoritePodcastsQuery(db: Db, input: { profileId: IdRef; limit: number }) {
  const fav = favoritesPageQuery(db, PODCAST_FAVORITE, input);
  return db
    .select({
      ...jsonFields({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl, host: podcasts.host, favorited_at: fav.createdAt }),
      n: sql<number>`row_number() over (order by ${fav.createdAt} desc, ${fav.id} desc)`.as("n"),
    })
    .from(fav)
    .innerJoin(podcasts, eq(podcasts.id, fav.podcastId))
    .orderBy(desc(fav.createdAt), desc(fav.id));
}

/** One `favoritePodcastsQuery` row (awaited or from a bundle's JSON) as a favourite show. */
export function toFavoritePodcast(raw: Record<string, unknown>): FavoritePodcast {
  const r = raw as unknown as FavoritePodcast;
  return { id: r.id, name: r.name, slug: r.slug, image_url: r.image_url, host: r.host, favorited_at: r.favorited_at };
}

/**
 * The fan's favourite shows with their live numbers and top three nominees (the sidebar): one
 * grouped count for every show, the ranking per show (`rankPodcastNominees`, in parallel) and
 * one read of the top nominees' names.
 */
export async function listFavoritePodcastsWithStats(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<FavoritePodcastWithStats[]> {
  const shows = await listFavoritePodcasts(db, { profileId, limit });
  if (shows.length === 0) return [];
  const [counts, ranked] = await Promise.all([
    listPodcastCounts(db, { podcastIds: shows.map((s) => s.id) }),
    Promise.all(
      shows.map(async (s) => {
        return (await rankPodcastNominees(db, { podcastId: s.id, limit: 3 })).rows;
      }),
    ),
  ]);
  const nomineeIds = Array.from(new Set(ranked.flat().map((r) => r.nominee_profile_id).filter((id): id is string => Boolean(id))));
  const names = nomineeIds.length
    ? await db.select({ id: profiles.id, first_name: profiles.firstName, last_name: profiles.lastName }).from(profiles).where(inArray(profiles.id, nomineeIds))
    : [];
  const nameById = new Map(names.map((n) => [n.id, n]));
  return shows.map((show, i) => ({
    ...show,
    nomineesCount: counts[show.id]?.nominees ?? 0,
    votesCount: counts[show.id]?.votes ?? 0,
    topNominees: ranked[i].map((r) => {
      const name = r.nominee_profile_id ? nameById.get(r.nominee_profile_id) : undefined;
      return { first_name: name?.first_name ?? null, last_name: name?.last_name ?? null, x_handle: r.x_handle, votes: Number(r.total_count) || 0 };
    }),
  }));
}
