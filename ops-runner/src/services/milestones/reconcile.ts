import { log } from "../../log";
import { STALE_POSTING_MS } from "@/constants/milestone_registry";
import { createXClient, type XClient } from "../x/client";
import { contentHash } from "./hash";
import { createMilestoneStore } from "./load";
import type { MilestoneStore } from "./types";

/**
 * The other half of the never-duplicate design.
 *
 * `ambiguous` means a send left this process and never answered, so the post may
 * or may not be live on X. The state machine refuses to retry those. This sweep
 * is how they get resolved: read the account's own timeline and look for a tweet
 * whose text hashes to the same value the row recorded before sending.
 *
 * A match promotes the row to `sent` with the real tweet id. NO match changes
 * nothing — the row stays ambiguous, because "not in the last 100 tweets" is not
 * evidence that nothing was posted.
 */

/** Younger than this, a send may legitimately still be in flight. */
export const MIN_AGE_MS = 2 * 60 * 1000;
/** Older than this, a 100-tweet timeline read can no longer be trusted to hold it. */
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const TIMELINE_PAGE = 100;

export interface ReconcileReport {
  checked: number;
  matched: number;
  unmatched: number;
  resolved: Array<{ postId: string; tweetId: string }>;
}

export interface ReconcileDeps {
  store?: MilestoneStore;
  client?: XClient;
  now?: () => Date;
}

export async function reconcileAmbiguousPosts(deps: ReconcileDeps = {}): Promise<ReconcileReport> {
  const store = deps.store ?? createMilestoneStore();
  const client = deps.client ?? createXClient();
  const now = deps.now ?? (() => new Date());

  const at = now().getTime();
  const rows = await store.listAmbiguousPosts(
    new Date(at - MIN_AGE_MS).toISOString(),
    new Date(at - MAX_AGE_MS).toISOString(),
  );

  const report: ReconcileReport = { checked: rows.length, matched: 0, unmatched: 0, resolved: [] };
  if (rows.length === 0) return report;

  const userId = await client.resolveOwnUserId();
  const tweets = await client.listRecentTweets(userId, TIMELINE_PAGE);

  // One timeline read for the whole sweep, indexed by the SAME normalized hash the
  // row was written with. Both sides strip URLs, because X rewrites every link.
  const byHash = new Map<string, string[]>();
  for (const tweet of tweets) {
    const key = contentHash(tweet.text);
    const bucket = byHash.get(key);
    if (bucket) bucket.push(tweet.id);
    else byHash.set(key, [tweet.id]);
  }

  const claimed = new Set<string>();
  for (const row of rows) {
    const candidates = byHash.get(row.content_hash) ?? [];
    const tweetId = candidates.find((id) => !claimed.has(id));
    if (!tweetId) {
      report.unmatched += 1;
      continue;
    }
    // Two rows with identical text are at most one of them THAT tweet; handing the
    // same id to both would invent a second post that never existed.
    claimed.add(tweetId);
    await store.markPostSent(row.id, tweetId);
    report.matched += 1;
    report.resolved.push({ postId: row.id, tweetId });
  }

  log.info("[milestones] reconcile swept ambiguous posts", {
    checked: report.checked,
    matched: report.matched,
    unmatched: report.unmatched,
  });
  return report;
}

/**
 * A `posting` row this old belongs to a process that is gone. Defined in the
 * shared registry because the hub's manual resolve reads the same window.
 */
export { STALE_POSTING_MS };

/**
 * Run at BOOT beside the background_jobs reaper (main.ts) AND at the top of every
 * reconcile sweep (`queue/jobs/milestoneReconcile.ts`).
 *
 * Both, because boot alone is not often enough: a DB blip right after a
 * successful send leaves the row `posting`, and until something is deployed the
 * row is invisible to the sweep that resolves it — routinely past the 24 hours
 * in which a timeline read still holds the tweet.
 *
 * A row left `posting` by a crash or a redeploy is a send whose outcome nobody
 * ever learned — the same thing `ambiguous` means everywhere else — so it moves
 * there rather than to `failed`. Calling it `failed` would invite a retry, and a
 * retry is exactly what must never happen to a post that may already be live.
 * The reconcile sweep then resolves it the ordinary way.
 */
export async function reapStaleMilestonePosts(deps: { store?: MilestoneStore; now?: () => Date } = {}): Promise<number> {
  const store = deps.store ?? createMilestoneStore();
  const now = deps.now ?? (() => new Date());
  return store.reapStalePostingRows(new Date(now().getTime() - STALE_POSTING_MS).toISOString());
}
