import { callService } from "@/lib/services/callService";
import {
  getDefaultMilestoneTemplate,
  getLatestMilestonePost,
  getLeaderboardTopThree,
  getMilestoneEvent,
  getMilestoneOverride,
  getMilestonePodcast,
  getMilestoneProfile,
  getMilestoneRule,
  getMilestoneTweetConfig,
  insertMilestonePost,
  listAmbiguousMilestonePosts,
  markMilestonePostSent,
  maxSentMilestoneThreshold,
  reapStaleMilestonePosts,
  updateMilestoneEvent,
  updateMilestonePost,
} from "@/services/milestones";
import type { MilestoneStore } from "./types";

export { milestoneProfileName as profileDisplayName } from "@/services/milestones";

/** The poster's store: each read and write is the app's milestones service (posting.ts), run through callService. */
export function createMilestoneStore(): MilestoneStore {
  return {
    getEvent: async (id) => (await callService(getMilestoneEvent, { id })).data,
    getLatestPostForEvent: async (eventId) => (await callService(getLatestMilestonePost, { eventId })).data,
    getRule: async (ruleKey) => (await callService(getMilestoneRule, { ruleKey })).data,
    getTweetConfig: async () => (await callService(getMilestoneTweetConfig, undefined)).data,
    getDefaultTemplate: async (ruleKey) => (await callService(getDefaultMilestoneTemplate, { ruleKey })).data,
    getOverride: async (ruleKey, ref) => (await callService(getMilestoneOverride, { ruleKey, ref })).data,
    getPodcast: async (id) => (await callService(getMilestonePodcast, { id })).data,
    getProfile: async (id) => (await callService(getMilestoneProfile, { id })).data,
    getTopThree: async (podcastId) => (await callService(getLeaderboardTopThree, { podcastId })).data,
    maxSentThreshold: async (ruleKey, ref, sinceIso) => (await callService(maxSentMilestoneThreshold, { ruleKey, ref, sinceIso })).data,
    insertPost: async (input) => (await callService(insertMilestonePost, input)).data,
    updatePost: async (id, patch) => void (await callService(updateMilestonePost, { id, patch })),
    updateEvent: async (id, patch) => void (await callService(updateMilestoneEvent, { id, patch })),
    listAmbiguousPosts: async (olderThanIso, newerThanIso) => (await callService(listAmbiguousMilestonePosts, { olderThanIso, newerThanIso })).data,
    markPostSent: async (id, tweetId) => void (await callService(markMilestonePostSent, { id, tweetId })),
    reapStalePostingRows: async (olderThanIso) => (await callService(reapStaleMilestonePosts, { olderThanIso })).data,
  };
}
