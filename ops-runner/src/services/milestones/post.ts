import { log } from "../../log";
import { errorMessage } from "../../errorMessage";
import type { MilestoneEntityKind, MilestoneRuleKey } from "@/constants/milestone_registry";
import { createXClient, isIndeterminateXError, type XClient } from "../x/client";
import { contentHash, leaderboardSetHash } from "./hash";
import { createMilestoneStore } from "./load";
import { MAX_POST_LENGTH, overrideRefFor, renderEventPost } from "./render";
import type { MilestoneEventRow, MilestoneStore } from "./types";

/**
 * THE POSTING STATE MACHINE. Its correctness is the feature, and the property it
 * exists to hold is: a milestone is never posted twice.
 *
 *   step                                   milestone_posts   milestone_events
 *   ────────────────────────────────────── ───────────────── ──────────────────────────
 *   gates say no (see SkipReason)          no row            per-reason, below
 *   either posting switch is off           failed            pending, NO attempt spent
 *   render / hydrate / 280 fails           no row            pending, attempts+1 (or failed at the cap)
 *   test mode                              test_mode         done
 *   sent                                   sent + tweet_id   done
 *   threw BEFORE the request was issued    failed            pending, attempts+1 (or failed at the cap)
 *   threw AFTER the request was issued     ambiguous         done, with the error
 *
 * The last two rows are the whole design. A request that never left definitely
 * created nothing, so retrying is safe. A request whose outcome we never learned
 * may be live on X, so it is NEVER retried — `ambiguous` is the honest record of
 * "we do not know", and the reconcile sweep is what resolves it later.
 *
 * The post row is written BEFORE the send, with the content hash, because that
 * hash is the only way to recognise the tweet afterwards if the answer is lost.
 */

/** Attempts a single event gets before the poster gives up. */
export const MAX_ATTEMPTS = 3;
/** dispatch_milestone_events() only claims the last 24h; anything older is a bug. */
export const EVENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Momentum is a 7-day metric, so a supersede check looks back exactly that far. */
export const MOMENTUM_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const MOMENTUM_RULES = new Set<MilestoneRuleKey>(["speaker.momentum", "podcast.momentum"]);

export type SkipReason =
  | "not-found"
  | `not-actionable:${string}`
  | "expired"
  | "posting-disabled"
  | "posting-disabled-env"
  | "rule-disabled"
  | "muted"
  | "stale-leaderboard"
  | "superseded"
  | "prior-attempt-unresolved";

export interface MilestonePostReport {
  posted: Array<{ eventId: string | null; postId: string; tweetId: string }>;
  testMode: Array<{ eventId: string | null; postId: string }>;
  ambiguous: Array<{ eventId: string | null; postId: string; error: string }>;
  failed: Array<{ eventId: string | null; postId: string | null; error: string; willRetry: boolean }>;
  skipped: Array<{ eventId: string; reason: SkipReason }>;
}

export interface ManualPostInput {
  entity: { kind: MilestoneEntityKind; podcastId: string | null; profileId: string | null };
  ruleKey: MilestoneRuleKey | null;
  text: string;
  cardUrl: string | null;
  test: boolean;
  postedBy: string;
}

export interface MilestonePostDeps {
  store?: MilestoneStore;
  client?: XClient;
  now?: () => Date;
  appBaseUrl?: string;
}

function emptyReport(): MilestonePostReport {
  return { posted: [], testMode: [], ambiguous: [], failed: [], skipped: [] };
}

function messageOf(err: unknown): string {
  return errorMessage(err);
}

export async function postMilestoneEvents(
  eventIds: string[],
  deps: MilestonePostDeps = {},
): Promise<MilestonePostReport> {
  const store = deps.store ?? createMilestoneStore();
  const client = deps.client ?? createXClient();
  const now = deps.now ?? (() => new Date());
  const report = emptyReport();

  // Strictly sequential. Two sends racing on the same account is how the same
  // milestone goes out twice, and the queue's concurrency is 1 for the same reason.
  for (const eventId of eventIds) {
    try {
      await postOneEvent(eventId, { store, client, now, appBaseUrl: deps.appBaseUrl }, report);
    } catch (err) {
      // A store failure outside the per-step handling: the event is left exactly as
      // it was, so `reclaim_stale_claims()` re-offers it within the hour — which is
      // why this reports willRetry TRUE even though the poster itself gave up. The
      // re-entry guard above is what makes that re-offer safe.
      log.error("[milestones] event handling threw", { eventId, error: messageOf(err) });
      report.failed.push({ eventId, postId: null, error: messageOf(err), willRetry: true });
    }
  }
  return report;
}

interface ResolvedDeps {
  store: MilestoneStore;
  client: XClient;
  now: () => Date;
  appBaseUrl?: string;
}

async function postOneEvent(
  eventId: string,
  deps: ResolvedDeps,
  report: MilestonePostReport,
): Promise<void> {
  const { store, client, now } = deps;

  const event = await store.getEvent(eventId);
  if (!event) {
    report.skipped.push({ eventId, reason: "not-found" });
    return;
  }

  // `baseline` rows are history: thresholds already passed before the system was
  // switched on, rungs reconciled below one already recorded, and events retired
  // by the 24-hour expiry. None of them are for posting.
  if (event.status !== "pending" && event.status !== "claimed") {
    report.skipped.push({ eventId, reason: `not-actionable:${event.status}` });
    return;
  }

  const age = now().getTime() - new Date(event.created_at).getTime();
  if (age > EVENT_MAX_AGE_MS) {
    await store.updateEvent(event.id, { status: "baseline", error: "expired unposted" });
    report.skipped.push({ eventId, reason: "expired" });
    return;
  }

  // Re-checked HERE, not just by the dispatcher: a claim can sit for minutes and
  // an admin can turn either switch off in between. A missing config row reads as
  // off, because the safe reading of "cannot tell" is "do not post".
  const config = await store.getTweetConfig();
  if (!config?.x_posting_enabled) {
    await requeue(store, event, report, "posting-disabled");
    return;
  }

  const rule = await store.getRule(event.rule_key);
  if (!rule) {
    await failEvent(store, event, `no milestone_rules row for ${event.rule_key}`, report, null, now);
    return;
  }
  if (!rule.enabled) {
    await requeue(store, event, report, "rule-disabled");
    return;
  }

  const ref = overrideRefFor(rule, event);
  const override = await store.getOverride(event.rule_key, ref);
  if (override?.muted) {
    await closeEvent(store, event, "skipped: muted", now);
    report.skipped.push({ eventId, reason: "muted" });
    return;
  }

  // podcast.leaderboard posts a SET, and a set goes stale. The event carries the
  // hash of the ordered top-3 at detection time; if the board has moved since,
  // posting it would announce yesterday's board as this week's.
  let top3: string[] | undefined;
  if (event.rule_key === "podcast.leaderboard") {
    const board = event.podcast_id ? await store.getTopThree(event.podcast_id) : null;
    if (!board || leaderboardSetHash(board.ids) !== event.set_hash) {
      log.info("[milestones] leaderboard changed since detection; not posting", { eventId });
      await closeEvent(store, event, "skipped: leaderboard changed since detection", now);
      report.skipped.push({ eventId, reason: "stale-leaderboard" });
      return;
    }
    top3 = board.names;
  }

  // Momentum is the one metric that can go DOWN. The DB will happily enqueue a
  // lower rung after a higher one inside the same week (50 posted, the count
  // decays to 30, and 25 gets a fresh dedupe key); announcing the smaller number
  // as news is the bug that guards against.
  if (MOMENTUM_RULES.has(event.rule_key) && event.threshold !== null) {
    const since = new Date(now().getTime() - MOMENTUM_WINDOW_MS).toISOString();
    const highest = await store.maxSentThreshold(event.rule_key, ref, since);
    if (highest !== null && event.threshold < highest) {
      await closeEvent(store, event, "superseded", now);
      report.skipped.push({ eventId, reason: "superseded" });
      return;
    }
  }

  // THE RE-ENTRY GUARD. A crash between `createTweet` returning and the status
  // write leaves the post row `posting` (the boot reaper moves it to `ambiguous`)
  // while the EVENT is still `claimed` — and `reclaim_stale_claims()` resets a
  // stale claim to `pending` an hour later, whereupon the dispatcher re-claims it.
  // The dispatcher never looks at `milestone_posts`, so without this read the same
  // milestone goes out twice. Only a `failed` row means nothing was sent.
  const prior = await store.getLatestPostForEvent(event.id);
  if (prior && prior.status !== "failed") {
    const reason = `prior attempt unresolved: post ${prior.id} is ${prior.status}`;
    log.warn("[milestones] refusing to re-post an event with an unresolved attempt", {
      eventId,
      postId: prior.id,
      postStatus: prior.status,
    });
    await closeEvent(store, event, reason, now);
    report.skipped.push({ eventId, reason: "prior-attempt-unresolved" });
    return;
  }

  let content: string;
  let entityType: MilestoneEntityKind;
  try {
    const rendered = await renderEventPost(event, rule, store, {
      appBaseUrl: deps.appBaseUrl,
      top3,
    });
    content = rendered.content;
    entityType = rendered.entityType;
  } catch (err) {
    // Nothing was composed, so there is nothing to record as a post attempt. The
    // event carries the reason and comes back for another try.
    await failEvent(store, event, messageOf(err), report, null, now);
    return;
  }

  const post = await store.insertPost({
    event_id: event.id,
    rule_key: event.rule_key,
    entity_type: entityType,
    podcast_id: event.podcast_id,
    profile_id: event.profile_id,
    content,
    content_hash: contentHash(content),
    // O1: an auto post is text plus a link in this phase. Cards are the composer's.
    card_url: null,
    is_test: config.test_mode,
    source: "auto",
    posted_by: null,
  });

  if (config.test_mode) {
    await store.updatePost(post.id, { status: "test_mode" });
    await closeEvent(store, event, null, now);
    report.testMode.push({ eventId: event.id, postId: post.id });
    return;
  }

  try {
    const tweet = await client.createTweet({ text: content });
    await store.markPostSent(post.id, tweet.id);
    await closeEvent(store, event, null, now);
    report.posted.push({ eventId: event.id, postId: post.id, tweetId: tweet.id });
  } catch (err) {
    const message = messageOf(err);
    if (isPostingDisabled(err)) {
      // THE TWO KILL SWITCHES ARE ONE FACT. `X_POSTING_ENABLED` on the droplet and
      // `milestone_tweet_config.x_posting_enabled` in the DB both mean "not now",
      // and the DB one requeues for free (above). Treating the deploy one as the
      // event's own failure spent an attempt every 5-minute sweep, so an unarmed
      // droplet marked the event `failed` in about fifteen minutes — terminal, and
      // invisible on every admin surface. It costs no attempt here either.
      //
      // The POST row is still `failed`, and must be: this error is raised before a
      // request is issued, so nothing was sent, and only a `failed` prior lets the
      // re-entry guard try the event again once a switch moves back.
      await store.updatePost(post.id, { status: "failed", error: message });
      await requeue(store, event, report, "posting-disabled-env");
      return;
    }
    if (isIndeterminateXError(err) || isUnclassified(err)) {
      // We are inside the send phase, so an error nobody classified is treated as
      // "it may have gone out". Wrong in the safe direction: a human resolves an
      // ambiguous row, whereas a wrong retry duplicates a post publicly.
      await store.updatePost(post.id, { status: "ambiguous", error: message });
      await closeEvent(store, event, message, now);
      report.ambiguous.push({ eventId: event.id, postId: post.id, error: message });
      return;
    }
    await store.updatePost(post.id, { status: "failed", error: message });
    await failEvent(store, event, message, report, post.id, now);
  }
}

/**
 * The deploy switch, recognised BY NAME like every other classification here so
 * it survives crossing a module boundary. A manual post is deliberately not
 * routed through this: it carries no event to requeue, and the admin who pressed
 * the button is watching the answer.
 */
function isPostingDisabled(err: unknown): boolean {
  return err instanceof Error && err.name === "PostingDisabledError";
}

/**
 * True for anything the X client did not label. Every error it raises carries a
 * name, so an unnamed one came from somewhere else in the send phase and its
 * outcome is genuinely unknown.
 */
function isUnclassified(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  return ![
    "PostingDisabledError",
    "XRequestNotSentError",
    "XRequestRejectedError",
    "MilestoneRenderError",
  ].includes(name);
}

/** A switch moved under us. Not the event's fault, so it costs no attempt. */
async function requeue(
  store: MilestoneStore,
  event: MilestoneEventRow,
  report: MilestonePostReport,
  reason: SkipReason,
): Promise<void> {
  await store.updateEvent(event.id, { status: "pending", claimed_at: null });
  report.skipped.push({ eventId: event.id, reason });
}

/** The poster is finished with this event. `error` records why, when there is a why. */
async function closeEvent(
  store: MilestoneStore,
  event: MilestoneEventRow,
  error: string | null,
  now: () => Date,
): Promise<void> {
  // `error` is set to null, not omitted, when there is nothing to say: a retry that
  // finally succeeds must not leave the previous attempt's message on the row,
  // where the hub would render it beside a post that went out fine.
  await store.updateEvent(event.id, {
    status: "done",
    error: error ?? null,
    done_at: now().toISOString(),
  });
}

/**
 * A failure that definitely created nothing. Retry until the cap, then stop:
 * `reclaim_stale_claims()` bumps `attempts` without ever failing anything on
 * purpose, so giving up is the poster's call over that same counter.
 */
async function failEvent(
  store: MilestoneStore,
  event: MilestoneEventRow,
  error: string,
  report: MilestonePostReport,
  postId: string | null,
  now: () => Date,
): Promise<void> {
  const attempts = (event.attempts ?? 0) + 1;
  const willRetry = attempts < MAX_ATTEMPTS;
  await store.updateEvent(event.id, {
    status: willRetry ? "pending" : "failed",
    attempts,
    error,
    ...(willRetry ? { claimed_at: null } : { done_at: now().toISOString() }),
  });
  report.failed.push({ eventId: event.id, postId, error, willRetry });
}

/**
 * A post an admin wrote by hand. It carries no event, so nothing about it is
 * retried and nothing is deduped: the admin pressing the button IS the decision.
 * Both switches still apply — a kill switch a composer can walk past is not one.
 */
export async function postManualMilestone(
  manual: ManualPostInput,
  deps: MilestonePostDeps = {},
): Promise<MilestonePostReport> {
  const store = deps.store ?? createMilestoneStore();
  const client = deps.client ?? createXClient();
  const report = emptyReport();

  const text = manual.text.trim();
  if (!text) {
    report.failed.push({ eventId: null, postId: null, error: "post text is empty", willRetry: false });
    return report;
  }
  if (text.length > MAX_POST_LENGTH) {
    report.failed.push({
      eventId: null,
      postId: null,
      error: `post is ${text.length} characters, over the ${MAX_POST_LENGTH} limit`,
      willRetry: false,
    });
    return report;
  }

  const config = await store.getTweetConfig();
  const isTest = manual.test || config?.test_mode === true;

  const post = await store.insertPost({
    event_id: null,
    rule_key: manual.ruleKey,
    entity_type: manual.entity.kind,
    podcast_id: manual.entity.podcastId,
    profile_id: manual.entity.profileId,
    content: text,
    content_hash: contentHash(text),
    card_url: manual.cardUrl,
    is_test: isTest,
    source: "manual",
    posted_by: manual.postedBy,
  });

  if (isTest) {
    await store.updatePost(post.id, { status: "test_mode" });
    report.testMode.push({ eventId: null, postId: post.id });
    return report;
  }

  if (!config?.x_posting_enabled) {
    const error = "x_posting_enabled is off";
    await store.updatePost(post.id, { status: "failed", error });
    report.failed.push({ eventId: null, postId: post.id, error, willRetry: false });
    return report;
  }

  // The upload is its OWN attempt, and its failure mode is not the tweet's. Even an
  // indeterminate upload (a 5xx from the media endpoint) leaves no tweet: a media
  // id is not a post. Calling it `ambiguous` would strand the row forever, because
  // the reconcile matches TWEET text and there is no tweet to find.
  let mediaIds: string[] | undefined;
  if (manual.cardUrl) {
    try {
      mediaIds = [await client.uploadMediaFromUrl(manual.cardUrl)];
    } catch (err) {
      const error = `card upload failed, nothing was posted: ${messageOf(err)}`;
      await store.updatePost(post.id, { status: "failed", error });
      report.failed.push({ eventId: null, postId: post.id, error, willRetry: false });
      return report;
    }
  }

  try {
    const tweet = await client.createTweet({ text, mediaIds });
    await store.markPostSent(post.id, tweet.id);
    report.posted.push({ eventId: null, postId: post.id, tweetId: tweet.id });
  } catch (err) {
    const message = messageOf(err);
    if (isIndeterminateXError(err) || isUnclassified(err)) {
      await store.updatePost(post.id, { status: "ambiguous", error: message });
      report.ambiguous.push({ eventId: null, postId: post.id, error: message });
      return report;
    }
    await store.updatePost(post.id, { status: "failed", error: message });
    report.failed.push({ eventId: null, postId: post.id, error: message, willRetry: false });
  }
  return report;
}
