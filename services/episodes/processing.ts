import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { episodeChapters, episodeClaims, episodeJobs, episodeTakeaways, episodes } from "@/db/schema";
import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { LANE_PRIORITY, onDemandJob, readJobPayload, type EpisodeJobPayload } from "@/schemas/podcast-index";
import type { BreakdownRequest, EpisodeJobSummary, EpisodeJobType, EpisodeProcessingState, EpisodeProcessingStatus, TranscriptStatus } from "./types";

/**
 * THE EPISODE PIPELINE, seen from the app: where an episode is (`readProcessingState`) and asking
 * for work (`enqueueEpisodeJob`, `queueFullProcessing`). The chain runs elsewhere (ops-runner's
 * podcast index process: transcript, speakers; `worker/`: breakdown, fact check); the app only reads
 * `episode_jobs` and writes to it. A live job per (episode, type) is unique in the database
 * (`idx_episode_jobs_live`), so a second request is a no-op, never a duplicate.
 */

const exists = async (db: Db, table: typeof episodeTakeaways | typeof episodeChapters | typeof episodeClaims, episodeId: string) =>
  (await db.select({ id: table.id }).from(table).where(eq(table.episodeId, episodeId)).limit(1)).length > 0;

/** The pipeline state of an episode whose transcript status the caller has read. */
export async function readProcessingState(db: Db, episodeId: string, transcriptStatus: TranscriptStatus): Promise<EpisodeProcessingState> {
  const [takeaway, chapter, claim, jobRows] = await Promise.all([
    exists(db, episodeTakeaways, episodeId),
    exists(db, episodeChapters, episodeId),
    exists(db, episodeClaims, episodeId),
    db
      .select({ job_type: episodeJobs.jobType, status: episodeJobs.status, error: episodeJobs.error })
      .from(episodeJobs)
      .where(eq(episodeJobs.episodeId, episodeId))
      .orderBy(desc(episodeJobs.createdAt))
      .limit(10),
  ]);
  const hasBreakdown = takeaway || chapter;
  const seen = new Set<string>();
  const jobs: EpisodeJobSummary[] = jobRows.filter((j) => !seen.has(j.job_type) && seen.add(j.job_type));

  let status: EpisodeProcessingStatus;
  if (transcriptStatus === "ready" && hasBreakdown) status = "ready";
  else if (jobs.some((j) => j.status === "running")) status = "processing";
  else if (jobs.some((j) => j.status === "queued")) status = "queued";
  else if (transcriptStatus === "failed" || jobs.some((j) => j.status === "failed")) status = "failed";
  // Nothing in flight and not finished: never touched, or a stalled chain. Either way the next move
  // is a processing request, which enqueues only the missing leg.
  else status = "not_started";

  return { status, transcript_status: transcriptStatus, has_breakdown: hasBreakdown, has_claims: claim, jobs };
}

/** Queues a pipeline job; `false` when a live one of that type already exists. `priority` and `payload` (lane, mode: `schemas/podcast-index/jobs.ts`) default to the table's. */
export async function enqueueEpisodeJob(
  db: Db,
  episodeId: string,
  jobType: EpisodeJobType,
  { priority, payload }: { priority?: number; payload?: unknown } = {},
): Promise<boolean> {
  const inserted = await db.insert(episodeJobs).values({ episodeId, jobType, priority, payload }).onConflictDoNothing().returning({ id: episodeJobs.id });
  return inserted.length > 0;
}

async function transcriptStatusOf(db: Db, episodeId: string): Promise<TranscriptStatus> {
  const [row] = await db.select({ transcriptStatus: episodes.transcriptStatus }).from(episodes).where(eq(episodes.id, episodeId)).limit(1);
  if (!row) throw new AppError("episode_not_found", { details: { episodeId } });
  return row.transcriptStatus as TranscriptStatus;
}

/** An episode's pipeline state (the Admin Hub's breakdown status); `episode_not_found` for an unknown id. */
export async function getEpisodeProcessing(db: Db, { episodeId }: { episodeId: string }): Promise<EpisodeProcessingState> {
  return readProcessingState(db, episodeId, await transcriptStatusOf(db, episodeId));
}

// ─── A fan's request for the transcript and the breakdown ──────────────────

/** What a full-processing request did: queued new work, upgraded a live chain, or found one already asking for the breakdown. */
export type FullProcessingOutcome = "queued" | "upgraded" | "already_live";

/** The chain steps before the breakdown: a live one decides whether a breakdown follows. */
const CHAIN_JOB_TYPES = ["transcript", "speakers"];
const LIVE_STATUSES = ["queued", "running"];

interface LiveChainJob {
  id: string;
  job_type: string;
  priority: number;
  payload: unknown;
}

/** Read legacy payloads exactly as the terminal job service does. */
function asksForBreakdown(job: LiveChainJob): boolean {
  return readJobPayload(job.payload).mode === "full";
}

function liveChainJobs(db: Db, episodeId: string): Promise<LiveChainJob[]> {
  return db
    .select({ id: episodeJobs.id, job_type: episodeJobs.jobType, priority: episodeJobs.priority, payload: episodeJobs.payload })
    .from(episodeJobs)
    .where(and(eq(episodeJobs.episodeId, episodeId), inArray(episodeJobs.jobType, CHAIN_JOB_TYPES), inArray(episodeJobs.status, LIVE_STATUSES)));
}

const needsFullRequest = (job: LiveChainJob) => !asksForBreakdown(job) || readJobPayload(job.payload).lane !== "on_demand";

/** Live chain jobs needing a full request or promotion out of a sweep's lane. */
export async function liveChainJobsNeedingFull(db: Db, { episodeId }: { episodeId: string }): Promise<LiveChainJob[]> {
  return (await liveChainJobs(db, episodeId)).filter(needsFullRequest);
}

/** Asks the live chain for the breakdown (mode full, at least the on-demand lane's priority); null when no chain job is live. */
async function upgradeLiveChain(db: Db, episodeId: string): Promise<FullProcessingOutcome | null> {
  const live = await liveChainJobs(db, episodeId);
  if (live.length === 0) return null;
  let upgraded = 0;
  for (const job of live.filter(needsFullRequest)) {
    const payload: EpisodeJobPayload = { lane: "on_demand", mode: "full" };
    const rows = await db
      .update(episodeJobs)
      .set({
        payload,
        priority: Math.max(job.priority, LANE_PRIORITY.on_demand),
        availableAt: sql`case when ${episodeJobs.status} = 'queued' then now() else ${episodeJobs.availableAt} end`,
        error: sql`case when ${episodeJobs.status} = 'queued' then null else ${episodeJobs.error} end`,
      })
      .where(and(eq(episodeJobs.id, job.id), inArray(episodeJobs.status, LIVE_STATUSES)))
      .returning({ id: episodeJobs.id });
    upgraded += rows.length;
  }
  return upgraded > 0 ? "upgraded" : "already_live";
}

/**
 * THE CORE of every request for an episode's transcript and breakdown (the Admin Hub's Generate, the
 * partner API's submit): the on-demand lane (priority 80, `{ lane: "on_demand", mode: "full" }`,
 * `onDemandJob`). A live chain that would end without a breakdown is upgraded in place instead of
 * colliding with the live-job index and dropping the request. The episode lock is shared with job
 * completion and its handoff, so a request finds either the current stage or its durable successor.
 * Queued work moves to the on-demand lane now; running work carries it into the next stage.
 * A ready transcript needs only the breakdown leg (transcription is paid).
 */
export async function queueFullProcessing(db: Db, { episodeId, transcriptReady }: { episodeId: string; transcriptReady: boolean }): Promise<FullProcessingOutcome> {
  return db.transaction(async (tx) => {
    const [episode] = await tx.select({ status: episodes.transcriptStatus }).from(episodes).where(eq(episodes.id, episodeId)).for("update");
    if (!episode) throw new AppError("episode_not_found", { details: { episodeId } });
    const live = await upgradeLiveChain(tx, episodeId);
    if (live) return live;
    const job = onDemandJob(episodeId, transcriptReady || episode.status === "ready" ? "breakdown" : "transcript");
    if (await enqueueEpisodeJob(tx, episodeId, job.job_type, { priority: job.priority, payload: job.payload })) return "queued";
    return (await upgradeLiveChain(tx, episodeId)) ?? "already_live";
  });
}

/**
 * The Admin Hub's Generate: the episode's transcript and breakdown on the on-demand lane
 * (`queueFullProcessing`). `already` when a live job made it a no-op or a live chain now carries the
 * breakdown. Admin-only at the caller (paid work).
 */
export async function requestEpisodeBreakdown(db: Db, { episodeId }: { episodeId: string }): Promise<BreakdownRequest> {
  const transcriptReady = (await transcriptStatusOf(db, episodeId)) === "ready";
  return { queued: true, already: (await queueFullProcessing(db, { episodeId, transcriptReady })) !== "queued" };
}
