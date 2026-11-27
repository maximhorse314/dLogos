import { and, count, eq, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { episodes, nominationCatalysts, nominationUpdates, podcastEmbeddedMedia as media, podcastNominationMetadata as pnm, podcasts, profiles, topics } from "@/db/schema";
import { isTaxonomySatisfied } from "@/constants/taxonomy";

/**
 * WHICH SECTIONS OF ONE PAGE HAVE NO DATA YET: the per-page "already seeded?" checks campaign
 * activation and `POST /seeding/ensure` (ops-runner) use so only what is missing is generated. The
 * admin Seeding Tracker (`seedingOverview`) answers the same kind of boolean across many pages; this
 * answers it for one nomination (podcast + nominee profile id), one speaker or one podcast.
 */

export const NOMINATION_SECTION_IDS = ["why_this_matters", "nomination_tags", "topics_questions", "embedded_media", "updates", "catalysts"] as const;
export const SPEAKER_SECTION_IDS = ["speaker_bio", "speaker_categories", "speaker_socials", "speaker_embedded_media"] as const;
export const PODCAST_SECTION_IDS = [
  "description",
  "categories",
  "host_and_socials",
  "similar_podcasts",
  "podcast_topics_questions",
  "episode_taxonomy",
  "clips_highlights",
  "deep_dives",
] as const;

async function countWhere(db: Db, table: PgTable, where: SQL | undefined): Promise<number> {
  const [row] = await db.select({ n: count() }).from(table).where(where);
  return Number(row?.n ?? 0);
}

const nonEmpty = (value: unknown) => Array.isArray(value) && value.length > 0;

/** Missing nomination sections, keyed by the nominee's profile id (set for handled and X-less nominees alike). */
export async function missingNominationSections(db: Db, { podcastId, profileId }: { podcastId: string; profileId: string }): Promise<string[]> {
  const [[metadata], topicCount, mediaCount, updateCount, catalystCount] = await Promise.all([
    db.select({ whyThisMatters: pnm.whyThisMatters, tags: pnm.tags }).from(pnm).where(and(eq(pnm.podcastId, podcastId), eq(pnm.nomineeProfileId, profileId))).limit(1),
    countWhere(db, topics, and(eq(topics.podcastId, podcastId), eq(topics.speakerProfileId, profileId))),
    countWhere(db, media, and(eq(media.podcastId, podcastId), eq(media.nomineeProfileId, profileId), eq(media.showOnNomination, true))),
    countWhere(db, nominationUpdates, and(eq(nominationUpdates.podcastId, podcastId), eq(nominationUpdates.nomineeProfileId, profileId))),
    countWhere(db, nominationCatalysts, and(eq(nominationCatalysts.podcastId, podcastId), eq(nominationCatalysts.nomineeProfileId, profileId))),
  ]);
  const missing: string[] = [];
  if (!metadata?.whyThisMatters?.trim()) missing.push("why_this_matters");
  // Tags are the only thing this surface seeds (no categories column to protect), so an empty list
  // simply means not yet seeded.
  if (!nonEmpty(metadata?.tags)) missing.push("nomination_tags");
  if (!topicCount) missing.push("topics_questions");
  if (!mediaCount) missing.push("embedded_media");
  if (!updateCount) missing.push("updates");
  if (!catalystCount) missing.push("catalysts");
  return missing;
}

/** Missing speaker sections, keyed by profile id. */
export async function missingSpeakerSections(db: Db, { profileId }: { profileId: string }): Promise<string[]> {
  const [[row], mediaCount] = await Promise.all([
    db.select({ bio: profiles.bio, categories: profiles.categories, tags: profiles.tags, socialLinks: profiles.socialLinks }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
    countWhere(db, media, and(eq(media.nomineeProfileId, profileId), eq(media.showOnSpeaker, true))),
  ]);
  const missing: string[] = [];
  if (!row?.bio?.trim()) missing.push("speaker_bio");
  // "Categories AND tags both present": the section regenerates both from one call, so a
  // categorised-but-untagged speaker re-fires it (there is no tags-only prompt for this surface).
  if (!isTaxonomySatisfied(row?.categories, row?.tags)) missing.push("speaker_categories");
  if (!nonEmpty(row?.socialLinks)) missing.push("speaker_socials");
  if (!mediaCount) missing.push("speaker_embedded_media");
  return missing;
}

/** Missing podcast sections for one podcast. */
export async function missingPodcastSections(db: Db, { podcastId }: { podcastId: string }): Promise<string[]> {
  const [[row], podcastTopicCount, clipCount, deepDiveCount, episodeCount, classifiedCount] = await Promise.all([
    db
      .select({ description: podcasts.description, categories: podcasts.categories, tags: podcasts.tags, socialLinks: podcasts.socialLinks, pageConfig: podcasts.pageConfig })
      .from(podcasts)
      .where(eq(podcasts.id, podcastId))
      .limit(1),
    // Podcast-level topics only: no speaker at all (an X-less nominee's topic has no handle but a
    // profile id, so both must be null).
    countWhere(db, topics, and(eq(topics.podcastId, podcastId), isNull(topics.speakerXHandle), isNull(topics.speakerProfileId))),
    countWhere(db, media, and(eq(media.podcastId, podcastId), eq(media.showOnPodcast, true), eq(media.assetType, "media"))),
    countWhere(db, media, and(eq(media.podcastId, podcastId), eq(media.showOnPodcast, true), eq(media.assetType, "link"))),
    countWhere(db, episodes, eq(episodes.podcastId, podcastId)),
    // The empty-array test for a TEXT[]; a NULL column compares NULL, so it is excluded too.
    countWhere(db, episodes, and(eq(episodes.podcastId, podcastId), ne(episodes.categories, sql`'{}'::text[]`))),
  ]);
  const similar = (row?.pageConfig as { similar_pods?: unknown } | null)?.similar_pods;
  const missing: string[] = [];
  if (!row?.description?.trim()) missing.push("description");
  // "Categories AND tags both present", the same trade-off as the speaker's.
  if (!isTaxonomySatisfied(row?.categories, row?.tags)) missing.push("categories");
  // The section seeds social links only (hosts are added by an admin).
  if (!nonEmpty(row?.socialLinks)) missing.push("host_and_socials");
  if (!nonEmpty(similar)) missing.push("similar_podcasts");
  if (!podcastTopicCount) missing.push("podcast_topics_questions");
  // Missing only when the show HAS episodes and not one is classified: a feedless show has nothing
  // to classify (hydrating its latest episodes would throw), and a partly classified show is not
  // re-seeded over an admin's picks (an explicit `sections` list on /seeding/ensure backfills).
  if (episodeCount > 0 && classifiedCount === 0) missing.push("episode_taxonomy");
  if (!clipCount) missing.push("clips_highlights");
  if (!deepDiveCount) missing.push("deep_dives");
  return missing;
}
