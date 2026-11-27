// schemas/podcast-index/jobs.ts
/**
 * SHARED CONTRACT FILE (app + ops-runner). Imports zod only.
 *
 * episode_jobs lanes, priorities and payload (spec §4.8, §4.9). A job with no
 * payload predates P2: it came from the generate button or the partner API,
 * which always wanted the breakdown, so it reads as on_demand + full.
 */
import { z } from "zod";

export const JOB_LANES = ["realtime", "on_demand", "backfill"] as const;
export type JobLane = (typeof JOB_LANES)[number];

export const JOB_MODES = ["full", "transcript_only"] as const;
export type JobMode = (typeof JOB_MODES)[number];

export const LANE_PRIORITY: Record<JobLane, number> = { realtime: 100, on_demand: 80, backfill: 10 };

export interface EpisodeJobPayload {
  lane: JobLane;
  mode: JobMode;
}

const PayloadSchema = z.object({
  lane: z.enum(JOB_LANES).optional(),
  mode: z.enum(JOB_MODES).optional(),
});

export function readJobPayload(raw: unknown): EpisodeJobPayload {
  const parsed = PayloadSchema.safeParse(raw ?? {});
  const value = parsed.success ? parsed.data : {};
  return { lane: value.lane ?? "on_demand", mode: value.mode ?? "full" };
}

/** The row a fan-facing trigger (generate button, partner API) inserts. */
export function onDemandJob(episodeId: string, jobType: "transcript" | "breakdown") {
  return {
    episode_id: episodeId,
    job_type: jobType,
    priority: LANE_PRIORITY.on_demand,
    payload: { lane: "on_demand", mode: "full" } as EpisodeJobPayload,
  };
}
