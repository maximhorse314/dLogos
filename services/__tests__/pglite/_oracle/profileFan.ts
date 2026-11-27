// FROZEN ORACLE (2026-10-21): the fan view's and the viewer's reads as develop read them
// (c5fd003dc: `services/episodes/activity.ts` `getProfileEpisodeActivity` over `saves.ts`
// `listFavoriteEpisodes`, `services/profiles/fanCounts.ts` `getFanVoteCounts`,
// `services/favorites/speakers.ts` `isSpeakerFavorite` over `core.ts` `getFavorite`,
// `services/votes/viewer.ts` `listVotedPodcasts`). Kept only so the parity test proves the refactor
// returns the same bytes. Never import it from app code. See profileOracles.pglite.ts.
import { and, count, countDistinct, desc, eq, or, type SQL } from "drizzle-orm";
import { episodeComments, episodeRatings, episodeSaves, episodes, nominationSignatures as ns, podcasts, speakerFavorites } from "@/db/schema";
import type { Db } from "@/db/client";

// ─── services/episodes/saves.ts (listFavoriteEpisodes) ──────────────────────

async function listSavedEpisodes(db: Db, { profileId, kind, limit }: { profileId: string; kind: "favorite" | "watchlist"; limit: number }) {
  const rows = await db
    .select({
      createdAt: episodeSaves.createdAt,
      id: episodes.id,
      slug: episodes.slug,
      title: episodes.title,
      imageUrl: episodes.imageUrl,
      podcastSlug: podcasts.slug,
      podcastName: podcasts.name,
      podcastImage: podcasts.imageUrl,
    })
    .from(episodeSaves)
    .innerJoin(episodes, eq(episodes.id, episodeSaves.episodeId))
    .leftJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, kind)))
    .orderBy(desc(episodeSaves.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    created_at: r.createdAt,
    episode: {
      id: r.id,
      slug: r.slug,
      title: r.title,
      image_url: r.imageUrl,
      podcast: r.podcastSlug ? { slug: r.podcastSlug, name: r.podcastName ?? "", image_url: r.podcastImage ?? null } : null,
    },
  }));
}

const listFavoriteEpisodes = (db: Db, { profileId, limit }: { profileId: string; limit: number }) => listSavedEpisodes(db, { profileId, kind: "favorite", limit });

// ─── services/episodes/activity.ts ──────────────────────────────────────────

/** A profile's public episode activity: hearted episodes, ratings and comments, `limit` of each, newest first. */
export async function getProfileEpisodeActivity(db: Db, { profileId, limit }: { profileId: string; limit: number }) {
  const [favorites, ratings, notes] = await Promise.all([
    listFavoriteEpisodes(db, { profileId, limit }),
    db
      .select({
        stars: episodeRatings.stars,
        review: episodeRatings.review,
        createdAt: episodeRatings.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
      })
      .from(episodeRatings)
      .innerJoin(episodes, eq(episodes.id, episodeRatings.episodeId))
      .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .where(eq(episodeRatings.profileId, profileId))
      .orderBy(desc(episodeRatings.createdAt))
      .limit(limit),
    db
      .select({
        content: episodeComments.content,
        timestampMs: episodeComments.timestampMs,
        createdAt: episodeComments.createdAt,
        id: episodes.id,
        slug: episodes.slug,
        title: episodes.title,
        imageUrl: episodes.imageUrl,
        podcastSlug: podcasts.slug,
        podcastName: podcasts.name,
        podcastImage: podcasts.imageUrl,
      })
      .from(episodeComments)
      .innerJoin(episodes, eq(episodes.id, episodeComments.episodeId))
      .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
      .where(eq(episodeComments.profileId, profileId))
      .orderBy(desc(episodeComments.createdAt))
      .limit(limit),
  ]);
  return {
    favorites,
    ratings: ratings.map((r) => ({
      stars: Number(r.stars),
      review: r.review,
      created_at: r.createdAt,
      episode: { id: r.id, slug: r.slug, title: r.title, podcast: { slug: r.podcastSlug, name: r.podcastName } },
    })),
    notes: notes.map((n) => ({
      content: n.content,
      timestamp_ms: n.timestampMs,
      created_at: n.createdAt,
      episode: {
        id: n.id,
        slug: n.slug,
        title: n.title,
        image_url: n.imageUrl,
        podcast: { slug: n.podcastSlug, name: n.podcastName, image_url: n.podcastImage },
      },
    })),
  };
}

// ─── services/profiles/fanCounts.ts ─────────────────────────────────────────

/** A fan's two public totals, in one statement: the votes they cast and the distinct nominees. */
export async function getFanVoteCounts(db: Db, { profileId }: { profileId: string }) {
  const [row] = await db
    .select({ votes: count(), nominees: countDistinct(ns.nomineeProfileId) })
    .from(ns)
    .where(and(eq(ns.signerId, profileId), eq(ns.isPublic, true)));
  return { votes: Number(row?.votes ?? 0), nominees: Number(row?.nominees ?? 0) };
}

// ─── services/favorites/speakers.ts (isSpeakerFavorite) over core.ts (getFavorite) ─

/** Has the fan favourited this speaker (by the speaker's profile id)? */
export async function isSpeakerFavorite(db: Db, { profileId, speakerProfileId }: { profileId: string; speakerProfileId: string }): Promise<boolean> {
  const [row] = await db
    .select()
    .from(speakerFavorites)
    .where(and(eq(speakerFavorites.profileId, profileId), eq(speakerFavorites.speakerProfileId, speakerProfileId))!)
    .limit(1);
  return Boolean(row ?? null);
}

// ─── services/votes/viewer.ts (listVotedPodcasts) ───────────────────────────

export interface ViewerKey {
  profileId: string | null;
  email: string | null;
}

function byViewer(viewer: ViewerKey): SQL | null {
  const keys = [viewer.profileId ? eq(ns.signerId, viewer.profileId) : null, viewer.email ? eq(ns.email, viewer.email.toLowerCase()) : null].filter(
    (c): c is SQL => c !== null,
  );
  return keys.length ? (or(...keys) ?? null) : null;
}

/** The shows on which the viewer voted for this person: distinct podcast ids, private signatures included. */
export async function listVotedPodcasts(db: Db, input: { viewer: ViewerKey; nomineeProfileId: string }): Promise<string[]> {
  const signer = byViewer(input.viewer);
  if (!signer) return [];
  const rows = await db
    .selectDistinct({ podcastId: ns.podcastId })
    .from(ns)
    .where(and(eq(ns.nomineeProfileId, input.nomineeProfileId), signer));
  return rows.map((r) => r.podcastId);
}
