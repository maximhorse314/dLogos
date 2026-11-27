import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import {
  getPodcastBoard,
  getPodcastEpisodes,
  getPodcastLive,
  getPodcastSections,
  getPodcastViewer,
  type PodcastBoard,
  type PodcastBundleTopFan as TopFan,
  type PodcastViewer,
} from "@/services/podcasts";
import { liveFeedOrNone, toRssEpisodesPage } from "@/services/episodes";
import type { ListedSignature } from "@/services/votes";
import { nominationBadge } from "@/services/nominations";
import { toHandle } from "@/services/profiles/identity";
import { buildNominationBoostTotals, buildNominationPledgeTotals, aggregateTotals } from "@/lib/pledging/nominationTotals";
import { formatTimeAgo } from "@/lib/episodes/time";
import { toPodcastActivity } from "@/lib/activity/rows";
import { mapActivityToV3Activity, mapTopicsToV3Topics } from "@/lib/podcast/v3Mappers";
import type { V3Activity, V3Topic } from "@/lib/podcast/v3Types";
import { isHidden, type HiddenNomination } from "@/app/_shared/lib/hiddenNominations";
import { pagePlayOf } from "@/app/_shared/sections/play/load";
import { loadVoicesEmbedsCached, type VoicesPageData } from "@/app/_shared/sections/voices";
import { shapeTotalsOf, type ShapeTotals } from "@/app/_shared/sections/shape/load";
import { SHAPE_INITIAL } from "@/app/_shared/sections/shape/ShapeBody";
import type { CampaignGuest, EpisodeBreakdown, EpisodeCommentRow, EpisodeRatings, EpisodeStats } from "@/app/_shared/sections/episode/reads";
import type { Episode } from "@/interfaces/episode";
import type { VoicesPage } from "@/services/media";
import type { PodcastNomination, PodcastNominationVote, RssEpisode, Topic } from "@/interfaces/podcast";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SwipeDeckData } from "@/lib/swipe/types";
import { degradeTo, timedQuery } from "../timing";
import { inWave2 } from "@/app/_shared/lib/waves";
import { offerFromInput } from "@/lib/nominate/journeyPledge";

/**
 * THE PAGE'S BUNDLES, AS THE REGIONS READ THEM (docs/routes/podcast.md, "The bundle map"). Each is ONE
 * statement keyed by the route's slug (`services/podcasts` `page.ts`: the show's id resolved inside it),
 * so none waits for another's ids. Each starts in the request's second wave, once the gate (the entity
 * statement, wave 1) has settled (`inWave2`, docs/playbooks/services.md §4, "Two waves"):
 *
 * - the board (content): the guest board (each row's pledge offer in it), the pledge line's figure, Featured
 *   Fans, the hero's topics;
 * - the episodes (content): the Featured Episode and its five reads, Latest Episodes, the processed ones;
 * - the sections (content): Community Highlights, Topics & Questions, "You Might Also Like", Spin, Swipe;
 * - live (per request): the stats line's counts and the pledge line's current figure; the activity feed;
 * - the viewer's (per request, in the viewer holes): star, Voted marks, episode hearts, saves.
 *
 * A content bundle is one `"use cache"` body (the saved page carries it); each part has a `cache()`d
 * accessor so a region awaits only its own part's promise, and every caller of a statement goes through
 * one `cache()`d entry. A failed statement is held seconds (`nullOnFailure`) and each part degrades as
 * its region did on its own read.
 */

// ─── The board ──────────────────────────────────────────────────────────────

/** `usePodcastNominationsInfinite`'s page size (the board's "Load More" step). */
export const NOMINATIONS_PAGE_SIZE = 12;
/** How far "Load More" goes in one URL: 600 rows. */
export const NOMINATIONS_MAX_PAGE = 50;
/** The Featured Fans leaderboard size (the body section shows ten, the hero card the first three). */
export const TOP_FANS_LIMIT = 10;

export interface NominationsSlice {
  rows: PodcastNomination[];
  /** Nominees on the show, for "Load more". */
  total: number;
}

export interface PledgeSummary {
  totalAmountCents: number;
  nominationCount: number;
}

/** Each board row's pledge offer, by the nominee's slug (its Vote links the step the flow opens). */
export type BoardOffers = Record<string, boolean>;

interface BoardRead {
  nominations: NominationsSlice;
  /** Read in the board's statement (`getPodcastBoard`), so the Vote links wait for no later read. */
  offers: BoardOffers;
  /** The first read only (`count` = one page): the pledge line, Featured Fans, the hero's topics. */
  summary: PledgeSummary | null;
  topFans: TopFan[];
  heroTopics: V3Topic[];
}

/** A face on a board row: a public voter's profile, a public vote's names, or a private vote's nameless face. */
function toBoardVoter(sig: ListedSignature): PodcastNominationVote {
  const names = sig.firstName || sig.lastName ? { first_name: sig.firstName, last_name: sig.lastName } : null;
  return {
    // A private signer's id is an identity too: never sent for a private row.
    voter_id: sig.signer?.id ?? null,
    source: sig.source ?? "app",
    content_url: sig.contentUrl ?? null,
    voter: sig.signer ? { ...names, image_url: sig.signer.imageUrl, x_handle: sig.signer.xHandle } : names ? { ...names, image_url: null } : null,
  } as unknown as PodcastNominationVote;
}

/**
 * The board's rows in the shape `GET /api/v2/podcasts/[id]/nominations` returned them (so
 * `mapNominationsToV3Nominees` reads one shape): each nominee's profile fields, the page's status and
 * tags, its newest faces and its money chips.
 */
function toBoardRows(board: PodcastBoard): PodcastNomination[] {
  const pledges = buildNominationPledgeTotals(board.pledges);
  const boosts = buildNominationBoostTotals(board.boosts);
  return board.rows.map((r): PodcastNomination => {
    const podcastId = r.podcast.id;
    const id = r.nominee.id;
    const handle = toHandle(r.nominee.xHandle);
    const pledge = pledges.totalsFor(podcastId, id);
    const boost = boosts.totalsFor(podcastId, id) ?? boosts.totalsForHandle(podcastId, handle);
    return {
      podcast_id: podcastId,
      nominee_profile_id: id,
      slug: r.nominee.slug ?? null,
      x_handle: handle,
      votes_count: r.votes,
      status: r.status.status || "accepted",
      status_url: r.status.url || undefined,
      status_note: r.status.note || undefined,
      badge: nominationBadge(r),
      nomination_tags: r.tags,
      nominee: {
        id,
        slug: r.nominee.slug,
        x_handle: handle,
        first_name: r.nominee.firstName,
        last_name: r.nominee.lastName,
        image_url: r.nominee.imageUrl,
        bio: r.nominee.bio,
        categories: r.nominee.categories,
      },
      votes: r.voters.map(toBoardVoter),
      ...(pledge ? { pledge_total_cents: pledge.totalAmountCents, pledge_backer_count: pledge.backerCount } : {}),
      ...(boost ? { boost_total_cents: boost.totalAmountCents, boost_backer_count: boost.boosterCount } : {}),
    } as PodcastNomination;
  });
}

/**
 * The show-level line under the hero: every nomination's pledges on the show (never the board's loaded
 * page), the podcast-level (null-nominee) group and a hidden pair left out. Null when the show has none.
 */
export function pledgeSummaryOf(rows: PodcastBoard["pledges"], hidden: readonly HiddenNomination[]): PledgeSummary | null {
  const podcastId = rows[0]?.podcast_id;
  if (!podcastId) return null;
  const aggregate = aggregateTotals(
    buildNominationPledgeTotals(rows)
      .rowsForPodcast(podcastId)
      .filter((row) => row.nomineeProfileId !== null && !isHidden(hidden, { id: podcastId }, row.nomineeProfileId)),
  );
  return aggregate ? { totalAmountCents: aggregate.totalAmountCents, nominationCount: aggregate.nominationCount } : null;
}

async function boardCached(slug: string, count: number): Promise<BoardRead | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "board",
    async () => {
      const extras = count === NOMINATIONS_PAGE_SIZE;
      const { data } = await timedQuery("bundle:board", callService(getPodcastBoard, { podcastSlug: slug, limit: count, extras }), { slug });
      return {
        nominations: { rows: toBoardRows(data), total: data.total },
        offers: Object.fromEntries(data.rows.flatMap((r) => (r.nominee.slug ? [[r.nominee.slug, offerFromInput(r.pledgeOffer)]] : []))),
        summary: extras ? pledgeSummaryOf(data.pledges, data.hidden ?? []) : null,
        topFans: (data.topFans ?? []).slice(0, TOP_FANS_LIMIT),
        heroTopics: data.heroTopics ? mapTopicsToV3Topics(data.heroTopics as unknown as Topic[]) : [],
      };
    },
    { page: "podcast", slug, count },
  );
}

/** The board statement: its first page (`count` = one page: with the pledge line, Featured Fans and the hero's topics) or the first `count` rows. */
const loadBoard = cache((slug: string, count: number): Promise<BoardRead | null> =>
  inWave2(() => boardCached(slug, Math.min(count, NOMINATIONS_PAGE_SIZE * NOMINATIONS_MAX_PAGE))).catch(degradeTo<BoardRead | null>("board", null, { slug })),
);

const NO_NOMINATIONS: NominationsSlice = { rows: [], total: 0 };

/** The guest board's first `count` rows (cumulative: a "Load more" re-renders the list from the top). */
export const loadNominations = cache(async (slug: string, count: number): Promise<NominationsSlice> => (await loadBoard(slug, count))?.nominations ?? NO_NOMINATIONS);
/** The same rows' pledge offers, by nominee slug (the board statement's part; none when it failed). */
export const loadNominationOffers = cache(async (slug: string, count: number): Promise<BoardOffers> => (await loadBoard(slug, count))?.offers ?? {});
/** Whether the pledge-summary line shows, and its figure in the saved page. */
export const loadPledgeSummary = cache(async (slug: string): Promise<PledgeSummary | null> => (await loadBoard(slug, NOMINATIONS_PAGE_SIZE))?.summary ?? null);
/** "Featured Fans" (public signatures only, a hidden pair scoring nobody). */
export const loadTopFans = cache(async (slug: string): Promise<TopFan[]> => (await loadBoard(slug, NOMINATIONS_PAGE_SIZE))?.topFans ?? []);
/** The hero's "Trending Topics and Questions" card (only when `page_config.hero.show_topics_questions` is on). */
export const loadHeroTopics = cache(async (slug: string): Promise<V3Topic[]> => (await loadBoard(slug, NOMINATIONS_PAGE_SIZE))?.heroTopics ?? []);

// ─── Episodes ───────────────────────────────────────────────────────────────

/** The grid's page size ("More" step) and the largest read it makes. */
export const EPISODES_PAGE_SIZE = 6;
export const EPISODES_MAX_LIMIT = 50;
/** The first read. */
export const EPISODES_FIRST_READ = 12;
/** The processed episodes the grid auto-features. */
const PROCESSED_LIMIT = 6;

export interface EpisodesSlice {
  episodes: RssEpisode[];
  hasMore: boolean;
}

/** The Featured Episode's reads as the episode hero takes them. */
export interface FeaturedReads {
  stats: EpisodeStats;
  ratings: EpisodeRatings;
  campaignGuest: CampaignGuest | null;
  breakdown: EpisodeBreakdown;
  comments: (EpisodeCommentRow & { ago: string })[];
}

interface EpisodesRead {
  featured: { episode: Episode; reads: FeaturedReads }[];
  /** Null where the layout hides Latest Episodes. */
  latest: EpisodesSlice | null;
  processed: string[];
}

async function episodesCached(slug: string): Promise<EpisodesRead | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "episodes",
    async () => {
      const { data } = await timedQuery(
        "bundle:episodes",
        callService(getPodcastEpisodes, { podcastSlug: slug, latestLimit: EPISODES_FIRST_READ, processedLimit: PROCESSED_LIMIT }),
        { slug },
      );
      // A show never synced is listed from its live feed (an outside fetch, not a database wave); a dead feed lists none.
      const latest = data.latest ? await toRssEpisodesPage(data.latest, { podcastId: slug, page: 1, limit: EPISODES_FIRST_READ }, liveFeedOrNone) : null;
      return {
        featured: data.featured.map((f) => ({
          episode: f.episode,
          reads: {
            stats: { favorites: f.counts.favorites, watchlist: f.counts.watchlist, notes: f.counts.notes },
            ratings: f.ratings,
            campaignGuest: f.campaignGuest,
            breakdown: f.breakdown,
            // "3h ago", as of the read: a cached read dates its rows when it runs.
            comments: f.comments.map((row) => ({ ...row, ago: formatTimeAgo(row.created_at) })),
          },
        })),
        latest: latest && { episodes: latest.episodes, hasMore: latest.pagination.has_more },
        processed: (data.processed ?? []).map((e) => e.guid),
      };
    },
    { page: "podcast", slug },
  );
}

export const loadEpisodesBundle = cache((slug: string): Promise<EpisodesRead | null> => inWave2(() => episodesCached(slug)).catch(degradeTo<EpisodesRead | null>("episodes", null, { slug })));

const NO_EPISODES: EpisodesSlice = { episodes: [], hasMore: false };
const NO_READS: FeaturedReads = {
  stats: { favorites: 0, watchlist: 0, notes: 0 },
  ratings: { average: null, count: 0, reviews: [] },
  campaignGuest: null,
  breakdown: { takeaways: [], chapters: [], claims: [] },
  comments: [],
};

/** The Featured Episode section's episodes: the flagged one, else the newest. */
export const loadFeaturedEpisodes = cache(async (slug: string): Promise<Episode[]> => ((await loadEpisodesBundle(slug))?.featured ?? []).map((f) => f.episode));
/** A featured episode's reads (empty for an episode the bundle did not read). */
export const loadFeaturedReads = cache(async (slug: string, episodeId: string): Promise<FeaturedReads> => (await loadEpisodesBundle(slug))?.featured.find((f) => f.episode.id === episodeId)?.reads ?? NO_READS);
/** "Latest Episodes"' first read. */
export const loadLatestEpisodes = cache(async (slug: string): Promise<EpisodesSlice> => (await loadEpisodesBundle(slug))?.latest ?? NO_EPISODES);
/** The guids of the show's processed episodes (at most six), which the grid auto-features. */
export const loadProcessedGuids = cache(async (slug: string): Promise<string[]> => (await loadEpisodesBundle(slug))?.processed ?? []);

// ─── Sections ───────────────────────────────────────────────────────────────

/** `V3PodcastPage`'s `ITEMS_PER_PAGE` for Community Highlights' merged media list. */
export const HIGHLIGHTS_PAGE_SIZE = 12;

/** What a "You Might Also Like" card shows beside the admin's pick: the show's own row and counts. */
export interface SimilarPodFacts {
  /** The show's stored artwork (the pick itself often has none), or null. */
  imageUrl: string | null;
  /** The show's hosts as one display string, or null. */
  host: string | null;
  /** Null when that count's read failed: the card leaves it out rather than show 0. */
  nominations: number | null;
  votes: number | null;
}

interface SectionsRead {
  /** Null where the layout hides the section. */
  highlights: VoicesPage | null;
  topics: { rows: Topic[]; totals: ShapeTotals; names: Record<string, string>; speakerNames: Record<string, string> } | null;
  similar: Record<string, SimilarPodFacts>;
  spin: SpinScopeData | null;
  swipe: SwipeDeckData | null;
}

/** Topics & Questions' default state (All, most upvoted): one row past the first three says whether there is more. */
const TOPICS_DEFAULT = {
  rows: { speakerXHandle: null, speakerProfileId: null, type: null, sort: "most_upvoted", trendingDays: 7, limit: SHAPE_INITIAL + 1, offset: 0, userId: null },
  counts: { speakerProfileId: null, speakerXHandle: null },
} as const;

async function sectionsCached(slug: string): Promise<SectionsRead | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "sections",
    async () => {
      const { data } = await timedQuery("bundle:sections", callService(getPodcastSections, { podcastSlug: slug, highlights: HIGHLIGHTS_PAGE_SIZE, topics: TOPICS_DEFAULT }), { slug });
      const play = pagePlayOf(data.play);
      const topics = data.topics && (data.topics.rows as unknown as Topic[]);
      // The rows' speakers only (the statement read the show's every topic speaker).
      const handles = new Set((topics ?? []).flatMap((t) => (t.speaker_x_handle ? [t.speaker_x_handle.replace(/^@/, "").toLowerCase()] : [])));
      return {
        highlights: data.highlights,
        topics: data.topics && {
          rows: topics ?? [],
          totals: shapeTotalsOf(data.topics.counts),
          names: Object.fromEntries(Object.entries(data.topics.names).filter(([handle]) => handles.has(handle))),
          // Every topic speaker's on the show: a viewer's own rows may name one the default rows do not.
          speakerNames: data.topics.names,
        },
        similar: Object.fromEntries(Object.entries(data.similar).map(([s, c]) => [s, { imageUrl: c.imageUrl, host: c.host, nominations: c.nominees, votes: c.votes }])),
        spin: play.spin,
        swipe: play.swipe,
      };
    },
    { page: "podcast", slug },
  );
}

export const loadSections = cache((slug: string): Promise<SectionsRead | null> => inWave2(() => sectionsCached(slug)).catch(degradeTo<SectionsRead | null>("sections", null, { slug })));

const NO_VOICES: VoicesPageData = { media: { rows: [], total: 0, tweets: {}, reddit: {} }, links: { rows: [], total: 0 } };

/** Community Highlights' first page as it renders (its tweets and Reddit embeds fetched in the content tier). */
export const loadHighlights = cache(async (slug: string): Promise<VoicesPageData> => {
  const page = (await loadSections(slug))?.highlights;
  return page ? loadVoicesEmbedsCached(page) : NO_VOICES;
});

/** Topics & Questions' default state; throws when the read failed, to the section's boundary. */
export const loadTopics = cache(async (slug: string) => {
  const sections = await loadSections(slug);
  if (!sections) throw new Error("[shape] rows failed");
  return sections.topics ?? { rows: [], totals: { all: 0, topics: 0, questions: 0, featured: 0 }, names: {}, speakerNames: {} };
});

/** "You Might Also Like" cards' facts, by slug; `{}` when the read failed (each card draws its initials and no counts). */
export const loadSimilarFacts = cache(async (slug: string): Promise<Record<string, SimilarPodFacts>> => (await loadSections(slug))?.similar ?? {});

/** The show's Spin pool (null: the read failed) and Swipe deck. */
export const loadPlay = cache(async (slug: string): Promise<{ spin: SpinScopeData | null; swipe: SwipeDeckData | null }> => {
  const sections = await loadSections(slug);
  return { spin: sections?.spin ?? null, swipe: sections?.swipe ?? null };
});

// ─── Live (per request: call only after `connection()`) ─────────────────────

export interface HeroStats {
  guestNominations: number;
  totalVotes: number;
  questionsCovered: number;
  /** Which counts were actually read: the first-visit welcome never states a failed read as 0. */
  known: { guestNominations: boolean; totalVotes: boolean };
}

const UNKNOWN_STATS: HeroStats = { guestNominations: 0, totalVotes: 0, questionsCovered: 0, known: { guestNominations: false, totalVotes: false } };

interface LiveRead {
  stats: HeroStats;
  /** `summary: null` when the show has none. */
  pledge: { summary: PledgeSummary | null };
  /** The show's newest activity, mapped for the live band. */
  activity: V3Activity[];
}

/** The live statement (counts, the pledge line's money, the activity feed), per request. Null when it failed. */
export const loadLive = cache((slug: string): Promise<LiveRead | null> =>
  inWave2(() => timedQuery("live:bundle", callService(getPodcastLive, { podcastSlug: slug }), { slug }))
    .then(({ data }) => ({
      stats: { guestNominations: data.counts.nominees, totalVotes: data.counts.votes, questionsCovered: data.counts.topics, known: { guestNominations: true, totalVotes: true } },
      pledge: { summary: pledgeSummaryOf(data.pledges, data.hidden) },
      activity: mapActivityToV3Activity(data.activity.rows.map(toPodcastActivity)),
    }))
    .catch(degradeTo<LiveRead | null>("live", null, { slug })),
);

/** The stat cells (every signature counts, private ones included; a hidden pair does not). */
export const loadHeroStats = cache(async (slug: string): Promise<HeroStats> => (await loadLive(slug))?.stats ?? UNKNOWN_STATS);

/** The pledge line's current figure; `null` when the read failed, so the line keeps the cached figure. */
export const loadLivePledgeSummary = cache(async (slug: string): Promise<{ summary: PledgeSummary | null } | null> => (await loadLive(slug))?.pledge ?? null);

/**
 * The show's activity (the live band, the welcome's chips): public votes only, nothing on a hidden pair.
 * A part of the live statement, so the stats and pledge lines reveal with the feed (`docs/routes/podcast.md`,
 * the reveal order); `[]` when it failed.
 */
export const loadPodcastActivity = cache(async (slug: string): Promise<V3Activity[]> => (await loadLive(slug))?.activity ?? []);

// ─── The viewer (per request, in a viewer hole) ─────────────────────────────

const NO_VIEWER: PodcastViewer = { favorite: false, voted: [], favoriteEpisodes: [], featured: {} };

/** The verified viewer's own state on the show (the identity cookie's profile id and address): one statement. */
export const loadPodcastViewer = cache(
  (slug: string, profileId: string | null, email: string | null): Promise<PodcastViewer> =>
    !profileId && !email
      ? Promise.resolve(NO_VIEWER)
      : timedQuery("viewer:bundle", callService(getPodcastViewer, { podcastSlug: slug, viewer: { profileId, email } }), { slug })
          .then(({ data }) => data)
          .catch(degradeTo<PodcastViewer>("viewer", NO_VIEWER, { slug })),
);
