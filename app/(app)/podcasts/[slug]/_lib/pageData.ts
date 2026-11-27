import {
  EPISODES_FIRST_READ,
  NOMINATIONS_PAGE_SIZE,
  loadFeaturedEpisodes,
  loadFeaturedReads,
  loadHeroTopics,
  loadHighlights,
  loadLatestEpisodes,
  loadNominationOffers,
  loadNominations,
  loadPledgeSummary,
  loadPlay,
  loadProcessedGuids,
  loadSimilarFacts,
  loadTopFans,
  loadTopics,
} from "./loaders/bundles";
import { loadEpisodes } from "./loaders/episodes";
import type { Episode } from "@/interfaces/episode";
import type { EpisodeHeroModel } from "@/app/_shared/sections/episode/model";
import type { PodcastPageModel } from "./pageModel";

/**
 * EVERY CACHED READ THE PAGE MAKES AFTER THE GATE, IN ONE PLACE (entity and content tiers).
 *
 * Each getter is a part of one of the page's content statements (`loaders/bundles.ts`: the board, the
 * episodes, the sections), keyed by the route's slug, so every one started in the request's first wave
 * (`firstWave.ts`) and calling it again (another region, a swap body, a Server Action) returns the SAME
 * in-flight promise; inside it the statement is `"use cache"`, so what it returns lands in the saved
 * page. Sections read `model.data.<x>()`; nothing hands promises down through props. Live and viewer
 * reads are not here: live and viewer holes read them (`liveModel.ts`).
 */
export interface PodcastDataKey {
  /** The route's slug: every page statement is keyed by it. */
  slug: string;
  /** The show's id, for the reads a Server Action makes past the first page (more episodes). */
  podcastId: string;
}

export function createPodcastData(k: PodcastDataKey) {
  return {
    heroTopics: () => loadHeroTopics(k.slug),
    topFans: () => loadTopFans(k.slug),
    /** Whether the pledge-summary line shows, and its figure in the saved page. */
    pledgeSummary: () => loadPledgeSummary(k.slug),
    /** The guest leaderboard's first `count` rows (cumulative: a "Load more" re-reads from the top). */
    nominations: (count: number = NOMINATIONS_PAGE_SIZE) => loadNominations(k.slug, count),
    /** The same rows' pledge offers by nominee slug (their Vote's step), from the same statement. */
    nominationOffers: (count: number = NOMINATIONS_PAGE_SIZE) => loadNominationOffers(k.slug, count),
    /** "Latest Episodes" (cumulative, like the board): the first read is the episodes statement's. */
    episodes: (limit: number = EPISODES_FIRST_READ) => (limit <= EPISODES_FIRST_READ ? loadLatestEpisodes(k.slug) : loadEpisodes(k.podcastId, k.slug, limit)),
    processedEpisodes: () => loadProcessedGuids(k.slug),
    /** The Featured Episode section's episodes: the flagged ones, else the newest. */
    featuredEpisodes: () => loadFeaturedEpisodes(k.slug),
    /** Community Highlights' first page, as it renders. */
    highlights: () => loadHighlights(k.slug),
    /** Topics & Questions' default state (rows, tab counts, the rows' speaker names). */
    topics: () => loadTopics(k.slug),
    /** "You Might Also Like" cards' facts by slug. */
    similar: () => loadSimilarFacts(k.slug),
    /** The show's Spin pool and Swipe deck. */
    play: () => loadPlay(k.slug),
  };
}

export type PodcastData = ReturnType<typeof createPodcastData>;

/** A featured episode's reads: the episodes statement's, in the content tier (the viewer's saves are a viewer slot in the hero). */
export function featuredEpisodeData(model: PodcastPageModel, episode: Episode): EpisodeHeroModel["data"] {
  const reads = () => loadFeaturedReads(model.routeSlug, episode.id);
  return {
    stats: () => reads().then((r) => r.stats),
    ratings: () => reads().then((r) => r.ratings),
    campaignGuest: () => reads().then((r) => r.campaignGuest),
    breakdown: () => reads().then((r) => r.breakdown),
    comments: () => reads().then((r) => r.comments),
  };
}
