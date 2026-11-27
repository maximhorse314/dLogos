import { desc, eq } from "drizzle-orm";
import { podcastFavorites, podcasts, profiles, speakerFavorites } from "@/db/schema";
import type { Db } from "@/db/client";
import type { FavoriteSlugs } from "./types";

/**
 * A fan's favourite speakers and shows as slugs, newest favourite first (the first `limit` of
 * each): what seeds the nominate picker's Favorites tab. A favourite without a slug drops out.
 */
export async function listFavoriteSlugs(db: Db, { profileId, limit }: { profileId: string; limit: number }): Promise<FavoriteSlugs> {
  const [speakers, shows] = await Promise.all([
    db
      .select({ slug: profiles.slug })
      .from(speakerFavorites)
      .innerJoin(profiles, eq(profiles.id, speakerFavorites.speakerProfileId))
      .where(eq(speakerFavorites.profileId, profileId))
      .orderBy(desc(speakerFavorites.createdAt))
      .limit(limit),
    db
      .select({ slug: podcasts.slug })
      .from(podcastFavorites)
      .innerJoin(podcasts, eq(podcasts.id, podcastFavorites.podcastId))
      .where(eq(podcastFavorites.profileId, profileId))
      .orderBy(desc(podcastFavorites.createdAt))
      .limit(limit),
  ]);
  const slugs = (rows: { slug: string | null }[]) => Array.from(new Set(rows.map((r) => r.slug).filter((s): s is string => Boolean(s))));
  return { speakers: slugs(speakers), shows: slugs(shows) };
}
