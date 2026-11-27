// The podcast index (docs/features/podcast-index/architecture.md): tracked shows, feed detection,
// transcription, speakers. ops-runner's index process runs these through callService.

// Tracking, feed detection, the episode_jobs claim, transcripts and spend.
export {
  claimEpisodeJob,
  completeEpisodeJob,
  failEpisodeJob,
  postponeEpisodeJob,
  queueIndexJob,
  readEpisodeJobPayload,
  reapStuckEpisodeJobs,
  retryEpisodeJob,
  type EpisodeJobRow,
} from "./jobs";
export { topNomineeIds, TOP_NOMINEES } from "./nominees";
export { countSpendOnDay, recordSpend, spentOnDayUsd, utcDay, type SpendOperation, type SpendRow, type SpendUnit } from "./spend";
export {
  applyRealtimeSet,
  claimFeedChecks,
  confirmWebsubSubscription,
  countVotersByPodcast,
  listPodcastFeeds,
  listWebsubSubscriptions,
  recordFeedCheck,
  type FeedCheckPatch,
  type PodcastFeed,
  type RealtimeShow,
  type TrackedReason,
  type TrackingRow,
  type TrackingTier,
  type WebsubRow,
} from "./tracking";
export { getHeartbeat, INDEX_SERVICE, recordHeartbeat } from "./heartbeat";
export {
  getTranscriptEpisode,
  markTranscriptFailed,
  rawTranscriptPath,
  replaceEpisodeTranscript,
  setPipelineFailure,
  storeRawTranscript,
  topNomineeNames,
  TRANSCRIPTS_BUCKET,
  type TranscriptEpisode,
  type TranscriptMeta,
  type TranscriptSegmentInput,
} from "./transcription";
export { countSweepBreakdownJobs, listDetectedEpisodes, type DetectedEpisode } from "./gates";

// Appearances (P5): where a person has appeared, as the public surfaces show it.
export {
  APPEARANCE_FLOOR_MS,
  hasPublicAppearance,
  latestAppearancePerPair,
  listProfileAppearances,
  profileAppearancesQuery,
  toProfileAppearance,
  type AppearanceScope,
  type ProfileAppearance,
} from "./appearances";

// Speakers: naming, resolution, aliases, identification, admin review.
export {
  PRIOR_EPISODES,
  findEpisodeByShowGuid,
  findSpeakerProfilesByHandles,
  findSpeakerProfilesByName,
  findSpeakerProfilesBySlugs,
  getSpeakerEpisode,
  linkSpeakerGroup,
  listEpisodeSpeakerRows,
  listNomineeProfiles,
  listPriorSpeakerProfiles,
  listShowHostProfiles,
  listSpeakerProfiles,
  listSpeakerSegments,
  writeEpisodeSpeakers,
} from "./speakers";
export { addShowAlias, aliasKindFor, listGlobalAliases, listShowAliases } from "./aliases";
export {
  claimSpeakerIdentification,
  failIdentification,
  finishIdentification,
  getIdentifyContext,
  listIdentifyGroupRows,
  listIdentifyStates,
  postponeIdentification,
  queueIdentifications,
  reapStuckIdentifications,
  requeueForIdentification,
  retryIdentification,
  updateIdentifiedRow,
} from "./identify";
export {
  createFromReviewIdentity,
  groupUnmatched,
  linkReviewGroup,
  listIdentityReview,
  listSpeakerReview,
  markReviewGroup,
  resolveReviewProfile,
  sendReviewGroupToIdentify,
  type ReviewRow,
} from "./review";
export { acceptHostSuggestion, listHostSuggestions } from "./hosts";
export type * from "./speakerTypes";
