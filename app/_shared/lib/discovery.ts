import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import {
  countNominations,
  countPodcasts,
  countSpeakers,
  countTopicVotes,
  listNominationActivity,
  getDiscoveryBundle,
  getTopShowNewestEpisode,
  getSiteTotals,
  listEmergingPodcasts,
  listFeaturedNominations,
  listTopQuestions,
  rankNominations,
  rankPodcasts,
  rankSpeakers,
  type ActivityBuckets,
  type DiscoveryBundle,
  type DiscoveryBundleQuery,
  type FeaturedNomination,
  type NominationCounts,
  type NominationKey,
  type PodcastCounts,
  type RankNominationsQuery,
  type RankPodcastsQuery,
  type RankSpeakersQuery,
  type RankedNomination,
  type RankedPodcast,
  type RankedSpeaker,
  type SiteTotals,
  type SpeakerCounts,
  type TopShowEpisode,
  type TopQuestion,
} from "@/services/discovery";
import type { NominationActivityRequest } from "@/lib/nomination/activityTypes";

/**
 * THE DISCOVERY READS, ONE ENTRY POINT: `services/discovery` (Drizzle). Rankings and live counts
 * throw on failure through `callService` (the caller degrades; a card then shows the count it
 * was built with). A hidden nomination is in no list and no count: the services leave it out in SQL.
 */

const run = async <I, O>(service: (db: Db, input: I) => Promise<O>, input: I): Promise<O> => (await callService(service, input)).data;

export const rankedNominations = (query: RankNominationsQuery): Promise<RankedNomination[]> =>
  run(rankNominations, query);

export const rankedPodcasts = (query: RankPodcastsQuery): Promise<RankedPodcast[]> => run(rankPodcasts, query);

export const emergingPodcasts = (query: { limit: number; windowDays?: number }): Promise<RankedPodcast[]> =>
  run(listEmergingPodcasts, query);

export const rankedSpeakers = (query: RankSpeakersQuery): Promise<RankedSpeaker[]> => run(rankSpeakers, query);

export const siteTotals = (): Promise<SiteTotals> => run(getSiteTotals, undefined);

export const topQuestions = (limit: number): Promise<TopQuestion[]> => run(listTopQuestions, { limit });

/** The admin-pinned nominations. */
export const featuredNominations = (): Promise<FeaturedNomination[]> => run(listFeaturedNominations, undefined);

/** The newest dated episode of the highest-ranked show that has one, else `null` (the saved episode page's pick). One statement. */
export const topShowNewestEpisode = (query: RankPodcastsQuery): Promise<TopShowEpisode | null> => run(getTopShowNewestEpisode, query);

/** Site-wide reads of one cached tier in ONE statement (`getDiscoveryBundle`): each part as its own read returns it. */
export const discoveryBundle = <Q extends DiscoveryBundleQuery>(query: Q): Promise<DiscoveryBundle<Q>> => run(getDiscoveryBundle<Q>, query);

// ─── Live (per request) ─────────────────────────────────────────────────────

export const liveNominationCounts = (keys: readonly NominationKey[]): Promise<Map<string, NominationCounts>> =>
  run(countNominations, keys);

export const livePodcastCounts = (ids: readonly string[]): Promise<Map<string, PodcastCounts>> =>
  run(countPodcasts, ids);

export const liveSpeakerCounts = (ids: readonly string[]): Promise<Map<string, SpeakerCounts>> =>
  run(countSpeakers, ids);

export const liveTopicVotes = (ids: readonly string[]): Promise<Map<string, number>> =>
  run(countTopicVotes, ids);

/** The cards' tickers. */
export const liveNominationActivity = (requests: readonly NominationActivityRequest[]): Promise<ActivityBuckets> =>
  run(listNominationActivity, { requests });
