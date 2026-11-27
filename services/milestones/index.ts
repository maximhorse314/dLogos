/**
 * MILESTONES (docs/features/admin-hub/architecture.md): a page's milestone picture and the Admin
 * Hub's milestone writes, `(db, input)` with the verified caller as `actor` (dLogos admins only,
 * checked here too). The database detects milestones; ops-runner's poster sends them over its data
 * here (`posting.ts`: the events, posts, rules, templates, overrides and the board it reads and writes).
 */
export { getHubMilestoneView } from "./view";
export { markHubPostPosted, retryHubPost, saveMilestoneOverride, submitHubPost, type HubPostInput, type OverrideInput } from "./posts";
export { milestoneRuleState } from "./ladder";
export {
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
  milestoneProfileName,
  reapStaleMilestonePosts,
  updateMilestoneEvent,
  updateMilestonePost,
  type AmbiguousPostRow,
  type InsertPostInput,
  type LeaderboardTopThree,
  type MilestoneEntityRef,
  type MilestoneEventRow,
  type MilestoneEventStatus,
  type MilestoneOverrideRow,
  type MilestonePodcastRow,
  type MilestonePostStatus,
  type MilestoneProfileRow,
  type MilestoneRuleRow,
  type MilestoneTemplateRow,
  type MilestoneTweetConfig,
  type PriorPostRow,
  type UpdateEventInput,
  type UpdatePostInput,
} from "./posting";
