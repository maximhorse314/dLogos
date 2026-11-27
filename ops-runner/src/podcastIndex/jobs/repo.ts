// ops-runner/src/podcastIndex/jobs/repo.ts
// The job runner's door to episode_jobs: the app's services/podcastIndex
// functions, run through callService. The worker shares this queue and claims
// through claim_episode_job; both take the same order and lock.
import { callService } from "@/lib/services/callService";
import {
  claimEpisodeJob,
  completeEpisodeJob,
  failEpisodeJob,
  postponeEpisodeJob,
  reapStuckEpisodeJobs,
  retryEpisodeJob,
  type EpisodeJobRow,
} from "@/services/podcastIndex";
import { readJobPayload } from "@/schemas/podcast-index";

export type { EpisodeJobRow };

export interface JobRepo {
  claim(types: string[]): Promise<EpisodeJobRow | null>;
  complete(job: EpisodeJobRow): Promise<void>;
  retry(job: EpisodeJobRow, error: string, at: Date): Promise<void>;
  fail(job: EpisodeJobRow, error: string): Promise<void>;
  /** Back to the queue without spending the attempt (budget wait, lane off, shutdown). */
  postpone(job: EpisodeJobRow, at: Date, reason: string): Promise<void>;
  reapStuck(types: string[], olderThanMinutes: number): Promise<number>;
}

const run = async <I, O>(service: Parameters<typeof callService<I, O>>[0], input: I): Promise<O> => (await callService(service, input)).data;

export function createJobRepo(): JobRepo {
  return {
    claim: (types) => run(claimEpisodeJob, { types }),
    complete: (job) => run(completeEpisodeJob, { jobId: job.id }),
    retry: (job, error, at) => run(retryEpisodeJob, { jobId: job.id, error, at }),
    fail: (job, error) => run(failEpisodeJob, { jobId: job.id, error }),
    postpone: (job, at, reason) => run(postponeEpisodeJob, { jobId: job.id, at, reason, claimedLane: readJobPayload(job.payload).lane }),
    reapStuck: (types, olderThanMinutes) => run(reapStuckEpisodeJobs, { types, olderThanMinutes }),
  };
}
