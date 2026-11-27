// ops-runner/src/podcastIndex/feeds/checker.ts
// The feed checker loop (spec §5.1): claim due feeds, conditional GET, ingest,
// record the outcome and the next check time. One bad feed never stops a pass.
import type { PodcastIndexSettings } from "@/schemas/podcast-index";
import { detectionActive } from "@/schemas/podcast-index";
import { log } from "../../log";
import { detectFeed, isUnreadableFeed, type FeedDetection } from "./detect";
import { fetchFeed, type FetchFeedResult } from "./fetchFeed";
import { hostFamilyFor, nextCheckAt, pollIntervalFor, type FeedCheckError } from "./schedule";
import { createTrackingRepo, type FeedCheckPatch, type TrackingRepo, type TrackingRow } from "./tracking";

export const LEASE_SECONDS = 120;
const CHECK_CONCURRENCY = 4;
const TICK_MS = 5_000;

export type CheckOutcome =
  | { kind: "unchanged" }
  | { kind: "changed"; finalUrl: string; etag: string | null; lastModified: string | null; status: number; ingest: FeedDetection }
  | { kind: "failed"; code: FeedCheckError; status: number | null };

export interface CheckerDeps {
  repo: TrackingRepo;
  fetchFeed: (url: string, opts: { etag?: string | null; lastModified?: string | null }) => Promise<FetchFeedResult>;
  now: () => Date;
  /** Writes the feed into the show's catalog as a detection (feeds/detect.ts). */
  ingest: (podcastId: string, xml: string, now: Date) => Promise<FeedDetection>;
}

export interface CheckStats {
  claimed: number;
  unchanged: number;
  changed: number;
  failed: number;
  inserted: number;
}

export function buildCheckPatch(row: TrackingRow, outcome: CheckOutcome, now: Date): FeedCheckPatch {
  const base = { last_checked_at: now.toISOString(), lease_until: null };

  if (outcome.kind === "failed") {
    const failures = row.consecutive_failures + 1;
    return {
      ...base,
      last_status: outcome.status,
      last_error: outcome.code,
      consecutive_failures: failures,
      next_check_at: nextCheckAt({ intervalS: row.poll_interval_s, consecutiveFailures: failures, failed: true }, now).toISOString(),
    };
  }

  if (outcome.kind === "unchanged") {
    return {
      ...base,
      last_status: 304,
      last_error: null,
      consecutive_failures: 0,
      next_check_at: nextCheckAt({ intervalS: row.poll_interval_s, consecutiveFailures: 0, failed: false }, now).toISOString(),
    };
  }

  const family = hostFamilyFor(outcome.finalUrl);
  const hub = outcome.ingest.hubUrl;
  // Only a CONFIRMED subscription earns the 15-minute safety poll. A hub the
  // feed merely advertises (or push switched off in settings) keeps the host's
  // own interval, or detection would get slower, not faster.
  const pushed = !!row.websub_lease_until && Date.parse(row.websub_lease_until) > now.getTime();
  const interval = pollIntervalFor(row.tier, family, pushed);
  const patch: FeedCheckPatch = {
    ...base,
    last_status: outcome.status,
    last_error: null,
    consecutive_failures: 0,
    etag: outcome.etag,
    last_modified: outcome.lastModified,
    last_changed_at: now.toISOString(),
    host_family: family,
    poll_interval_s: interval,
    websub_hub: hub,
    websub_topic: hub ? outcome.ingest.selfUrl ?? outcome.finalUrl : null,
    next_check_at: nextCheckAt({ intervalS: interval, consecutiveFailures: 0, failed: false }, now).toISOString(),
  };
  // Poll where the feed now lives (spec §4.1: the URL we poll, after redirects).
  if (outcome.finalUrl !== row.feed_url) patch.feed_url = outcome.finalUrl;
  if (outcome.ingest.inserted > 0 && !outcome.ingest.bulk && !outcome.ingest.firstSync) {
    patch.last_new_episode_at = now.toISOString();
  }
  return patch;
}

export async function checkFeed(deps: CheckerDeps, row: TrackingRow): Promise<CheckOutcome> {
  const fetched = await deps.fetchFeed(row.feed_url, { etag: row.etag, lastModified: row.last_modified });
  if (fetched.kind === "not_modified") return { kind: "unchanged" };
  if (fetched.kind === "failed") return { kind: "failed", code: fetched.code, status: fetched.status };
  try {
    const ingest = await deps.ingest(row.podcast_id, fetched.body, deps.now());
    return { kind: "changed", finalUrl: fetched.finalUrl, etag: fetched.etag, lastModified: fetched.lastModified, status: fetched.status, ingest };
  } catch (err) {
    if (isUnreadableFeed(err)) return { kind: "failed", code: "parse_failed", status: fetched.status };
    throw err;
  }
}

export async function runFeedCheckOnce(deps: CheckerDeps, batchSize: number): Promise<CheckStats> {
  const rows = await deps.repo.claimDue(batchSize, LEASE_SECONDS);
  const stats: CheckStats = { claimed: rows.length, unchanged: 0, changed: 0, failed: 0, inserted: 0 };
  for (let i = 0; i < rows.length; i += CHECK_CONCURRENCY) {
    await Promise.all(
      rows.slice(i, i + CHECK_CONCURRENCY).map(async (row) => {
        let outcome: CheckOutcome;
        try {
          outcome = await checkFeed(deps, row);
        } catch (err) {
          log.error("podcast-index: feed check threw", { podcastId: row.podcast_id, message: err instanceof Error ? err.message : String(err) });
          outcome = { kind: "failed", code: "network", status: null };
        }
        stats[outcome.kind]++;
        if (outcome.kind === "changed") {
          stats.inserted += outcome.ingest.inserted;
          if (outcome.ingest.bulk) log.warn("podcast-index: bulk insert, not counted as new", { podcastId: row.podcast_id, inserted: outcome.ingest.inserted });
        }
        await deps.repo.record(row.podcast_id, buildCheckPatch(row, outcome, deps.now()));
      }),
    );
  }
  return stats;
}

export function startFeedChecker(
  deps: CheckerDeps,
  getSettings: () => Promise<PodcastIndexSettings>,
  opts: { tickMs?: number } = {},
): { stop(): Promise<void> } {
  let stopped = false;
  const loop = (async () => {
    while (!stopped) {
      try {
        const settings = await getSettings();
        if (detectionActive(settings)) {
          const perTick = Math.max(1, Math.ceil(settings.detection.maxChecksPerMinute / (60_000 / (opts.tickMs ?? TICK_MS))));
          const stats = await runFeedCheckOnce(deps, Math.min(settings.detection.batchSize, perTick));
          if (stats.claimed > 0) log.info("podcast-index: feed pass", { ...stats });
        }
      } catch (err) {
        log.error("podcast-index: feed pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await new Promise((r) => setTimeout(r, opts.tickMs ?? TICK_MS));
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
    },
  };
}

/** Production wiring for CheckerDeps. */
export function realCheckerDeps(): CheckerDeps {
  return { repo: createTrackingRepo(), fetchFeed: (url, o) => fetchFeed(url, o), now: () => new Date(), ingest: detectFeed };
}
