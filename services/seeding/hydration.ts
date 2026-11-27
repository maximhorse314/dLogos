import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodes, podcasts, profiles } from "@/db/schema";

/**
 * WHAT A SEEDING PROMPT IS HYDRATED FROM: the rows ops-runner's `hydrateVariables` turns into prompt
 * variables (the variable resolvers themselves stay with the generation, in ops-runner). Each read
 * is a page subject by id; a missing subject is null, and the caller decides what that means.
 */

export interface SeedPodcastRow {
  name: string | null;
  description: string | null;
  categories: string[] | null;
  host: string | null;
}

export interface SeedProfileRow {
  first_name: string | null;
  last_name: string | null;
  custom_title: string | null;
  bio: string | null;
  categories: string[] | null;
  website: string | null;
  social_links: { name?: string; url?: string }[] | null;
  x_follower_count: number | null;
  wikidata_metadata: Record<string, unknown> | null;
  ai_research: Record<string, unknown> | null;
}

/** One of the show's recent episodes, as the episode-taxonomy prompt shows it. */
export interface SeedEpisodeRow {
  id: string;
  title: string | null;
  description: string | null;
}

export async function getSeedPodcast(db: Db, { podcastId }: { podcastId: string }): Promise<SeedPodcastRow | null> {
  const [row] = await db
    .select({ name: podcasts.name, description: podcasts.description, categories: podcasts.categories, host: podcasts.host })
    .from(podcasts)
    .where(eq(podcasts.id, podcastId))
    .limit(1);
  return row ?? null;
}

export async function getSeedProfile(db: Db, { profileId }: { profileId: string }): Promise<SeedProfileRow | null> {
  const [row] = await db
    .select({
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      custom_title: profiles.customTitle,
      bio: profiles.bio,
      categories: profiles.categories,
      website: profiles.website,
      social_links: profiles.socialLinks,
      x_follower_count: profiles.xFollowerCount,
      wikidata_metadata: profiles.wikidataMetadata,
      ai_research: profiles.aiResearch,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!row) return null;
  return {
    ...row,
    social_links: Array.isArray(row.social_links) ? (row.social_links as SeedProfileRow["social_links"]) : null,
    wikidata_metadata: (row.wikidata_metadata as Record<string, unknown> | null) ?? null,
    ai_research: (row.ai_research as Record<string, unknown> | null) ?? null,
  };
}

/**
 * The show's latest `limit` episodes, newest first. NULLS LAST so an undated row never takes a slot
 * ahead of a dated one; the id tie-break keeps the batch stable between runs (the model echoes these
 * ids back, and a reshuffled batch would make two runs of one section disagree).
 */
export async function listSeedEpisodes(db: Db, { podcastId, limit }: { podcastId: string; limit: number }): Promise<SeedEpisodeRow[]> {
  return db
    .select({ id: episodes.id, title: episodes.title, description: episodes.description })
    .from(episodes)
    .where(eq(episodes.podcastId, podcastId))
    .orderBy(sql`${episodes.datePublished} desc nulls last`, asc(episodes.id))
    .limit(limit);
}
