import { desc, eq, sql } from "drizzle-orm";
import { nominationFavorites, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonObject, type IdRef } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles/resolve";
import { addFavorite, favoriteQuery, favoritesPageQuery, removeFavorite, type FavoriteSpec } from "./core";
import type { NominationFavorite } from "./types";

/** A nomination favourite: `nomination_favorites`, keyed by the (show, nominee) pair, X-less safe. */
export const NOMINATION_FAVORITE: FavoriteSpec<typeof nominationFavorites, "podcastId" | "nomineeProfileId"> = {
  table: nominationFavorites,
  keys: { podcastId: nominationFavorites.podcastId, nomineeProfileId: nominationFavorites.nomineeProfileId },
};

type Row = typeof nominationFavorites.$inferSelect;
type Pair = { profileId: string; podcastId: string; nomineeProfileId: string };

const toFavorite = (row: Row): NominationFavorite => ({
  id: row.id,
  profile_id: row.profileId,
  podcast_id: row.podcastId,
  nominee_profile_id: row.nomineeProfileId,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
});

const pairRef = ({ profileId, podcastId, nomineeProfileId }: Pair) => ({ profileId, target: { podcastId, nomineeProfileId } });

/** The nominee a slug or handle names; `not_found` when nobody matches. */
async function nomineeOf(db: Db, identifier: string): Promise<string> {
  const person = await resolvePerson(db, identifier);
  if (!person) throw new AppError("not_found", { details: { identifier } });
  return person.id;
}

/**
 * Star a nomination (idempotent): by the nominee's id when the caller has it (the nomination page:
 * one statement, the foreign key vouches for it), else by their slug or handle. Throws `not_found`
 * for an unknown show or nominee.
 */
export async function addNominationFavorite(
  db: Db,
  { profileId, podcastId, identifier, nomineeProfileId: known }: { profileId: string; podcastId: string; identifier: string; nomineeProfileId?: string },
): Promise<{ favorite: NominationFavorite; isNew: boolean }> {
  const nomineeProfileId = known ?? (await nomineeOf(db, identifier));
  const { favorite, isNew } = await addFavorite(db, NOMINATION_FAVORITE, pairRef({ profileId, podcastId, nomineeProfileId }));
  return { favorite: toFavorite(favorite), isNew };
}

/** The star a vote leaves: the same idempotent write by profile id, racing the fan's own star safely. */
export async function ensureNominationFavorite(db: Db, pair: Pair): Promise<{ isNew: boolean }> {
  const { isNew } = await addFavorite(db, NOMINATION_FAVORITE, pairRef(pair));
  return { isNew };
}

/** Unstar a nomination, by the nominee's id when the caller has it, else by slug or handle; `removed: false` when it was not starred. */
export async function removeNominationFavorite(
  db: Db,
  { profileId, podcastId, identifier, nomineeProfileId: known }: { profileId: string; podcastId: string; identifier: string; nomineeProfileId?: string },
): Promise<{ removed: boolean }> {
  const nomineeProfileId = known ?? (await nomineeOf(db, identifier));
  const { removed } = await removeFavorite(db, NOMINATION_FAVORITE, pairRef({ profileId, podcastId, nomineeProfileId }));
  return { removed };
}

/** Has the fan starred this pair? */
export async function isNominationFavorite(db: Db, pair: Pair): Promise<boolean> {
  return (await nominationFavoriteQuery(db, pair)).length > 0;
}

/** Has the fan starred this pair? As a builder (`favoriteQuery`), for a bundle's `exists (...)`. */
export function nominationFavoriteQuery(db: Db, { profileId, podcastId, nomineeProfileId }: { profileId: string; podcastId: IdRef; nomineeProfileId: IdRef }) {
  return favoriteQuery(db, NOMINATION_FAVORITE, { profileId, target: { podcastId, nomineeProfileId } });
}

/** The fan's starred nominations, newest first, each with its show and nominee. One statement (`nominationFavoritesQuery`). */
export async function listNominationFavorites(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<NominationFavorite[]> {
  return (await nominationFavoritesQuery(db, { profileId, limit })).map(toNominationFavorite);
}

/**
 * `listNominationFavorites`' builder (unawaited, `db/bundle.ts`, usable as a CTE): the fan's newest
 * `limit` stars (`favoritesPageQuery`, `created_at desc, id desc`), each with its show (`podcast`: id,
 * name, slug, image_url) and nominee (`nominee`: id, slug, first_name, last_name, x_handle, image_url),
 * null when gone; `n` orders the rows inside a bundle. Map with `toNominationFavorite`.
 */
export function nominationFavoritesQuery(db: Db, input: { profileId: IdRef; limit: number }) {
  const fav = favoritesPageQuery(db, NOMINATION_FAVORITE, input);
  return db
    .select({
      ...jsonFields({
        id: fav.id,
        profile_id: fav.profileId,
        podcast_id: fav.podcastId,
        nominee_profile_id: fav.nomineeProfileId,
        created_at: fav.createdAt,
        updated_at: fav.updatedAt,
      }),
      podcast: sql`case when ${podcasts.id} is not null then ${jsonObject({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl })} end`.as("podcast"),
      nominee: sql`case when ${profiles.id} is not null then ${jsonObject({
        id: profiles.id,
        slug: profiles.slug,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        x_handle: profiles.xHandle,
        image_url: profiles.imageUrl,
      })} end`.as("nominee"),
      n: sql<number>`row_number() over (order by ${fav.createdAt} desc, ${fav.id} desc)`.as("n"),
    })
    .from(fav)
    .leftJoin(podcasts, eq(podcasts.id, fav.podcastId))
    .leftJoin(profiles, eq(profiles.id, fav.nomineeProfileId))
    .orderBy(desc(fav.createdAt), desc(fav.id));
}

type NomineeRaw = { id: string; slug: string | null; first_name: string | null; last_name: string | null; x_handle: string | null; image_url: string | null };

/** One `nominationFavoritesQuery` row (awaited or from a bundle's JSON) as a starred nomination. */
export function toNominationFavorite(raw: Record<string, unknown>): NominationFavorite {
  const n = raw.nominee as NomineeRaw | null;
  return {
    id: raw.id as string,
    profile_id: raw.profile_id as string,
    podcast_id: raw.podcast_id as string,
    nominee_profile_id: raw.nominee_profile_id as string,
    created_at: raw.created_at as string,
    updated_at: raw.updated_at as string,
    podcast: (raw.podcast as NominationFavorite["podcast"]) ?? null,
    nominee: n
      ? { id: n.id, slug: n.slug, first_name: n.first_name ?? undefined, last_name: n.last_name ?? undefined, x_handle: n.x_handle ?? undefined, image_url: n.image_url ?? undefined }
      : null,
  } as NominationFavorite;
}
