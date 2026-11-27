// ops-runner/src/podcastIndex/jobs/runner.ts
// The index process's episode job runner (spec §6, §7): per handler type, keep
// up to slots(settings) jobs in flight; settle each one exactly once. On stop,
// in-flight jobs get a short grace, then are aborted and put back in the queue
// with their attempt refunded. The reaper (repo.reapStuck) covers hard kills.
import type { PodcastIndexSettings } from "@/schemas/podcast-index";
import { log } from "../../log";
import { MAX_ATTEMPTS, retryAt } from "./backoff";
import { JobFailure, failureText } from "./failure";
import type { EpisodeJobRow, JobRepo } from "./repo";

export type JobOutcome = { kind: "done" } | { kind: "postpone"; until: Date; reason: string };

export interface JobHandler {
  type: string;
  /** How many of this type may run at once under these settings; 0 = do not claim. */
  slots(settings: PodcastIndexSettings): number;
  run(job: EpisodeJobRow, signal: AbortSignal): Promise<JobOutcome>;
  onFinalFailure?(job: EpisodeJobRow, err: unknown): Promise<void>;
}

export async function settleJob(
  repo: JobRepo,
  handler: JobHandler,
  job: EpisodeJobRow,
  signal: AbortSignal,
  now: () => Date,
): Promise<void> {
  try {
    const outcome = await handler.run(job, signal);
    if (outcome.kind === "done") await repo.complete(job);
    else await repo.postpone(job, outcome.until, outcome.reason);
    return;
  } catch (err) {
    if (signal.aborted) {
      await repo.postpone(job, now(), "shutdown");
      return;
    }
    const permanent = err instanceof JobFailure && err.permanent;
    if (permanent || job.attempts >= MAX_ATTEMPTS) {
      log.warn("podcast-index: job failed", { id: job.id, type: job.job_type, attempts: job.attempts, error: failureText(err) });
      await repo.fail(job, failureText(err));
      await handler.onFinalFailure?.(job, err).catch((e) =>
        log.error("podcast-index: onFinalFailure threw", { id: job.id, message: e instanceof Error ? e.message : String(e) }),
      );
    } else {
      await repo.retry(job, failureText(err), retryAt(job.attempts, now()));
    }
  }
}

interface Running {
  job: EpisodeJobRow;
  controller: AbortController;
  done: Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startJobRunner(deps: {
  repo: JobRepo;
  handlers: JobHandler[];
  getSettings: () => Promise<PodcastIndexSettings>;
  now?: () => Date;
  tickMs?: number;
}): { stop(graceMs?: number): Promise<void>; inFlight(): number } {
  const now = deps.now ?? (() => new Date());
  const running = new Map<string, Running>();
  let stopped = false;

  const countOf = (type: string) => Array.from(running.values()).filter((r) => r.job.job_type === type).length;

  function launch(handler: JobHandler, job: EpisodeJobRow): void {
    const controller = new AbortController();
    const done = settleJob(deps.repo, handler, job, controller.signal, now)
      .catch((err) => log.error("podcast-index: settle failed", { id: job.id, message: err instanceof Error ? err.message : String(err) }))
      .finally(() => running.delete(job.id));
    running.set(job.id, { job, controller, done });
  }

  const loop = (async () => {
    while (!stopped) {
      try {
        const settings = await deps.getSettings();
        for (const handler of deps.handlers) {
          const free = handler.slots(settings) - countOf(handler.type);
          for (let i = 0; i < free && !stopped; i++) {
            const job = await deps.repo.claim([handler.type]);
            if (!job) break;
            launch(handler, job);
          }
        }
      } catch (err) {
        log.error("podcast-index: job pass failed", { message: err instanceof Error ? err.message : String(err) });
      }
      await sleep(deps.tickMs ?? 2_000);
    }
  })();

  return {
    inFlight: () => running.size,
    async stop(graceMs = 20_000) {
      stopped = true;
      await loop;
      const pending = Array.from(running.values());
      await Promise.race([Promise.all(pending.map((r) => r.done)), sleep(graceMs)]);
      const left = Array.from(running.values());
      for (const r of left) r.controller.abort();
      await Promise.race([Promise.all(left.map((r) => r.done)), sleep(5_000)]);
    },
  };
}
