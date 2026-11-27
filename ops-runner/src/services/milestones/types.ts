import type {
  AmbiguousPostRow,
  InsertPostInput,
  LeaderboardTopThree,
  MilestoneEntityRef,
  MilestoneEventRow,
  MilestoneOverrideRow,
  MilestonePodcastRow,
  MilestoneProfileRow,
  MilestoneRuleRow,
  MilestoneTemplateRow,
  MilestoneTweetConfig,
  PriorPostRow,
  UpdateEventInput,
  UpdatePostInput,
} from "@/services/milestones";

// The row shapes are the app's (services/milestones, posting.ts): the poster's data lives there.
export type {
  AmbiguousPostRow,
  InsertPostInput,
  LeaderboardTopThree,
  MilestoneEntityRef,
  MilestoneEventRow,
  MilestoneEventStatus,
  MilestoneOverrideRow,
  MilestonePostStatus,
  MilestoneRuleRow,
  MilestoneTemplateRow,
  MilestoneTweetConfig,
  PriorPostRow,
  UpdateEventInput,
  UpdatePostInput,
} from "@/services/milestones";
export type PodcastRow = MilestonePodcastRow;
export type ProfileRow = MilestoneProfileRow;

/**
 * Every read and write the poster performs, as one injectable surface. The state
 * machine is the thing worth testing, and it is only testable in isolation if the
 * DB is a seam rather than a module-level singleton.
 */
export interface MilestoneStore {
  getEvent(id: string): Promise<MilestoneEventRow | null>;
  /** The most recent milestone_posts row for an event, or null when none was ever written. */
  getLatestPostForEvent(eventId: string): Promise<PriorPostRow | null>;
  getRule(ruleKey: string): Promise<MilestoneRuleRow | null>;
  getTweetConfig(): Promise<MilestoneTweetConfig | null>;
  getDefaultTemplate(ruleKey: string): Promise<MilestoneTemplateRow | null>;
  getOverride(ruleKey: string, ref: MilestoneEntityRef): Promise<MilestoneOverrideRow | null>;
  getPodcast(id: string): Promise<PodcastRow | null>;
  getProfile(id: string): Promise<ProfileRow | null>;
  getTopThree(podcastId: string): Promise<LeaderboardTopThree | null>;
  /** Highest threshold this rule+entity has actually POSTED since `sinceIso`. */
  maxSentThreshold(ruleKey: string, ref: MilestoneEntityRef, sinceIso: string): Promise<number | null>;
  insertPost(input: InsertPostInput): Promise<{ id: string }>;
  updatePost(id: string, patch: UpdatePostInput): Promise<void>;
  updateEvent(id: string, patch: UpdateEventInput): Promise<void>;
  listAmbiguousPosts(olderThanIso: string, newerThanIso: string): Promise<AmbiguousPostRow[]>;
  markPostSent(id: string, tweetId: string): Promise<void>;
  reapStalePostingRows(olderThanIso: string): Promise<number>;
}
