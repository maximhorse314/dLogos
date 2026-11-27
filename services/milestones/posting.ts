import { and, asc, count, desc, eq, gte, inArray, isNull, lt, lte, max, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  milestoneEntityOverrides as overrides,
  milestoneEvents as events,
  milestonePosts as posts,
  milestoneRules as rules,
  milestoneTemplates as templates,
  milestoneTweetConfig as tweetConfig,
  nominationSignatures as ns,
  podcasts,
  profiles,
} from "@/db/schema";
import type { MilestoneEntityKind, MilestoneRuleKey } from "@/constants/milestone_registry";
import { personName } from "@/services/profiles/identity";

/**
 * THE POSTER'S DATA: every read and write ops-runner's `milestone-post` and `milestone-reconcile`
 * jobs make (the state machine, X and the rendering stay in ops-runner, over these). Rows keep the
 * snake_case shape the poster was written against; timestamps are ISO-8601.
 */

export type MilestoneEventStatus = "baseline" | "pending" | "claimed" | "done" | "failed";
export type MilestonePostStatus = "posting" | "sent" | "failed" | "ambiguous" | "test_mode";

export interface MilestoneEventRow {
  id: string;
  rule_key: MilestoneRuleKey;
  entity_type: MilestoneEntityKind;
  podcast_id: string | null;
  profile_id: string | null;
  threshold: number | null;
  metric_value: number | null;
  set_hash: string | null;
  attempts: number;
  status: MilestoneEventStatus;
  created_at: string;
  error: string | null;
}

export interface MilestoneRuleRow {
  rule_key: MilestoneRuleKey;
  entity_type: MilestoneEntityKind;
  enabled: boolean;
  ladder: number[] | null;
  cadence: string | null;
}

export interface MilestoneTweetConfig {
  enabled: boolean;
  test_mode: boolean;
  x_posting_enabled: boolean;
}

export interface MilestoneTemplateRow {
  template: string;
  enabled: boolean;
}

export interface MilestoneOverrideRow {
  template_override: string | null;
  muted: boolean;
}

export interface MilestonePodcastRow {
  id: string;
  name: string;
  slug: string | null;
}

export interface MilestoneProfileRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  slug: string | null;
  x_handle: string | null;
}

/** The identity a mute / an override is keyed on: the RULE's kind + the event's ids. */
export interface MilestoneEntityRef {
  kind: MilestoneEntityKind;
  podcastId: string | null;
  profileId: string | null;
}

export interface LeaderboardTopThree {
  /** Nominee profile ids in rank order: what set_hash is computed over. */
  ids: string[];
  /** Display names in the same order. */
  names: string[];
}

export interface AmbiguousPostRow {
  id: string;
  event_id: string | null;
  content: string;
  content_hash: string;
  created_at: string;
}

export interface PriorPostRow {
  id: string;
  status: MilestonePostStatus;
  created_at: string;
}

export interface InsertPostInput {
  event_id: string | null;
  rule_key: MilestoneRuleKey | null;
  entity_type: MilestoneEntityKind;
  podcast_id: string | null;
  profile_id: string | null;
  content: string;
  content_hash: string;
  card_url: string | null;
  is_test: boolean;
  source: "auto" | "manual";
  posted_by: string | null;
}

export interface UpdatePostInput {
  status: MilestonePostStatus;
  tweet_id?: string | null;
  error?: string | null;
}

export interface UpdateEventInput {
  status: MilestoneEventStatus;
  attempts?: number;
  error?: string | null;
  done_at?: string | null;
  claimed_at?: string | null;
}

const iso = (value: string): string => new Date(value).toISOString();

/** A person's name as a post states it: first and last, else their X handle. */
export function milestoneProfileName(row: MilestoneProfileRow | null): string {
  if (!row) return "";
  return personName(row.first_name, row.last_name) || row.x_handle || "";
}

/**
 * The mute/override (and sent-post) lookup, keyed on the RULE's entity kind plus the EVENT's ids,
 * never on `event.entity_type`: `podcast.new_nomination` is a podcast rule whose event is written
 * pair-typed so the post can name the guest, and a podcast-page mute has to catch it.
 */
function refWhere(table: typeof overrides | typeof posts, ref: MilestoneEntityRef): SQL {
  const kind = eq(table.entityType, ref.kind);
  if (ref.kind === "podcast") return and(kind, eq(table.podcastId, ref.podcastId ?? ""), isNull(table.profileId))!;
  if (ref.kind === "speaker") return and(kind, eq(table.profileId, ref.profileId ?? ""), isNull(table.podcastId))!;
  return and(kind, eq(table.podcastId, ref.podcastId ?? ""), eq(table.profileId, ref.profileId ?? ""))!;
}

export async function getMilestoneEvent(db: Db, { id }: { id: string }): Promise<MilestoneEventRow | null> {
  const [row] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    rule_key: row.ruleKey as MilestoneRuleKey,
    entity_type: row.entityType as MilestoneEntityKind,
    podcast_id: row.podcastId,
    profile_id: row.profileId,
    threshold: row.threshold,
    metric_value: row.metricValue === null ? null : Number(row.metricValue),
    set_hash: row.setHash,
    attempts: row.attempts,
    status: row.status as MilestoneEventStatus,
    created_at: iso(row.createdAt),
    error: row.error,
  };
}

/**
 * The re-entry guard's read: the event's most recent post row, or null when none was ever written.
 * A crash between the send and the status write leaves a row behind; it is the only evidence the
 * send happened, because the EVENT still says `claimed` and the detector offers it again.
 */
export async function getLatestMilestonePost(db: Db, { eventId }: { eventId: string }): Promise<PriorPostRow | null> {
  const [row] = await db.select({ id: posts.id, status: posts.status, createdAt: posts.createdAt }).from(posts).where(eq(posts.eventId, eventId)).orderBy(desc(posts.createdAt)).limit(1);
  return row ? { id: row.id, status: row.status as MilestonePostStatus, created_at: iso(row.createdAt) } : null;
}

export async function getMilestoneRule(db: Db, { ruleKey }: { ruleKey: string }): Promise<MilestoneRuleRow | null> {
  const [row] = await db.select().from(rules).where(eq(rules.ruleKey, ruleKey)).limit(1);
  return row ? { rule_key: row.ruleKey as MilestoneRuleKey, entity_type: row.entityType as MilestoneEntityKind, enabled: row.enabled, ladder: row.ladder, cadence: row.cadence } : null;
}

export async function getMilestoneTweetConfig(db: Db): Promise<MilestoneTweetConfig | null> {
  const [row] = await db.select().from(tweetConfig).limit(1);
  return row ? { enabled: row.enabled, test_mode: row.testMode, x_posting_enabled: row.xPostingEnabled } : null;
}

export async function getDefaultMilestoneTemplate(db: Db, { ruleKey }: { ruleKey: string }): Promise<MilestoneTemplateRow | null> {
  const [row] = await db.select({ template: templates.template, enabled: templates.enabled }).from(templates).where(and(eq(templates.ruleKey, ruleKey), eq(templates.isDefault, true))).limit(1);
  return row ?? null;
}

export async function getMilestoneOverride(db: Db, { ruleKey, ref }: { ruleKey: string; ref: MilestoneEntityRef }): Promise<MilestoneOverrideRow | null> {
  const [row] = await db.select({ template_override: overrides.templateOverride, muted: overrides.muted }).from(overrides).where(and(eq(overrides.ruleKey, ruleKey), refWhere(overrides, ref))).limit(1);
  return row ?? null;
}

export async function getMilestonePodcast(db: Db, { id }: { id: string }): Promise<MilestonePodcastRow | null> {
  const [row] = await db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, id)).limit(1);
  return row ?? null;
}

const profileColumns = { id: profiles.id, first_name: profiles.firstName, last_name: profiles.lastName, slug: profiles.slug, x_handle: profiles.xHandle };

export async function getMilestoneProfile(db: Db, { id }: { id: string }): Promise<MilestoneProfileRow | null> {
  const [row] = await db.select(profileColumns).from(profiles).where(eq(profiles.id, id)).limit(1);
  return row ?? null;
}

/**
 * The show's board the way the detector (`detect_milestone_windows()` 5d) ranks it: signatures per
 * nominee, count DESC then nominee id ASC (NULLs last), three rows. The tie-break is part of the hash,
 * so it must match the detector exactly or every board with a tie looks stale and stops posting.
 * Under three nominees there is no top three; a NULL nominee group occupies a rank but has no id.
 */
export async function getLeaderboardTopThree(db: Db, { podcastId }: { podcastId: string }): Promise<LeaderboardTopThree | null> {
  const votes = count();
  const ranked = await db
    .select({ id: ns.nomineeProfileId, votes })
    .from(ns)
    .where(eq(ns.podcastId, podcastId))
    .groupBy(ns.nomineeProfileId)
    .orderBy(desc(votes), sql`${ns.nomineeProfileId} asc nulls last`)
    .limit(3);
  if (ranked.length < 3) return null;
  const ids = ranked.map((r) => r.id).filter((id): id is string => Boolean(id));
  const people = ids.length ? await db.select(profileColumns).from(profiles).where(inArray(profiles.id, ids)) : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  return { ids, names: ids.map((id) => milestoneProfileName(byId.get(id) ?? null)) };
}

/** The highest threshold this rule and entity actually POSTED since `sinceIso`, or null. */
export async function maxSentMilestoneThreshold(db: Db, { ruleKey, ref, sinceIso }: { ruleKey: string; ref: MilestoneEntityRef; sinceIso: string }): Promise<number | null> {
  const [row] = await db
    .select({ top: max(events.threshold) })
    .from(posts)
    .innerJoin(events, eq(events.id, posts.eventId))
    .where(and(eq(posts.ruleKey, ruleKey), eq(posts.status, "sent"), gte(posts.createdAt, sinceIso), refWhere(posts, ref)));
  return row?.top ?? null;
}

/** A send about to happen: its row, written `posting` first (the evidence a crash leaves behind). */
export async function insertMilestonePost(db: Db, input: InsertPostInput): Promise<{ id: string }> {
  const [row] = await db
    .insert(posts)
    .values({
      eventId: input.event_id,
      ruleKey: input.rule_key,
      entityType: input.entity_type,
      podcastId: input.podcast_id,
      profileId: input.profile_id,
      content: input.content,
      contentHash: input.content_hash,
      cardUrl: input.card_url,
      isTest: input.is_test,
      source: input.source,
      postedBy: input.posted_by,
      status: "posting",
    })
    .returning({ id: posts.id });
  return row;
}

export async function updateMilestonePost(db: Db, { id, patch }: { id: string; patch: UpdatePostInput }): Promise<void> {
  await db
    .update(posts)
    .set({ status: patch.status, ...(patch.tweet_id !== undefined ? { tweetId: patch.tweet_id } : {}), ...(patch.error !== undefined ? { error: patch.error } : {}) })
    .where(eq(posts.id, id));
}

export async function markMilestonePostSent(db: Db, { id, tweetId }: { id: string; tweetId: string }): Promise<void> {
  await db.update(posts).set({ status: "sent", tweetId, error: null }).where(eq(posts.id, id));
}

export async function updateMilestoneEvent(db: Db, { id, patch }: { id: string; patch: UpdateEventInput }): Promise<void> {
  await db
    .update(events)
    .set({
      status: patch.status,
      ...(patch.attempts !== undefined ? { attempts: patch.attempts } : {}),
      ...(patch.error !== undefined ? { error: patch.error } : {}),
      ...(patch.done_at !== undefined ? { doneAt: patch.done_at } : {}),
      ...(patch.claimed_at !== undefined ? { claimedAt: patch.claimed_at } : {}),
    })
    .where(eq(events.id, id));
}

/** Ambiguous posts created between `newerThanIso` and `olderThanIso`, newest first (the reconcile sweep's list). */
export async function listAmbiguousMilestonePosts(db: Db, { olderThanIso, newerThanIso }: { olderThanIso: string; newerThanIso: string }): Promise<AmbiguousPostRow[]> {
  const rows = await db
    .select({ id: posts.id, event_id: posts.eventId, content: posts.content, content_hash: posts.contentHash, createdAt: posts.createdAt })
    .from(posts)
    .where(and(eq(posts.status, "ambiguous"), lte(posts.createdAt, olderThanIso), gte(posts.createdAt, newerThanIso)))
    .orderBy(desc(posts.createdAt), asc(posts.id));
  return rows.map(({ createdAt, ...row }) => ({ ...row, created_at: iso(createdAt) }));
}

/**
 * The boot backstop: a row still `posting` long after the process that wrote it died is a send whose
 * outcome nobody learned, which is the definition of ambiguous, so it moves there (never `failed`,
 * which invites a retry of a post that may be live). Answers how many moved.
 */
export async function reapStaleMilestonePosts(db: Db, { olderThanIso }: { olderThanIso: string }): Promise<number> {
  const reaped = await db
    .update(posts)
    .set({ status: "ambiguous", error: "reaped at boot" })
    .where(and(eq(posts.status, "posting"), lt(posts.createdAt, olderThanIso)))
    .returning({ id: posts.id });
  return reaped.length;
}
