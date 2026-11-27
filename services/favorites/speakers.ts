import { desc, eq, sql } from "drizzle-orm";
import { profiles, speakerFavorites } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles/resolve";
import { jsonFields, jsonObject, type IdRef } from "@/db/bundle";
import { addFavorite, favoritesPageQuery, getFavorite, removeFavorite, type FavoriteSpec } from "./core";
import type { FavoriteSpeaker, SpeakerFavorite } from "./types";

/**
 * A speaker favourite: `speaker_favorites`, keyed by the speaker's profile id (an X-less speaker
 * has no handle); the handle is stored beside it for the legacy handle-keyed reads.
 */
export const SPEAKER_FAVORITE: FavoriteSpec<typeof speakerFavorites, "speakerProfileId"> = {
  table: speakerFavorites,
  keys: { speakerProfileId: speakerFavorites.speakerProfileId },
};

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

/** The speaker a slug or handle names; `not_found` when nobody matches. */
async function speakerOf(db: Db, identifier: string) {
  const person = await resolvePerson(db, identifier);
  if (!person) throw new AppError("not_found", { details: { identifier } });
  return person;
}

/** Favourite a speaker by slug or handle (idempotent). Throws `not_found` for an unknown speaker. */
export async function addSpeakerFavorite(
  db: Db,
  { profileId, identifier, comment }: { profileId: string; identifier: string; comment?: string },
): Promise<{ favorite: SpeakerFavorite; isNew: boolean }> {
  const speaker = await speakerOf(db, identifier);
  const { favorite, isNew } = await addFavorite(db, SPEAKER_FAVORITE, {
    profileId,
    target: { speakerProfileId: speaker.id },
    extra: { xHandle: speaker.x_handle, comment: comment || null },
  });
  return { favorite: toFavorite(favorite), isNew };
}

/** Unfavourite a speaker by slug or handle; `removed: false` when they were not one. */
export async function removeSpeakerFavorite(
  db: Db,
  { profileId, identifier }: { profileId: string; identifier: string },
): Promise<{ removed: boolean; favorite: SpeakerFavorite | null }> {
  const speaker = await speakerOf(db, identifier);
  const { removed, favorite } = await removeFavorite(db, SPEAKER_FAVORITE, { profileId, target: { speakerProfileId: speaker.id } });
  return { removed, favorite: favorite ? toFavorite(favorite) : null };
}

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

/** Has the fan favourited this speaker (by the speaker's profile id)? */
export async function isSpeakerFavorite(db: Db, { profileId, speakerProfileId }: { profileId: string; speakerProfileId: string }): Promise<boolean> {
  return Boolean(await getFavorite(db, SPEAKER_FAVORITE, { profileId, target: { speakerProfileId } }));
}

/** The fan's favourite row for one speaker (slug or handle), with the speaker; null when not one. */
export async function getSpeakerFavorite(db: Db, { profileId, identifier }: { profileId: string; identifier: string }): Promise<SpeakerFavorite | null> {
  const speaker = await resolvePerson(db, identifier);
  if (!speaker) return null;
  const row = await getFavorite(db, SPEAKER_FAVORITE, { profileId, target: { speakerProfileId: speaker.id } });
  return row
    ? toFavorite(row, asSpeaker({ id: speaker.id, slug: speaker.slug, first_name: speaker.first_name, last_name: speaker.last_name, x_handle: speaker.x_handle, bio: speaker.bio, image_url: speaker.image_url }))
    : null;
}

/**
 * The fan's favourite speakers, newest first, each with its profile. A legacy row without the
 * profile key is matched by handle (a reserved or KOL profile). One statement (`speakerFavoritesQuery`).
 */
export async function listSpeakerFavorites(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<SpeakerFavorite[]> {
  return (await speakerFavoritesQuery(db, { profileId, limit })).map(toSpeakerFavorite);
}

/** A speaker as the favourite carries it (`speakerColumns`), one JSON object. */
const speakerJson = jsonObject(speakerColumns);

/**
 * `listSpeakerFavorites`' builder (unawaited, `db/bundle.ts`): the fan's newest `limit` speaker
 * favourites (`favoritesPageQuery`), each with its speaker (`speaker`): by the row's profile key, else,
 * on a legacy row without one, the reserved or KOL profile with the row's handle (the lowest id when
 * several share it); null when nobody matches. `n` orders the rows inside a bundle. Map with
 * `toSpeakerFavorite`.
 */
export function speakerFavoritesQuery(db: Db, input: { profileId: IdRef; limit: number }) {
  const fav = favoritesPageQuery(db, SPEAKER_FAVORITE, input);
  const byId = sql`(select ${speakerJson} from ${profiles} where ${profiles.id} = ${fav.speakerProfileId})`;
  const byHandle = sql`(select ${speakerJson} from ${profiles} where ${profiles.xHandle} = ${fav.xHandle} and (${profiles.profileType} = 'reserved' or ${profiles.nodeType} = 'kol') order by ${profiles.id} limit 1)`;
  return db
    .select({
      ...jsonFields({
        id: fav.id,
        profile_id: fav.profileId,
        speaker_profile_id: fav.speakerProfileId,
        x_handle: fav.xHandle,
        comment: fav.comment,
        created_at: fav.createdAt,
        updated_at: fav.updatedAt,
      }),
      speaker: sql`case when ${fav.speakerProfileId} is not null then ${byId} when ${fav.xHandle} is not null then ${byHandle} end`.as("speaker"),
      n: sql<number>`row_number() over (order by ${fav.createdAt} desc, ${fav.id} desc)`.as("n"),
    })
    .from(fav)
    .orderBy(desc(fav.createdAt), desc(fav.id));
}

/** One `speakerFavoritesQuery` row (awaited or from a bundle's JSON) as a speaker favourite. */
export function toSpeakerFavorite(raw: Record<string, unknown>): SpeakerFavorite {
  const speaker = raw.speaker as { [K in keyof typeof speakerColumns]: string | null } | null;
  return toFavorite(
    {
      id: raw.id as string,
      profileId: raw.profile_id as string,
      speakerProfileId: (raw.speaker_profile_id as string | null) ?? null,
      xHandle: (raw.x_handle as string | null) ?? null,
      comment: (raw.comment as string | null) ?? null,
      createdAt: raw.created_at as string,
      updatedAt: raw.updated_at as string,
    },
    speaker ? asSpeaker(speaker) : undefined,
  );
}
