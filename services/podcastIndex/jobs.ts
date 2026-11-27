import { and, asc, desc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { episodeJobs, episodes } from "@/db/schema";
import { enqueueEpisodeJob, queueFullProcessing, type EpisodeJobType } from "@/services/episodes";
import { readJobPayload, type JobLane } from "@/schemas/podcast-index";

/**
 * THE INDEX PROCESS'S SIDE OF `episode_jobs`. The legacy worker shares the queue and claims through
 * the `claim_episode_job` RPC; ops-runner claims here with the same order and the same lock, so
 * the two never take the same row. Each process reaps only the job types it runs.
 */

export interface EpisodeJobRow {
  id: string;
  episode_id: string;
  job_type: string;
  attempts: number;
  priority: number;
  payload: unknown;
  /** The transcript job's retry guard reads it. */
  created_at: string;
}

const ROW = {
  id: episodeJobs.id,
  episode_id: episodeJobs.episodeId,
  job_type: episodeJobs.jobType,
  attempts: episodeJobs.attempts,
  priority: episodeJobs.priority,
  payload: episodeJobs.payload,
  created_at: episodeJobs.createdAt,
};

/** The next due job of these types (priority first), marked running with one attempt spent; null when none is due. */
export async function claimEpisodeJob(db: Db, { types }: { types: readonly string[] }): Promise<EpisodeJobRow | null> {
  if (types.length === 0) return null;
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: episodeJobs.id })
      .from(episodeJobs)
      .where(and(eq(episodeJobs.status, "queued"), inArray(episodeJobs.jobType, [...types]), lte(episodeJobs.availableAt, sql`now()`)))
      .orderBy(desc(episodeJobs.priority), asc(episodeJobs.availableAt), asc(episodeJobs.createdAt), asc(episodeJobs.id))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!next) return null;
    const [row] = await tx
      .update(episodeJobs)
      .set({ status: "running", attempts: sql`${episodeJobs.attempts} + 1`, startedAt: sql`timezone('utc', now())` })
      .where(eq(episodeJobs.id, next.id))
      .returning(ROW);
    return row ?? null;
  });
}

/** Settling and handing on share the episode lock with Generate. Never hold it across vendor work. */
async function settleEpisodeJob(db: Db, jobId: string, status: "done" | "failed", error: string | null): Promise<void> {
  await db.transaction(async (tx) => {
    const [ref] = await tx.select({ episodeId: episodeJobs.episodeId }).from(episodeJobs).where(eq(episodeJobs.id, jobId));
    if (!ref) return;
    const [episode] = await tx.select({ id: episodes.id }).from(episodes).where(eq(episodes.id, ref.episodeId)).for("update");
    if (!episode) return;
    const [job] = await tx.select().from(episodeJobs).where(eq(episodeJobs.id, jobId)).for("update");
    if (!job || job.status !== "running") return;
    const payload = readJobPayload(job.payload);
    await tx.update(episodeJobs).set({ status, error, finishedAt: sql`now()` }).where(eq(episodeJobs.id, jobId));
    const next = status === "done" && job.jobType === "transcript"
      ? "speakers"
      : job.jobType === "speakers" && payload.mode === "full" ? "breakdown" : null;
    if (!next) return;
    await enqueueEpisodeJob(tx, job.episodeId, next, { priority: job.priority, payload });
    if (next === "speakers" && payload.mode === "full") {
      // An existing sweep successor also has to carry the request; never downgrade a full one.
      await queueFullProcessing(tx, { episodeId: job.episodeId, transcriptReady: true });
    }
  });
}

export async function completeEpisodeJob(db: Db, { jobId }: { jobId: string }): Promise<void> {
  await settleEpisodeJob(db, jobId, "done", null);
}

/** Back to the queue at `at`, the attempt spent. */
export async function retryEpisodeJob(db: Db, { jobId, error, at }: { jobId: string; error: string; at: Date }): Promise<void> {
  await db.update(episodeJobs).set({ status: "queued", error, startedAt: null, availableAt: at.toISOString() }).where(eq(episodeJobs.id, jobId));
}

export async function failEpisodeJob(db: Db, { jobId, error }: { jobId: string; error: string }): Promise<void> {
  await settleEpisodeJob(db, jobId, "failed", error);
}

/** Back to the queue at `at` without spending the attempt (a budget wait, a lane switched off, a shutdown). */
export async function postponeEpisodeJob(db: Db, { jobId, at, reason, claimedLane }: { jobId: string; at: Date; reason: string; claimedLane?: JobLane }): Promise<void> {
  const promoted = claimedLane && (reason === "lane_disabled" || reason === "budget_exhausted")
    ? sql`coalesce(${episodeJobs.payload}->>'lane', 'on_demand') <> ${claimedLane}`
    : sql`false`;
  await db
    .update(episodeJobs)
    .set({
      status: "queued",
      attempts: sql`greatest(${episodeJobs.attempts} - 1, 0)`,
      startedAt: null,
      availableAt: sql`case when ${promoted} then now() else ${at.toISOString()}::timestamptz end`,
      error: sql`case when ${promoted} then null else ${reason} end`,
    })
    .where(eq(episodeJobs.id, jobId));
}

/** Running jobs of these types started before the cutoff go back to the queue (a killed process). Returns how many. */
export async function reapStuckEpisodeJobs(db: Db, { types, olderThanMinutes }: { types: readonly string[]; olderThanMinutes: number }): Promise<number> {
  if (types.length === 0) return 0;
  const rows = await db
    .update(episodeJobs)
    .set({ status: "queued", startedAt: null })
    .where(
      and(
        eq(episodeJobs.status, "running"),
        inArray(episodeJobs.jobType, [...types]),
        lt(episodeJobs.startedAt, sql`now() - make_interval(mins => ${olderThanMinutes})`),
      ),
    )
    .returning({ id: episodeJobs.id });
  return rows.length;
}

/** Queues an index job; `already_live` when a live one of that type exists (the unique live index). */
export async function queueIndexJob(
  db: Db,
  { episodeId, jobType, priority, payload }: { episodeId: string; jobType: EpisodeJobType; priority: number; payload: unknown },
): Promise<"queued" | "already_live"> {
  return (await enqueueEpisodeJob(db, episodeId, jobType, { priority, payload })) ? "queued" : "already_live";
}

/** The job's payload now: an app request may have upgraded it to mode "full" while it ran. */
export async function readEpisodeJobPayload(db: Db, { jobId }: { jobId: string }): Promise<unknown> {
  const [row] = await db.select({ payload: episodeJobs.payload }).from(episodeJobs).where(eq(episodeJobs.id, jobId)).limit(1);
  return row?.payload;
}
