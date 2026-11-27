import { and, asc, eq, gte, inArray, isNotNull, lte, ne, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures, podcastTracking, podcasts } from "@/db/schema";

/**
 * THE TRACKED SHOWS (`podcast_tracking`): which shows the index watches and each one's poll state.
 * The feed checker claims due rows and records each check here; the selection script writes the
 * realtime set; the WebSub callback confirms a hub's subscription.
 */

export type TrackingTier = "realtime" | "standard" | "paused";
export type TrackedReason = "nominations" | "chart" | "manual" | "video";

/** A claimed row, as the checker reads it. */
export interface TrackingRow {
  podcast_id: string;
  tier: TrackingTier;
  feed_url: string;
  host_family: string;
  poll_interval_s: number;
  etag: string | null;
  last_modified: string | null;
  consecutive_failures: number;
  websub_hub: string | null;
  websub_topic: string | null;
  websub_lease_until: string | null;
}

const TRACKING_ROW = {
  podcast_id: podcastTracking.podcastId,
  tier: podcastTracking.tier,
  feed_url: podcastTracking.feedUrl,
  host_family: podcastTracking.hostFamily,
  poll_interval_s: podcastTracking.pollIntervalS,
  etag: podcastTracking.etag,
  last_modified: podcastTracking.lastModified,
  consecutive_failures: podcastTracking.consecutiveFailures,
  websub_hub: podcastTracking.websubHub,
  websub_topic: podcastTracking.websubTopic,
  websub_lease_until: podcastTracking.websubLeaseUntil,
  next_check_at: podcastTracking.nextCheckAt,
};

/**
 * Due feeds for one checker pass (`claim_feed_checks`, retired): rows not paused, due, whose lease is
 * free or expired, oldest due first, locked `FOR UPDATE SKIP LOCKED` and leased for `leaseSeconds` in
 * one statement. The lease stops a second checker (or a slow first one) from checking the same feed
 * and expires on its own if the checker dies mid-flight.
 */
export async function claimFeedChecks(db: Db, { limit, leaseSeconds }: { limit: number; leaseSeconds: number }): Promise<TrackingRow[]> {
  if (limit <= 0) return [];
  const due = db
    .select({ id: podcastTracking.podcastId })
    .from(podcastTracking)
    .where(
      and(
        ne(podcastTracking.tier, "paused"),
        lte(podcastTracking.nextCheckAt, sql`now()`),
        or(sql`${podcastTracking.leaseUntil} is null`, sql`${podcastTracking.leaseUntil} < now()`),
      ),
    )
    .orderBy(asc(podcastTracking.nextCheckAt))
    .limit(limit)
    .for("update", { skipLocked: true });
  const rows = await db
    .update(podcastTracking)
    .set({ leaseUntil: sql`now() + make_interval(secs => ${leaseSeconds})` })
    .where(inArray(podcastTracking.podcastId, due))
    .returning(TRACKING_ROW);
  // RETURNING keeps no order: hand them back oldest due first, as claimed.
  return rows
    .sort((a, b) => Date.parse(a.next_check_at) - Date.parse(b.next_check_at))
    .map(({ next_check_at: _next, ...row }) => ({ ...row, tier: row.tier as TrackingTier }));
}

/** What one feed check writes back (the checker builds it from the outcome). Omitted keys stay as they are. */
export interface FeedCheckPatch {
  last_checked_at?: string;
  lease_until?: string | null;
  last_status?: number | null;
  last_error?: string | null;
  consecutive_failures?: number;
  next_check_at?: string;
  etag?: string | null;
  last_modified?: string | null;
  last_changed_at?: string;
  last_new_episode_at?: string;
  host_family?: string;
  poll_interval_s?: number;
  websub_hub?: string | null;
  websub_topic?: string | null;
  /** The URL the feed answered from, after redirects. */
  feed_url?: string;
}

export async function recordFeedCheck(db: Db, { podcastId, patch }: { podcastId: string; patch: FeedCheckPatch }): Promise<void> {
  await db
    .update(podcastTracking)
    .set({
      lastCheckedAt: patch.last_checked_at,
      leaseUntil: patch.lease_until,
      lastStatus: patch.last_status,
      lastError: patch.last_error,
      consecutiveFailures: patch.consecutive_failures,
      nextCheckAt: patch.next_check_at,
      etag: patch.etag,
      lastModified: patch.last_modified,
      lastChangedAt: patch.last_changed_at,
      lastNewEpisodeAt: patch.last_new_episode_at,
      hostFamily: patch.host_family,
      pollIntervalS: patch.poll_interval_s,
      websubHub: patch.websub_hub,
      websubTopic: patch.websub_topic,
      feedUrl: patch.feed_url,
    })
    .where(eq(podcastTracking.podcastId, podcastId));
}

// ─── WebSub ─────────────────────────────────────────────────────────────────

export interface WebsubRow {
  podcast_id: string;
  websub_hub: string | null;
  websub_topic: string | null;
  websub_lease_until: string | null;
}

/** Every unpaused show whose feed advertises a hub: the renewal subscribes or renews each. */
export async function listWebsubSubscriptions(db: Db): Promise<WebsubRow[]> {
  return db
    .select({
      podcast_id: podcastTracking.podcastId,
      websub_hub: podcastTracking.websubHub,
      websub_topic: podcastTracking.websubTopic,
      websub_lease_until: podcastTracking.websubLeaseUntil,
    })
    .from(podcastTracking)
    .where(and(isNotNull(podcastTracking.websubHub), ne(podcastTracking.tier, "paused")));
}

/**
 * A hub's verification of our subscription: `true` when `topic` is the topic we subscribed this show
 * to; then a granted lease (`leaseUntil`) is recorded. `false` for any other topic or an untracked show.
 */
export async function confirmWebsubSubscription(db: Db, { podcastId, topic, leaseUntil }: { podcastId: string; topic: string; leaseUntil: string | null }): Promise<boolean> {
  const ours = and(eq(podcastTracking.podcastId, podcastId), eq(podcastTracking.websubTopic, topic));
  const rows = leaseUntil
    ? await db.update(podcastTracking).set({ websubLeaseUntil: leaseUntil }).where(ours).returning({ id: podcastTracking.podcastId })
    : await db.select({ id: podcastTracking.podcastId }).from(podcastTracking).where(ours).limit(1);
  return rows.length > 0;
}

// ─── The tracked-set selection (scripts/podcast-index/selectTracked.ts) ─────

export interface PodcastFeed {
  podcast_id: string;
  name: string;
  feed_url: string | null;
  itunes_id: number | null;
}

/** Shows by Apple id or by our id (either list may be empty), with their feed. */
export async function listPodcastFeeds(db: Db, { itunesIds = [], podcastIds = [] }: { itunesIds?: number[]; podcastIds?: string[] }): Promise<PodcastFeed[]> {
  if (itunesIds.length === 0 && podcastIds.length === 0) return [];
  return db
    .select({ podcast_id: podcasts.id, name: podcasts.name, feed_url: podcasts.feedUrl, itunes_id: podcasts.itunesId })
    .from(podcasts)
    .where(or(itunesIds.length ? inArray(podcasts.itunesId, itunesIds) : undefined, podcastIds.length ? inArray(podcasts.id, podcastIds) : undefined));
}

/**
 * Distinct voters per show since `since`: a voter is a profile, or (signed out) an email. The
 * demand half of the tracked-set ranking. Emails are grouped on, never returned.
 */
export async function countVotersByPodcast(db: Db, { since }: { since: string }): Promise<Array<{ podcast_id: string; voters: number }>> {
  const voter = sql`coalesce(${nominationSignatures.signerId}::text, 'email:' || lower(trim(${nominationSignatures.email})))`;
  const rows = await db
    .select({ podcast_id: nominationSignatures.podcastId, voters: sql<number>`count(distinct ${voter})` })
    .from(nominationSignatures)
    .where(gte(nominationSignatures.createdAt, since))
    .groupBy(nominationSignatures.podcastId);
  return rows.map((r) => ({ podcast_id: r.podcast_id, voters: Number(r.voters) }));
}

export interface RealtimeShow {
  podcastId: string;
  rank: number;
  reason: TrackedReason;
  feedUrl: string;
  hostFamily: string;
  pollIntervalS: number;
}

/**
 * Makes `shows` the realtime set, in one transaction: each is upserted realtime and transcribed, due
 * now; any other realtime row (except a pinned `manual` one) drops to the standard tier, untranscribed,
 * polled every `standardPollIntervalS`. Returns how many rows were demoted.
 */
export async function applyRealtimeSet(db: Db, { shows, standardPollIntervalS }: { shows: RealtimeShow[]; standardPollIntervalS: number }): Promise<{ written: number; demoted: number }> {
  return db.transaction(async (tx) => {
    for (const s of shows) {
      const row = {
        tier: "realtime",
        rank: s.rank,
        reason: s.reason,
        transcribe: true,
        feedUrl: s.feedUrl,
        hostFamily: s.hostFamily,
        pollIntervalS: s.pollIntervalS,
        nextCheckAt: sql`now()`,
      };
      await tx
        .insert(podcastTracking)
        .values({ podcastId: s.podcastId, ...row })
        .onConflictDoUpdate({ target: podcastTracking.podcastId, set: row });
    }
    const keep = shows.map((s) => s.podcastId);
    const demoted = await tx
      .update(podcastTracking)
      .set({ tier: "standard", transcribe: false, pollIntervalS: standardPollIntervalS })
      .where(and(eq(podcastTracking.tier, "realtime"), ne(podcastTracking.reason, "manual"), keep.length ? notInArray(podcastTracking.podcastId, keep) : undefined))
      .returning({ id: podcastTracking.podcastId });
    return { written: shows.length, demoted: demoted.length };
  });
}
