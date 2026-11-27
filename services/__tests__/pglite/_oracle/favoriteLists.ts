// FROZEN ORACLE (2026-10-21, base c5fd003dc): the favourites lists before their one-statement builders
// (`favoritePodcastsQuery`, `speakerFavoritesQuery`, `nominationFavoritesQuery`), kept only so
// feedBuilders.pglite.ts proves the refactored reads return the same bytes. Never import it from app code.
import { and, eq, inArray, or } from "drizzle-orm";
import { nominationFavorites, podcasts, profiles, speakerFavorites } from "@/db/schema";
import type { Db } from "@/db/client";
import { NOMINATION_FAVORITE, PODCAST_FAVORITE, SPEAKER_FAVORITE } from "@/services/favorites";
import type { FavoritePodcast, FavoriteSpeaker, NominationFavorite, SpeakerFavorite } from "@/services/favorites/types";
import { listFavorites } from "./favoritesCore";

/** The fan's favourite shows, newest first: what the cards, stars and pickers draw. */
export async function listFavoritePodcasts(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<FavoritePodcast[]> {
  const { rows } = await listFavorites(db, PODCAST_FAVORITE, { profileId, limit });
  if (rows.length === 0) return [];
  const shows = await db
    .select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl, host: podcasts.host })
    .from(podcasts)
    .where(inArray(podcasts.id, rows.map((r) => r.podcastId)));
  const byId = new Map(shows.map((s) => [s.id, s]));
  return rows.flatMap((r) => {
    const show = byId.get(r.podcastId);
    return show ? [{ ...show, favorited_at: r.createdAt }] : [];
  });
}

type Row = typeof speakerFavorites.$inferSelect;

const toFavorite = (row: Row, speaker?: FavoriteSpeaker): SpeakerFavorite => ({
  id: row.id,
  profile_id: row.profileId,
  speaker_profile_id: row.speakerProfileId,
  x_handle: row.xHandle,
  comment: row.comment ?? undefined,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
  ...(speaker ? { speaker } : {}),
});

const speakerColumns = {
  id: profiles.id,
  slug: profiles.slug,
  first_name: profiles.firstName,
  last_name: profiles.lastName,
  x_handle: profiles.xHandle,
  bio: profiles.bio,
  image_url: profiles.imageUrl,
};

const asSpeaker = (row: { [K in keyof typeof speakerColumns]: string | null }): FavoriteSpeaker => ({
  id: row.id ?? undefined,
  slug: row.slug,
  first_name: row.first_name ?? undefined,
  last_name: row.last_name ?? undefined,
  x_handle: row.x_handle ?? undefined,
  bio: row.bio ?? undefined,
  image_url: row.image_url ?? undefined,
});

/**
 * The fan's favourite speakers, newest first, each with its profile. A legacy row without the
 * profile key is matched by handle (a reserved or KOL profile).
 */
export async function listSpeakerFavorites(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<SpeakerFavorite[]> {
  const { rows } = await listFavorites(db, SPEAKER_FAVORITE, { profileId, limit });
  if (rows.length === 0) return [];
  const ids = Array.from(new Set(rows.map((r) => r.speakerProfileId).filter((id): id is string => Boolean(id))));
  const legacyHandles = Array.from(new Set(rows.filter((r) => !r.speakerProfileId && r.xHandle).map((r) => r.xHandle as string)));
  const [byId, byHandle] = await Promise.all([
    ids.length ? db.select(speakerColumns).from(profiles).where(inArray(profiles.id, ids)) : [],
    legacyHandles.length
      ? db
          .select(speakerColumns)
          .from(profiles)
          .where(and(inArray(profiles.xHandle, legacyHandles), or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol"))))
      : [],
  ]);
  const idMap = new Map(byId.map((p) => [p.id, asSpeaker(p)]));
  const handleMap = new Map(byHandle.map((p) => [p.x_handle, asSpeaker(p)]));
  return rows.map((r) => toFavorite(r, (r.speakerProfileId && idMap.get(r.speakerProfileId)) || (r.xHandle ? handleMap.get(r.xHandle) : undefined)));
}

type NominationRow = typeof nominationFavorites.$inferSelect;

const toNominationFavorite = (row: NominationRow): NominationFavorite => ({
  id: row.id,
  profile_id: row.profileId,
  podcast_id: row.podcastId,
  nominee_profile_id: row.nomineeProfileId,
  created_at: row.createdAt,
  updated_at: row.updatedAt,
});

/** The fan's starred nominations, newest first, each with its show and nominee. */
export async function listNominationFavorites(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<NominationFavorite[]> {
  const { rows } = await listFavorites(db, NOMINATION_FAVORITE, { profileId, limit });
  if (rows.length === 0) return [];
  const [shows, nominees] = await Promise.all([
    db
      .select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, image_url: podcasts.imageUrl })
      .from(podcasts)
      .where(inArray(podcasts.id, Array.from(new Set(rows.map((r) => r.podcastId))))),
    db
      .select({ id: profiles.id, slug: profiles.slug, first_name: profiles.firstName, last_name: profiles.lastName, x_handle: profiles.xHandle, image_url: profiles.imageUrl })
      .from(profiles)
      .where(inArray(profiles.id, Array.from(new Set(rows.map((r) => r.nomineeProfileId))))),
  ]);
  const showById = new Map(shows.map((s) => [s.id, s]));
  const nomineeById = new Map(nominees.map((n) => [n.id, n]));
  return rows.map((r) => {
    const n = nomineeById.get(r.nomineeProfileId);
    return {
      ...toNominationFavorite(r),
      podcast: showById.get(r.podcastId) ?? null,
      nominee: n
        ? { id: n.id, slug: n.slug, first_name: n.first_name ?? undefined, last_name: n.last_name ?? undefined, x_handle: n.x_handle ?? undefined, image_url: n.image_url ?? undefined }
        : null,
    };
  });
}
