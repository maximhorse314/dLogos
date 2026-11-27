import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { milestoneEntityOverrides, milestoneEvents, milestonePosts } from "@/db/schema";
import { AppError, reportError } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { STALE_POSTING_MS, validateTemplateTokens, type MilestoneRuleKey } from "@/constants/milestone_registry";
import { parseTweetId } from "@/lib/api/hub/tweetUrl";
import { submitMilestonePost } from "@/services/opsRunner";
import { requireDlogosAdmin, type HubActor } from "@/services/admin/actor";

/**
 * The Admin Hub's milestone writes: a page's per-rule override, a hand-written post, and the two
 * resolutions of a post whose send went wrong (mark posted, retry). dLogos admins only (the posts go
 * out from the platform's X account). Every one records the admin (`actor.email`, the verified
 * caller, never the input). NONE of them touches the pending `milestone_events` backlog: that is the
 * dispatcher's to claim, and the flip baselines it.
 *
 * Refusals carry their facts in `details` (the post's status, the unknown tokens) so the action's
 * `effects` can word them.
 */

// ── Override ────────────────────────────────────────────────────────────────

export interface OverrideInput {
  ref: HubEntityRef;
  ruleKey: MilestoneRuleKey;
  /** Absent keeps what is stored; null or blank resets to the default template. */
  override?: string | null;
  muted?: boolean;
  actor: HubActor;
}

/**
 * Mute one milestone rule for one page, or give it its own text. THE TOKENS ARE CHECKED HERE: an
 * unknown `{{token}}` renders as the empty string, so a typo would post a sentence with a hole in it;
 * the save is the last moment a person is present to be told (`milestone_unknown_token`).
 *
 * A PATCH, NOT A REPLACEMENT: the mute switch and the text editor are two controls over one row. The
 * unique index is over COALESCEd uuids, so this reads then writes, in one transaction.
 */
export async function saveMilestoneOverride(db: Db, input: OverrideInput): Promise<{ ruleKey: MilestoneRuleKey; override: string | null; muted: boolean }> {
  requireDlogosAdmin(input.actor);
  const { ref, ruleKey, override, muted } = input;
  // Blank is a reset; storing "" would make the poster render an empty post.
  const trimmed = typeof override === "string" ? override.trim() : override;
  const nextOverride = trimmed ? trimmed : override === undefined ? undefined : null;
  if (typeof nextOverride === "string") {
    const check = validateTemplateTokens(ruleKey, nextOverride);
    if (!check.ok) throw new AppError("milestone_unknown_token", { details: { tokens: check.unknown } });
  }

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: milestoneEntityOverrides.id, templateOverride: milestoneEntityOverrides.templateOverride, muted: milestoneEntityOverrides.muted })
      .from(milestoneEntityOverrides)
      .where(
        and(
          eq(milestoneEntityOverrides.ruleKey, ruleKey),
          eq(milestoneEntityOverrides.entityType, ref.kind),
          ref.podcastId ? eq(milestoneEntityOverrides.podcastId, ref.podcastId) : isNull(milestoneEntityOverrides.podcastId),
          ref.profileId ? eq(milestoneEntityOverrides.profileId, ref.profileId) : isNull(milestoneEntityOverrides.profileId),
        ),
      )
      .limit(1);
    const values = {
      templateOverride: nextOverride === undefined ? current?.templateOverride ?? null : nextOverride,
      muted: muted === undefined ? current?.muted ?? false : muted,
      // The only record of who muted a rule.
      updatedBy: input.actor.email,
    };
    if (current) await tx.update(milestoneEntityOverrides).set(values).where(eq(milestoneEntityOverrides.id, current.id));
    else await tx.insert(milestoneEntityOverrides).values({ ruleKey, entityType: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null, ...values });
    return { ruleKey, override: values.templateOverride, muted: values.muted };
  });
}

// ── A hand-written post ─────────────────────────────────────────────────────

export interface HubPostInput {
  ref: HubEntityRef;
  ruleKey?: MilestoneRuleKey | null;
  text: string;
  cardUrl?: string | null;
  test: boolean;
  actor: HubActor;
}

/**
 * One post from the composer, handed to ops-runner. ONLY EVER `manual`: the worker's `eventIds` path
 * belongs to the dispatcher. ASYNC: posting is a sequence of calls to X, so the worker answers with a
 * job id and the hub reads the resulting row from the milestone view. The 280-character limit is the
 * action's schema AND the worker's.
 */
export async function submitHubPost(_db: Db, input: HubPostInput): Promise<{ jobId: string; deduped: boolean; test: boolean }> {
  requireDlogosAdmin(input.actor);
  const { ref } = input;
  const result = await submitMilestonePost({
    manual: {
      entity: { kind: ref.kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null },
      ruleKey: input.ruleKey ?? null,
      text: input.text,
      cardUrl: input.cardUrl ?? null,
      test: input.test,
      postedBy: input.actor.email,
    },
    requestedBy: input.actor.email,
  });
  return { jobId: result.jobId, deduped: result.deduped, test: input.test };
}

// ── Mark posted ─────────────────────────────────────────────────────────────

/**
 * True only for a row this may resolve: `ambiguous`, or a `posting` row older than
 * `STALE_POSTING_MS` (the process that wrote it is gone). A younger `posting` row is a send in
 * flight; a row with no readable age is refused too.
 */
function isResolvable(post: { status: string; createdAt: string | null }, now: number): boolean {
  if (post.status === "ambiguous") return true;
  if (post.status !== "posting") return false;
  const startedAt = post.createdAt ? new Date(post.createdAt).getTime() : NaN;
  return Number.isFinite(startedAt) && now - startedAt > STALE_POSTING_MS;
}

/**
 * The human half of the reconcile sweep: an admin pastes the tweet a lost send turned out to be.
 * A `sent` row already has its id and a `failed` row definitely did not go out: both are
 * `milestone_post_unresolvable` (details.status). The original `error` is KEPT (the record of why the
 * outcome was unknown); `posted_by` becomes the admin who vouched for the match.
 */
export async function markHubPostPosted(db: Db, input: { postId: string; tweetUrl: string; actor: HubActor }): Promise<{ id: string; status: "sent"; tweetId: string }> {
  requireDlogosAdmin(input.actor);
  const tweetId = parseTweetId(input.tweetUrl);
  if (!tweetId) throw new AppError("invalid_tweet_url");
  const [post] = await db.select({ id: milestonePosts.id, status: milestonePosts.status, createdAt: milestonePosts.createdAt }).from(milestonePosts).where(eq(milestonePosts.id, input.postId)).limit(1);
  if (!post) throw new AppError("not_found", { details: { postId: input.postId } });
  if (!isResolvable(post, Date.now())) throw new AppError("milestone_post_unresolvable", { details: { status: post.status } });
  const updated = await db
    .update(milestonePosts)
    .set({ status: "sent", tweetId, postedBy: input.actor.email })
    // The status this request READ, re-checked in the WHERE: a sweep that resolved the row a second
    // ago wins the race, and the empty return makes that visible as a conflict.
    .where(and(eq(milestonePosts.id, post.id), eq(milestonePosts.status, post.status)))
    .returning({ id: milestonePosts.id });
  if (updated.length === 0) throw new AppError("conflict", { details: { reason: "already_resolved" } });
  return { id: post.id, status: "sent", tweetId };
}

// ── Retry ───────────────────────────────────────────────────────────────────

const RETRYABLE = new Set(["failed", "ambiguous"]);

/** An event in these states is still the poster's; it may yet post by itself. */
const LIVE_EVENT_STATUSES = new Set(["pending", "claimed"]);

/**
 * Sends a post's text again, as a fresh manual post. NOTHING IS REPLAYED IN PLACE: the old row keeps
 * its terminal status and error, annotated (appended, never over) with who retried it and when.
 *
 * `failed` AND `ambiguous` (an ambiguous retry MIGHT be a second post; `originalStatus` lets the
 * caller say so). A failed row whose event is still `pending`/`claimed` is queued for the poster's
 * own retry (`milestone_event_live`). A double-click collapses in the worker's dedupe.
 */
export async function retryHubPost(
  db: Db,
  input: { postId: string; actor: HubActor },
): Promise<{ jobId: string; deduped: boolean; originalPostId: string; originalStatus: string }> {
  requireDlogosAdmin(input.actor);
  const [post] = await db.select().from(milestonePosts).where(eq(milestonePosts.id, input.postId)).limit(1);
  if (!post) throw new AppError("not_found", { details: { postId: input.postId } });
  if (!RETRYABLE.has(post.status)) throw new AppError("milestone_post_not_retryable", { details: { status: post.status } });

  // The duplicate window: the poster still has this one.
  if (post.eventId) {
    const [event] = await db.select({ status: milestoneEvents.status }).from(milestoneEvents).where(eq(milestoneEvents.id, post.eventId)).limit(1);
    if (event && LIVE_EVENT_STATUSES.has(event.status)) throw new AppError("milestone_event_live");
  }

  // Submit FIRST, annotate after: the annotation is a claim about something that happened.
  const result = await submitMilestonePost({
    manual: {
      entity: { kind: post.entityType as HubEntityRef["kind"], podcastId: post.podcastId, profileId: post.profileId },
      ruleKey: (post.ruleKey as MilestoneRuleKey | null) ?? null,
      text: post.content,
      cardUrl: post.cardUrl,
      // The original's mode: a rehearsal retried live would send something nobody chose to send.
      test: post.isTest,
      postedBy: input.actor.email,
    },
    requestedBy: input.actor.email,
  });

  // Best-effort audit (the post already went to the queue), and not when the submission deduped.
  if (!result.deduped) {
    const note = `retried by ${input.actor.email} at ${new Date().toISOString()}`;
    await db
      .update(milestonePosts)
      .set({ error: post.error ? `${post.error} · ${note}` : note })
      .where(eq(milestonePosts.id, post.id))
      .catch((error) => reportError(error, { where: "milestone retry audit note", postId: post.id }));
  }
  return { jobId: result.jobId, deduped: result.deduped, originalPostId: post.id, originalStatus: post.status };
}
