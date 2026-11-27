import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { runBundle } from "@/db/bundle";
import {
  campaignGuestColumn,
  episodeBreakdownColumn,
  episodeCommentsColumn,
  episodeFollowUpsColumn,
  episodeRatingsColumn,
  moreEpisodesColumn,
  toCampaignGuest,
  toEpisodeBreakdown,
  toEpisodeComments,
  toEpisodeFollowUps,
  toEpisodeRatings,
  toMoreEpisodes,
} from "./pageColumns";
import type { CampaignGuest, EpisodeBreakdown, EpisodeCommentRow, EpisodeFollowUp, EpisodeRatings, EpisodeSubject, MoreEpisode } from "./types";

/**
 * THE EPISODE PAGE'S READS AFTER THE GATE, by id, one statement each: the runners over the builders
 * in `pageColumns.ts` (the episode page reads them by its slugs in `pageBundle.ts`; the podcast page's
 * Featured Episode reads these). Plain reads: the callers add the cache tier and degrade a failure to
 * the section's empty shape.
 */

/** One column, one statement. */
async function one(db: Db, column: ReturnType<typeof sql>): Promise<unknown> {
  return (await runBundle(db, { value: column })).value;
}

/** The rating summary (average to one decimal, count) and the 20 newest written reviews. */
export async function getEpisodeRatings(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeRatings> {
  return toEpisodeRatings((await one(db, episodeRatingsColumn(db, episodeId))) as Parameters<typeof toEpisodeRatings>[0]);
}

/** The fan-funded campaign's guest (hero provenance line, share card); null without one. */
export async function getCampaignGuest(db: Db, { profileId }: { profileId: string | null }): Promise<CampaignGuest | null> {
  if (!profileId) return null;
  return toCampaignGuest((await one(db, campaignGuestColumn(db, profileId))) as Parameters<typeof toCampaignGuest>[0]);
}

/** Takeaways, chapters and fact-checked claims. */
export async function getEpisodeBreakdown(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeBreakdown> {
  return toEpisodeBreakdown((await one(db, episodeBreakdownColumn(db, episodeId))) as Parameters<typeof toEpisodeBreakdown>[0]);
}

/**
 * The discussion: the 100 newest comments, each with its like count and its author's rating of
 * this episode. The viewer's own likes are `listViewerLikedComments`.
 */
export async function listEpisodeComments(db: Db, { episodeId }: EpisodeSubject): Promise<EpisodeCommentRow[]> {
  return toEpisodeComments((await one(db, episodeCommentsColumn(db, episodeId))) as Parameters<typeof toEpisodeComments>[0]);
}

/** "More from this show": the show's twelve newest synced episodes, less this one. */
export async function listMoreEpisodes(db: Db, { podcastId, episodeId }: { podcastId: string; episodeId: string }): Promise<MoreEpisode[]> {
  return toMoreEpisodes((await one(db, moreEpisodesColumn(db, podcastId, episodeId))) as Parameters<typeof toMoreEpisodes>[0]);
}

/**
 * "Keep the conversation going": the show's top nominees (by signatures) minus the campaign guest
 * this episode delivered, three at most, with their name, photo and a short pitch from their bio.
 */
export async function listEpisodeFollowUps(
  db: Db,
  { podcastId, campaignGuestProfileId }: { podcastId: string; campaignGuestProfileId: string | null },
): Promise<EpisodeFollowUp[]> {
  return toEpisodeFollowUps((await one(db, episodeFollowUpsColumn(db, podcastId))) as Parameters<typeof toEpisodeFollowUps>[0], campaignGuestProfileId);
}
