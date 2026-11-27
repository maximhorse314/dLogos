// ops-runner/src/podcastIndex/process.ts
// The index process (RUN_MODE=poll, its own PM2 app): the feed checker, the
// episode job runner (P2) and a heartbeat. No HTTP server here; the HTTP app
// serves the WebSub callback. The app syncs a catalog in its own process
// (services/episodes syncPodcastEpisodes), never through ops-runner.
import type { PodcastIndexSettings } from "@/schemas/podcast-index";
import { log } from "../log";

export interface IndexProcessDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  startChecker: () => { stop(): Promise<void> };
  beat: () => Promise<void>;
  /** Task 14. */
  renewWebsub?: () => Promise<void>;
  beatEveryMs?: number;
  renewEveryMs?: number;
  /** P2: the episode job runner. */
  startJobs?: () => { stop(): Promise<void> };
  /** Re-queue this process's jobs stranded in `running` by a hard kill. */
  reapJobs?: () => Promise<number>;
  reapEveryMs?: number;
  /** P3: the speaker identification loop (its own reaper inside). */
  startIdentify?: () => { stop(): Promise<void> };
}

export function startIndexProcess(deps: IndexProcessDeps): { stop(): Promise<void> } {
  const checker = deps.startChecker();
  const jobs = deps.startJobs ? deps.startJobs() : null;
  const identify = deps.startIdentify ? deps.startIdentify() : null;
  const reap = deps.reapJobs
    ? () => {
        deps.reapJobs!()
          .then((n) => n > 0 && log.warn("podcast-index: requeued stuck jobs", { count: n }))
          .catch((err) => log.warn("podcast-index: job reap failed", { message: err instanceof Error ? err.message : String(err) }));
      }
    : null;
  if (reap) reap();
  const reapTimer = reap ? setInterval(reap, deps.reapEveryMs ?? 10 * 60_000) : null;
  const beatTimer = setInterval(() => {
    deps.beat().catch((err) => log.warn("podcast-index: heartbeat failed", { message: err instanceof Error ? err.message : String(err) }));
  }, deps.beatEveryMs ?? 30_000);
  // Renewal also subscribes feeds whose hub was just detected (no lease yet),
  // so it runs once at start and then every few hours.
  const renew = deps.renewWebsub
    ? () => {
        deps.renewWebsub!().catch((err) => log.warn("podcast-index: websub renewal failed", { message: err instanceof Error ? err.message : String(err) }));
      }
    : null;
  if (renew) renew();
  const renewTimer = renew ? setInterval(renew, deps.renewEveryMs ?? 6 * 3_600_000) : null;
  log.info("podcast-index process started", {});
  return {
    async stop() {
      clearInterval(beatTimer);
      if (renewTimer) clearInterval(renewTimer);
      if (reapTimer) clearInterval(reapTimer);
      if (jobs) await jobs.stop();
      if (identify) await identify.stop();
      await checker.stop();
    },
  };
}
