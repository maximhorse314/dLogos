import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import {
  countPodcastActivity,
  getSpeakerTotals,
  listNominationVoters,
  listPairTopics,
  listProfileCategories,
  listQuestions,
  listRecentPublicVoters,
  listSpeakerQuestions,
  listVoteComments,
  type PodcastActivity,
  type ShowcaseFan,
  type ShowcaseNominationKey,
  type ShowcasePairTopic,
  type ShowcaseQuestion,
  type ShowcaseSpeakerQuestion,
  type ShowcaseVoteComment,
  type SpeakerTotals,
  countNominations,
  type NominationCounts,
} from "@/services/discovery";

/**
 * THE SHOWCASE READS, ONE ENTRY POINT: `services/discovery` (showcase.ts, Drizzle). Each throws
 * on failure through `callService`; the page's loader degrades.
 */

const run = async <I, O>(service: (db: Db, input: I) => Promise<O>, input: I): Promise<O> => (await callService(service, input)).data;

export const recentPublicVoters = (scan: number): Promise<ShowcaseFan[]> =>
  run(listRecentPublicVoters, { scan });

export const nominationVoters = (keys: readonly ShowcaseNominationKey[], perKey: number): Promise<Map<string, ShowcaseFan[]>> =>
  run(listNominationVoters, { keys, perKey });

export const questions = (seeded: boolean, scan: number): Promise<ShowcaseQuestion[]> =>
  run(listQuestions, { seeded, scan });

export const pairTopics = (podcastIds: readonly string[], handles: readonly string[]): Promise<ShowcasePairTopic[]> =>
  run(listPairTopics, { podcastIds, handles });

export const speakerQuestions = (profileId: string, podcastIds: readonly string[]): Promise<ShowcaseSpeakerQuestion[]> =>
  run(listSpeakerQuestions, { profileId, podcastIds });

export const voteComments = (podcastIds: readonly string[], nomineeIds: readonly string[]): Promise<ShowcaseVoteComment[]> =>
  run(listVoteComments, { podcastIds, nomineeIds });

export const speakerTotals = (profileIds: readonly string[]): Promise<Map<string, SpeakerTotals>> =>
  run(getSpeakerTotals, profileIds);

export const profileCategories = (profileIds: readonly string[]): Promise<Map<string, string[]>> =>
  run(listProfileCategories, profileIds);

export const podcastActivity = (podcastIds: readonly string[]): Promise<Map<string, PodcastActivity>> =>
  run(countPodcastActivity, podcastIds);

/** Exact signatures per nomination (all time, 7 and 30 days). */
export const nominationCounts = (keys: readonly ShowcaseNominationKey[]): Promise<Map<string, NominationCounts>> =>
  run(countNominations, keys);
