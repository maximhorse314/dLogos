import { supabase } from "./supabase";
import { config } from "./config";
import { log } from "./log";

export interface EpisodeJob {
  id: string;
  episode_id: string;
  job_type: "breakdown" | "factcheck";
  attempts: number;
  priority: number;
  payload: Record<string, unknown> | null;
}

export async function claimJob(jobTypes: string[]): Promise<EpisodeJob | null> {
  const { data, error } = await supabase.rpc("claim_episode_job", {
    p_job_types: jobTypes,
  });
  if (error) {
    log.error("claim_episode_job failed", { error });
    return null;
  }
  const rows = Array.isArray(data) ? data : data ? [data] : [];
  return (rows[0] as EpisodeJob) ?? null;
}

export async function completeJob(id: string): Promise<void> {
  await supabase
    .from("episode_jobs")
    .update({ status: "done", finished_at: new Date().toISOString(), error: null })
    .eq("id", id);
}

export async function failJob(job: EpisodeJob, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  // Retry by re-queueing until attempts exhausted; claim bumps attempts.
  const status = job.attempts >= config.maxAttempts ? "failed" : "queued";
  await supabase
    .from("episode_jobs")
    .update({
      status,
      error: message,
      // Requeued jobs must not look mid-run between claim cycles.
      started_at: status === "queued" ? null : undefined,
      finished_at: status === "failed" ? new Date().toISOString() : null,
    })
    .eq("id", job.id);

  log.warn(`job ${status}`, { id: job.id, type: job.job_type, attempts: job.attempts, message });
}

export async function enqueueJob(
  episodeId: string,
  jobType: "breakdown" | "factcheck",
  opts: { priority?: number; payload?: Record<string, unknown> | null } = {}
): Promise<void> {
  // Partial unique index (episode_id, job_type) WHERE queued/running makes
  // this a no-op when a live job already exists.
  const { error } = await supabase.from("episode_jobs").insert({
    episode_id: episodeId,
    job_type: jobType,
    ...(opts.priority !== undefined ? { priority: opts.priority } : {}),
    ...(opts.payload ? { payload: opts.payload } : {}),
  });
  // ONLY 23505 (unique violation) means "already queued" — fine. Anything
  // else must surface: swallowing all 23xxx once hid a CHECK-constraint
  // violation (23514) that silently dropped every factcheck enqueue.
  if (error && `${error.code}` !== "23505") {
    log.error("enqueue failed", { episodeId, jobType, error });
  }
}
