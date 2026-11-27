import { and, eq, sql, type SQL } from "drizzle-orm";
import { episodes, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonRows, oneRow, runBundle } from "@/db/bundle";
import { pledgeOfferSharedColumn, pledgeOffersColumn, toPledgeOffersByPair, type PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import {
  campaignGuestColumn,
  campaignGuestIdOf,
  episodeBreakdownColumn,
  episodeCommentsColumn,
  episodeCommentsPage,
  episodeCountsColumn,
  episodeFollowUpsColumn,
  episodeRatingsColumn,
  moreEpisodesColumn,
  showLatestEpisodesPage,
  toCampaignGuest,
  toEpisodeBreakdown,
  toEpisodeComments,
  toEpisodeCounts,
  toEpisodeFollowUps,
  toEpisodeRatings,
  toMoreEpisodes,
  toViewerEpisodeState,
  viewerEpisodeColumn,
  viewerFavoriteEpisodesQuery,
  viewerLikedCommentsQuery,
} from "./pageColumns";
import type { EpisodeCounts, EpisodePageContent, EpisodePageOnward, EpisodeSlugPair, EpisodeViewerBundle } from "./types";

/**
 * THE EPISODE PAGE'S BUNDLES, keyed by the route's two slugs (docs/routes/episode.md, "The bundle
 * map"): each resolves the show and the episode inside its own statement (`episodePageKeys`), so every
 * one starts in the request's first wave, beside the gate. One statement per region group and tier:
 *
 * - `getEpisodePageContent` (content): the breakdown, the ratings and reviews, the discussion and the
 *   campaign guest (the hero's parts, the head, the rail and the sections down to the discussion);
 * - `getEpisodePageOnward` (content): the follow-ups (with their pledge offers) and more from the show
 *   (the last two sections);
 * - `getEpisodeLive` (live, per request): the counts;
 * - `getEpisodeViewer` (viewer, per request): the viewer's saves, rating and avatar, their hearts on
 *   the show's latest episodes and on the discussion's page, and the discussion as of now.
 *
 * Each part is the column the part's own runner reads (`pageColumns.ts`), mapped by the same mapper.
 */

/** The show's and the episode's ids as scalar subqueries on the unique slug indexes, each run once by its statement. */
export function episodePageKeys(db: Db, { podcastSlug, episodeSlug }: EpisodeSlugPair): { podcastId: SQL; episodeId: SQL } {
  const podcastId = sql`(${db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, podcastSlug))})`;
  const episodeId = sql`(${db
    .select({ id: episodes.id })
    .from(episodes)
    .innerJoin(podcasts, eq(podcasts.id, episodes.podcastId))
    .where(and(eq(podcasts.slug, podcastSlug), eq(episodes.slug, episodeSlug)))})`;
  return { podcastId, episodeId };
}

export async function getEpisodePageContent(db: Db, pair: EpisodeSlugPair): Promise<EpisodePageContent> {
  const { episodeId } = episodePageKeys(db, pair);
  const row = await runBundle(db, {
    breakdown: episodeBreakdownColumn(db, episodeId),
    ratings: episodeRatingsColumn(db, episodeId),
    comments: episodeCommentsColumn(db, episodeId),
    campaignGuest: campaignGuestColumn(db, campaignGuestIdOf(db, episodeId)),
  });
  return {
    breakdown: toEpisodeBreakdown(row.breakdown as Parameters<typeof toEpisodeBreakdown>[0]),
    ratings: toEpisodeRatings(row.ratings as Parameters<typeof toEpisodeRatings>[0]),
    comments: toEpisodeComments(row.comments as Parameters<typeof toEpisodeComments>[0]),
    campaignGuest: toCampaignGuest(row.campaignGuest as Parameters<typeof toCampaignGuest>[0]),
  };
}

/**
 * The follow-ups (the show's ranking as a CTE, `ups`, run once) with each one's pledge offer over the same
 * rows (their Nominate links the step the flow opens, with no read after this one), and more from the show.
 */
export async function getEpisodePageOnward(db: Db, pair: EpisodeSlugPair): Promise<EpisodePageOnward> {
  const { podcastId, episodeId } = episodePageKeys(db, pair);
  const ups = db.$with("ups").as(db.select({ rows: episodeFollowUpsColumn(db, podcastId).as("rows") }).from(oneRow));
  const pairs = sql`select (e->>'podcastId')::uuid, (e->>'personId')::uuid from ${ups} u cross join json_array_elements(u.rows) e`;
  const row = await runBundle(
    db,
    {
      followUps: sql`(select u.rows from ${ups} u)`.as("followUps"),
      guestId: campaignGuestIdOf(db, episodeId),
      moreEpisodes: moreEpisodesColumn(db, podcastId, episodeId),
      offers: pledgeOffersColumn(db, pairs).as("offers"),
      offerShared: pledgeOfferSharedColumn(db).as("offerShared"),
    },
    [ups],
  );
  const raw = (row.followUps as Parameters<typeof toEpisodeFollowUps>[0] | null) ?? [];
  const followUps = toEpisodeFollowUps(raw, (row.guestId as string | null) ?? null);
  const byPair = toPledgeOffersByPair(row.offerShared, row.offers);
  const slugToPair = new Map((raw as Array<{ podcastId: string; personId: string; personSlug: string | null }>).map((r) => [r.personSlug, `${r.podcastId}:${r.personId}`]));
  const followUpOffers: Record<string, PledgeOfferInput> = {};
  for (const fu of followUps) {
    const input = byPair[slugToPair.get(fu.profileSlug) ?? ""];
    if (input) followUpOffers[fu.profileSlug] = input;
  }
  return {
    followUps,
    moreEpisodes: toMoreEpisodes(row.moreEpisodes as Parameters<typeof toMoreEpisodes>[0]),
    followUpOffers,
  };
}

export async function getEpisodeLive(db: Db, pair: EpisodeSlugPair): Promise<EpisodeCounts> {
  const { episodeId } = episodePageKeys(db, pair);
  const row = await runBundle(db, { counts: episodeCountsColumn(db, episodeId) });
  return toEpisodeCounts(row.counts as Parameters<typeof toEpisodeCounts>[0]);
}

/** The viewer's own, for the verified viewer (`profileId`): one statement. */
export async function getEpisodeViewer(db: Db, { profileId, ...pair }: EpisodeSlugPair & { profileId: string }): Promise<EpisodeViewerBundle> {
  const { podcastId, episodeId } = episodePageKeys(db, pair);
  const latest = showLatestEpisodesPage(db, podcastId).as("viewer_latest");
  const page = episodeCommentsPage(db, episodeId).as("viewer_comments");
  const row = await runBundle(db, {
    state: viewerEpisodeColumn(db, profileId, episodeId),
    favorites: jsonRows(viewerFavoriteEpisodesQuery(db, profileId, sql`(${db.select({ id: latest.id }).from(latest)})`)),
    liked: jsonRows(viewerLikedCommentsQuery(db, profileId, sql`(${db.select({ id: page.id }).from(page)})`)),
    comments: episodeCommentsColumn(db, episodeId),
  });
  return {
    state: toViewerEpisodeState(row.state as Parameters<typeof toViewerEpisodeState>[0]),
    favoriteEpisodeIds: (row.favorites as Array<{ episodeId: string }>).map((r) => r.episodeId),
    likedCommentIds: (row.liked as Array<{ commentId: string }>).map((r) => r.commentId),
    comments: toEpisodeComments(row.comments as Parameters<typeof toEpisodeComments>[0]),
  };
}
