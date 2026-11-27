import { and, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonFields, jsonOne, jsonRows, runBundle, type IdRef } from "@/db/bundle";
import { nominationListColumns, toNominationListRow, type RawNominationListRow } from "@/services/nominations/lists";
import { hiddenPairsQuery, toHiddenPair } from "@/services/nominations/hidden";
import type { HiddenPair, NominationListRow } from "@/services/nominations/types";
import { NEWEST_ORDER, newestSignaturesQuery, toListedSignature } from "@/services/votes/reads";
import type { ListedSignature, ViewerKey } from "@/services/votes/types";
import { toViewerNominees, viewerNomineesQuery } from "@/services/votes/viewer";
import { nominationPledgeTotalsQuery, toNominationPledgeTotalsRow, type NominationPledgeTotalsRow } from "@/services/pledges/public";
import { pledgeOfferPairColumn, pledgeOfferSharedColumn, toPledgeOfferInput, type PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import { paidBoostRowsQuery, toNominationBoostRow, type NominationBoostRow } from "@/services/boosts/reads";
import { topicRowsJson, topicSpeakerNamesQuery, topicTabCountsQuery, toTopicTabCounts, showTopicSpeakerHandles, type TopicFilter, type TopicsWithStatsQuery, type TopicTabCounts, type TopicWithStatsRow } from "@/services/topics/reads";
import { toVoicesPage, voicesPageColumns, type VoicesPage, type VoicesRaw } from "@/services/media/embedded";
import { FEATURED_ORDER, featuredEpisodesQuery } from "@/services/episodes/featured";
import { PROCESSED_ORDER, processedEpisodesQuery, rssEpisodesColumns, toProcessedEpisode } from "@/services/episodes/catalog";
import {
  campaignGuestColumn,
  episodeBreakdownColumn,
  episodeCommentsColumn,
  episodeCountsColumn,
  episodeRatingsColumn,
  toCampaignGuest,
  toEpisodeBreakdown,
  toEpisodeComments,
  toEpisodeCounts,
  toEpisodeRatings,
  toViewerEpisodeState,
  viewerEpisodeColumn,
} from "@/services/episodes/pageColumns";
import { toEpisode } from "@/services/episodes/rows";
import type { CampaignGuest, EpisodeBreakdown, EpisodeCommentRow, EpisodeCounts, EpisodeRatings, ViewerEpisodeState } from "@/services/episodes/types";
import { favoriteQuery } from "@/services/favorites/core";
import { PODCAST_FAVORITE } from "@/services/favorites/podcasts";
import { episodeSaves, episodes, podcasts } from "@/db/schema";
import { playColumns, toPlay, type Play } from "@/services/spin/play";
import { podcastActivityColumn, toActivityPage } from "@/services/discovery";
import type { ActivityPage } from "@/services/discovery/types";
import { PODCAST_ACTIVITY_LIMIT } from "@/lib/podcast/defaults";
import type { Episode } from "@/interfaces/episode";
import type { RssEpisode } from "@/interfaces/podcast";
import { podcastCardsQuery, podcastCountsColumns, toPodcastCards, toPodcastCounts } from "./counts";
import { podcastTopFansQuery, TOP_FANS_ORDER, toTopFan } from "./bundle";
import { podcastHeroSwitch, podcastSectionShown, similarPodSlugs } from "./layout";
import type { PodcastBundleTopFan, PodcastCard, PodcastCounts } from "./types";

/**
 * THE PODCAST PAGE'S BUNDLES (docs/routes/podcast.md, "The bundle map"): one statement per region group
 * and tier, each keyed by the route's slug (the show's id resolved inside the statement,
 * `podcastBySlug`), so every one starts in the request's first wave beside the gate. A section's part is
 * read only where the show's layout shows it (`layout.ts`, the layout read inside the statement). Each
 * part is its owning service's builder, mapped by the mapper its runner uses; a runner here takes the
 * show's id instead (a Server Action bound to the page's show).
 *
 * - `getPodcastBoard` (content): the guest board's first page with each row's newest faces and pledge
 *   offer (its Vote's step), the show's money rows, the hidden pairs (the pledge line's total), Featured
 *   Fans, the hero's topics card;
 * - `getPodcastEpisodes` (content): the Featured Episode with its counts, ratings, campaign guest,
 *   breakdown and discussion, the latest episodes, the processed ones;
 * - `getPodcastSections` (content): Community Highlights' and Topics & Questions' first pages (with the
 *   tab counts and the rows' speaker names), "You Might Also Like" cards, the show's Spin and Swipe;
 * - `getPodcastLive` (live): the stats line's counts, the pledge line's money rows and hidden pairs, the
 *   activity feed's first page (the live band, the welcome's chips);
 * - `getPodcastViewer` (viewer): the star, the board's Voted marks, the episode hearts, the Featured
 *   Episode's saves.
 */

/** The show's id by its slug, as a scalar subquery on the unique slug index, run once by its statement. */
export const podcastBySlug = (slug: string): SQL => sql`(select ${podcasts.id} from ${podcasts} where ${eq(podcasts.slug, slug)})`;

/** A show: by its id (an action bound to the page's show) or its slug (a page's first wave). */
export type PodcastPageRef = { podcastId: string } | { podcastSlug: string };
const showOf = (ref: PodcastPageRef): IdRef => ("podcastId" in ref ? ref.podcastId : podcastBySlug(ref.podcastSlug));

/** A part only where `when` holds, else JSON null (a section the layout hides is not read). */
const onlyIf = (when: SQL<boolean>, part: SQL): SQL => sql`case when ${when} then ${part} end`;

// ─── The board (content) ────────────────────────────────────────────────────

/** Faces per board row (`V3` board's voter stack). */
export const BOARD_VOTERS_PER_ROW = 4;

/** The hero's topics card: the top three user-sourced topics by votes (`/api/v2/topics?source=user&sort=most_upvoted`). */
const heroTopicsQuery = (podcastId: IdRef): TopicsWithStatsQuery => ({ podcastId, sort: "most_upvoted", trendingDays: 7, limit: 3, source: "user" });

export interface PodcastBoardQuery {
  /** The board's first `limit` rows (a "Load more" re-reads from the top). */
  limit: number;
  /** The page's own first read: also the hidden pairs, Featured Fans and the hero's topics card. */
  extras: boolean;
}

export interface PodcastBoard {
  /** Each row with its newest faces and its pledge offer's facts (the Vote links the step the flow opens). */
  rows: (NominationListRow & { voters: ListedSignature[]; pledgeOffer: PledgeOfferInput | null })[];
  /** The show's nominees, for "Load more". */
  total: number;
  /** The show's countable pledge money per nomination (`listNominationPledgeTotals`'s rows). */
  pledges: NominationPledgeTotalsRow[];
  /** The show's paid boosts (`listPaidBoostRows`' rows). */
  boosts: NominationBoostRow[];
  /** `extras` only: the show's hidden pairs, Featured Fans (null when no region shows them) and the hero's topics (null when off). */
  hidden: HiddenPair[] | null;
  topFans: PodcastBundleTopFan[] | null;
  heroTopics: TopicWithStatsRow[] | null;
}

export function podcastBoardColumns(db: Db, podcastId: IdRef, { limit, extras }: PodcastBoardQuery): Record<string, SQL> {
  const perRow = (pair: { podcastId: SQL; nomineeProfileId: SQL }) => ({
    voters: jsonRows(newestSignaturesQuery(db, { pair, perPair: BOARD_VOTERS_PER_ROW }), NEWEST_ORDER).as("voters"),
    offer: pledgeOfferPairColumn(db, pair).as("offer"),
  });
  return {
    ...nominationListColumns(db, { podcastId }, { limit }, perRow),
    board_offer: pledgeOfferSharedColumn(db),
    board_pledges: jsonRows(nominationPledgeTotalsQuery(db, { podcastIds: [podcastId] })),
    board_boosts: jsonRows(paidBoostRowsQuery(db, { podcastIds: [podcastId] })),
    ...(extras
      ? {
          board_hidden: jsonRows(hiddenPairsQuery(db, { podcastId })),
          board_fans: onlyIf(sql`(${podcastHeroSwitch(podcastId, "show_top_fans")} or ${podcastSectionShown(podcastId, "community")})`, jsonRows(podcastTopFansQuery(db, podcastId), TOP_FANS_ORDER)),
          board_topics: onlyIf(podcastHeroSwitch(podcastId, "show_topics_questions"), topicRowsJson(db, heroTopicsQuery(podcastId))),
        }
      : {}),
  };
}

type Raw = Record<string, unknown>;
const list = <T>(raw: unknown): T[] => (raw as T[] | null) ?? [];

export function toPodcastBoard(raw: Raw): PodcastBoard {
  return {
    rows: list<RawNominationListRow & { voters: unknown; offer: unknown }>(raw.list_rows).map((r) => ({
      ...toNominationListRow(r),
      voters: list<Parameters<typeof toListedSignature>[0]>(r.voters).map(toListedSignature),
      pledgeOffer: toPledgeOfferInput(raw.board_offer, r.offer),
    })),
    total: Number(raw.list_total ?? 0),
    pledges: list<Parameters<typeof toNominationPledgeTotalsRow>[0]>(raw.board_pledges).map(toNominationPledgeTotalsRow),
    boosts: list<Parameters<typeof toNominationBoostRow>[0]>(raw.board_boosts).map(toNominationBoostRow),
    hidden: raw.board_hidden === undefined ? null : list<Parameters<typeof toHiddenPair>[0]>(raw.board_hidden).map(toHiddenPair),
    topFans: raw.board_fans == null ? null : list<Parameters<typeof toTopFan>[0]>(raw.board_fans).map(toTopFan),
    heroTopics: raw.board_topics == null ? null : list<{ row: TopicWithStatsRow }>(raw.board_topics).map((r) => r.row),
  };
}

/** The board: one statement. */
export async function getPodcastBoard(db: Db, query: PodcastPageRef & PodcastBoardQuery): Promise<PodcastBoard> {
  return toPodcastBoard(await runBundle(db, podcastBoardColumns(db, showOf(query), query)));
}

// ─── Episodes (content) ─────────────────────────────────────────────────────

export interface FeaturedEpisodeRead {
  episode: Episode;
  counts: EpisodeCounts;
  ratings: EpisodeRatings;
  campaignGuest: CampaignGuest | null;
  breakdown: EpisodeBreakdown;
  comments: EpisodeCommentRow[];
}

export interface PodcastEpisodes {
  /** The Featured Episode (the admin's pick, else the newest) with its reads. */
  featured: FeaturedEpisodeRead[];
  /** The latest page's bundle columns (`rssEpisodesColumns`), for `toRssEpisodesPage`; null when the layout hides the section. */
  latest: Raw | null;
  /** The newest processed episodes; null when the layout hides the section. */
  processed: RssEpisode[] | null;
}

const FEATURED = "featured_episode";

/** The Featured Episode's rows (`featuredEpisodesQuery`), each with its five reads as correlated columns. */
function featuredWithReads(db: Db, podcastId: IdRef) {
  const row = featuredEpisodesQuery(db, podcastId).as(FEATURED);
  const own = (key: string) => sql.raw(`"${FEATURED}"."${key}"`);
  return db
    .select({
      episode: sql`row_to_json(${sql.raw(`"${FEATURED}"`)})`.as("episode"),
      featured_order: sql`${own("featured_order")}`.as("featured_order"),
      counts: episodeCountsColumn(db, own("id")).as("counts"),
      ratings: episodeRatingsColumn(db, own("id")).as("ratings"),
      guest: campaignGuestColumn(db, own("campaignGuestProfileId")).as("guest"),
      breakdown: episodeBreakdownColumn(db, own("id")).as("breakdown"),
      comments: episodeCommentsColumn(db, own("id")).as("comments"),
    })
    .from(row);
}

export function podcastEpisodesColumns(db: Db, podcastId: IdRef, { latestLimit, processedLimit }: { latestLimit: number; processedLimit: number }): Record<string, SQL> {
  const shown = podcastSectionShown(podcastId, "episodes");
  const latest = rssEpisodesColumns(db, { podcastId, page: 1, limit: latestLimit });
  return {
    ep_featured: jsonRows(featuredWithReads(db, podcastId), FEATURED_ORDER),
    ep_shown: shown,
    ...Object.fromEntries(Object.entries(latest).map(([key, part]) => [key, onlyIf(shown, part)])),
    ep_processed: onlyIf(shown, jsonRows(processedEpisodesQuery(db, { podcastId, limit: processedLimit }), PROCESSED_ORDER)),
  };
}

type RawFeatured = { episode: Parameters<typeof toEpisode>[0]; counts: Parameters<typeof toEpisodeCounts>[0]; ratings: Parameters<typeof toEpisodeRatings>[0]; guest: Parameters<typeof toCampaignGuest>[0]; breakdown: Parameters<typeof toEpisodeBreakdown>[0]; comments: Parameters<typeof toEpisodeComments>[0] };

export function toPodcastEpisodes(raw: Raw): PodcastEpisodes {
  const shown = Boolean(raw.ep_shown);
  return {
    featured: list<RawFeatured>(raw.ep_featured).map((r) => ({
      episode: toEpisode(r.episode),
      counts: toEpisodeCounts(r.counts),
      ratings: toEpisodeRatings(r.ratings),
      campaignGuest: toCampaignGuest(r.guest),
      breakdown: toEpisodeBreakdown(r.breakdown),
      comments: toEpisodeComments(r.comments),
    })),
    latest: shown ? Object.fromEntries(Object.entries(raw).filter(([key]) => key.startsWith("rss_"))) : null,
    processed: shown ? list<Parameters<typeof toProcessedEpisode>[0]>(raw.ep_processed).map(toProcessedEpisode) : null,
  };
}

/** The episodes: one statement. */
export async function getPodcastEpisodes(db: Db, query: PodcastPageRef & { latestLimit: number; processedLimit: number }): Promise<PodcastEpisodes> {
  return toPodcastEpisodes(await runBundle(db, podcastEpisodesColumns(db, showOf(query), query)));
}

// ─── Sections (content) ─────────────────────────────────────────────────────

export interface PodcastSectionsQuery {
  /** Community Highlights' first page size. */
  highlights: number;
  /** Topics & Questions' default state: its rows (a show's, no viewer) and its tab counts. */
  topics: { rows: Omit<TopicsWithStatsQuery, "podcastId">; counts: Omit<TopicFilter, "podcastId"> };
}

export interface PodcastSections {
  /** Null where the layout hides the section. */
  highlights: VoicesPage | null;
  topics: { rows: TopicWithStatsRow[]; counts: TopicTabCounts; names: Record<string, string> } | null;
  /** "You Might Also Like" cards by slug (none without picks). */
  similar: Record<string, PodcastCard>;
  /** The show's Spin and Swipe (a hidden one reads nothing: its parts are null) and the hidden pairs. */
  play: Play;
  /** Whether the layout shows each play module. */
  playShown: { spin: boolean; swipe: boolean };
}

const PLAY_PARTS = { spin: true, swipe: true, hidden: true } as const;

export function podcastSectionsColumns(db: Db, podcastId: IdRef, query: PodcastSectionsQuery): Record<string, SQL> {
  const voices = voicesPageColumns(db, { surface: "podcast", podcastId, nomineeProfileId: null, shown: query.highlights });
  const voicesShown = podcastSectionShown(podcastId, "voices");
  const shapeShown = podcastSectionShown(podcastId, "shape");
  const spin = podcastSectionShown(podcastId, "spin");
  const swipe = podcastSectionShown(podcastId, "swipe");
  const play = playColumns(db, { podcastId }, PLAY_PARTS);
  return {
    sec_voices: voices ? onlyIf(voicesShown, voices.merged) : sql`null`,
    sec_topics_shown: shapeShown,
    sec_topics_rows: onlyIf(shapeShown, topicRowsJson(db, { ...query.topics.rows, podcastId })),
    sec_topics_counts: onlyIf(shapeShown, jsonOne(topicTabCountsQuery(db, { ...query.topics.counts, podcastId }))),
    sec_topics_names: onlyIf(shapeShown, jsonRows(topicSpeakerNamesQuery(db, showTopicSpeakerHandles(podcastId)))),
    sec_similar: jsonRows(podcastCardsQuery(db, similarPodSlugs(podcastId))),
    sec_spin: spin,
    sec_swipe: swipe,
    // The play parts read only where a play module shows (the hidden pairs beside them).
    ...Object.fromEntries(Object.entries(play).map(([key, part]) => [key, onlyIf(sql`(${spin} or ${swipe})`, part)])),
  };
}

const NO_PLAY: Play = { spin: null, swipe: null, hidden: [] };

export function toPodcastSections(raw: Raw): PodcastSections {
  const playShown = { spin: Boolean(raw.sec_spin), swipe: Boolean(raw.sec_swipe) };
  // The subject's value is not read again (the statement resolved it); only its kind is. No module shown: no parts to map.
  const play = playShown.spin || playShown.swipe ? toPlay(raw, { podcastId: "show" }, PLAY_PARTS) : NO_PLAY;
  return {
    highlights: raw.sec_voices == null ? null : toVoicesPage(list<VoicesRaw>(raw.sec_voices), null),
    topics: raw.sec_topics_shown
      ? {
          rows: list<{ row: TopicWithStatsRow }>(raw.sec_topics_rows).map((r) => r.row),
          counts: toTopicTabCounts(raw.sec_topics_counts as Record<string, unknown> | null),
          names: Object.fromEntries(
            list<Record<"xHandle" | "firstName" | "lastName", unknown>>(raw.sec_topics_names).map((p) => [String(p.xHandle).replace(/^@/, "").toLowerCase(), [p.firstName, p.lastName].filter(Boolean).join(" ") || String(p.xHandle)]),
          ),
        }
      : null,
    similar: toPodcastCards(list(raw.sec_similar)),
    play: { spin: playShown.spin ? play.spin : null, swipe: playShown.swipe ? play.swipe : null, hidden: play.hidden },
    playShown,
  };
}

/** The sections: one statement. */
export async function getPodcastSections(db: Db, query: PodcastPageRef & PodcastSectionsQuery): Promise<PodcastSections> {
  return toPodcastSections(await runBundle(db, podcastSectionsColumns(db, showOf(query), query)));
}

// ─── Live (per request) ─────────────────────────────────────────────────────

export interface PodcastLive {
  counts: PodcastCounts;
  /** The pledge line's money rows and the show's hidden pairs (`PodcastBoard`'s, as of now). */
  pledges: NominationPledgeTotalsRow[];
  hidden: HiddenPair[];
  /** The show's newest activity (`listPodcastActivity`'s first page of `PODCAST_ACTIVITY_LIMIT`): the live band, the welcome's chips. */
  activity: ActivityPage;
}

export function podcastLiveColumns(db: Db, podcastId: IdRef): Record<string, SQL | SQL.Aliased> {
  return {
    ...podcastCountsColumns(podcastId),
    live_pledges: jsonRows(nominationPledgeTotalsQuery(db, { podcastIds: [podcastId] })),
    live_hidden: jsonRows(hiddenPairsQuery(db, { podcastId })),
    live_activity: podcastActivityColumn(db, "live_activity", { podcastId, limit: PODCAST_ACTIVITY_LIMIT }),
  };
}

export function toPodcastLive(raw: Raw): PodcastLive {
  return {
    counts: toPodcastCounts(raw as { nominees: unknown; votes: unknown; topics: unknown }),
    pledges: list<Parameters<typeof toNominationPledgeTotalsRow>[0]>(raw.live_pledges).map(toNominationPledgeTotalsRow),
    hidden: list<Parameters<typeof toHiddenPair>[0]>(raw.live_hidden).map(toHiddenPair),
    activity: toActivityPage(list(raw.live_activity), { limit: PODCAST_ACTIVITY_LIMIT }),
  };
}

/** The live numbers: one statement. */
export async function getPodcastLive(db: Db, ref: PodcastPageRef): Promise<PodcastLive> {
  return toPodcastLive(await runBundle(db, podcastLiveColumns(db, showOf(ref))));
}

// ─── The viewer (per request) ───────────────────────────────────────────────

export interface PodcastViewer {
  /** The viewer's star on the show. */
  favorite: boolean;
  /** The nominees the viewer voted for here (the board's Voted marks). */
  voted: string[];
  /** The show's episodes the viewer favourited (the cards' hearts: each card checks its own id). */
  favoriteEpisodes: string[];
  /** The Featured Episode's saves, rating and avatar, by episode id. */
  featured: Record<string, ViewerEpisodeState>;
}

/** The viewer's own state on the show: `viewer.profileId` and/or `viewer.email` (the verified identity). */
export function podcastViewerColumns(db: Db, podcastId: IdRef, viewer: ViewerKey): Record<string, SQL> {
  const voted = viewerNomineesQuery(db, { viewer, podcastId });
  const profileId = viewer.profileId;
  if (!profileId) return { viewer_voted: voted ? jsonRows(voted) : sql`'[]'::json` };
  const featured = featuredEpisodesQuery(db, podcastId).as(FEATURED);
  return {
    viewer_favorite: sql`exists (${favoriteQuery(db, PODCAST_FAVORITE, { profileId, target: { podcastId } })})`,
    viewer_voted: voted ? jsonRows(voted) : sql`'[]'::json`,
    viewer_episodes: jsonRows(
      db
        .select(jsonFields({ episodeId: episodeSaves.episodeId }))
        .from(episodeSaves)
        .innerJoin(episodes, eq(episodes.id, episodeSaves.episodeId))
        .where(and(eq(episodeSaves.profileId, profileId), eq(episodeSaves.kind, "favorite"), eq(episodes.podcastId, podcastId))),
    ),
    viewer_featured: jsonRows(
      db
        .select({ id: sql`${sql.raw(`"${FEATURED}"."id"`)}`.as("id"), state: viewerEpisodeColumn(db, profileId, sql.raw(`"${FEATURED}"."id"`)).as("state") })
        .from(featured),
    ),
  };
}

export function toPodcastViewer(raw: Raw): PodcastViewer {
  return {
    favorite: Boolean(raw.viewer_favorite),
    voted: toViewerNominees(list(raw.viewer_voted)),
    favoriteEpisodes: list<{ episodeId: string }>(raw.viewer_episodes).map((r) => r.episodeId),
    featured: Object.fromEntries(list<{ id: string; state: Parameters<typeof toViewerEpisodeState>[0] }>(raw.viewer_featured).map((r) => [r.id, toViewerEpisodeState(r.state)])),
  };
}

/** The viewer's own state: one statement (none for a visitor with no key). */
export async function getPodcastViewer(db: Db, query: PodcastPageRef & { viewer: ViewerKey }): Promise<PodcastViewer> {
  if (!query.viewer.profileId && !query.viewer.email) return { favorite: false, voted: [], favoriteEpisodes: [], featured: {} };
  return toPodcastViewer(await runBundle(db, podcastViewerColumns(db, showOf(query), query.viewer)));
}
