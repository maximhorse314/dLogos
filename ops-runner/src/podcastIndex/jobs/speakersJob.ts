// ops-runner/src/podcastIndex/jobs/speakersJob.ts
// The `speakers` job (spec §6.2): plan the episode's speakers, write them in
// one transaction, queue unknown guests for identification, record what the
// LLM calls cost. The terminal job service hands full requests to breakdown
// atomically with completion or final failure, even when naming gives up.
import {
  readJobPayload,
  speakersLaneEnabled,
  type PodcastIndexSettings,
  type SpeakerSettings,
} from "@/schemas/podcast-index";
import { log } from "../../log";
import { llmCostUsd } from "../speakers/llm";
import type { EpisodeSpeakerPlan } from "../speakers/plan";
import type { SpeakerWriter } from "../speakers/write";
import type { SpendRepo } from "../spend/repo";
import type { EpisodeJobRow } from "./repo";
import type { JobHandler, JobOutcome } from "./runner";

export interface SpeakersJobDeps {
  getSettings: () => Promise<PodcastIndexSettings>;
  plan(episodeId: string, settings: SpeakerSettings): Promise<EpisodeSpeakerPlan>;
  writer: SpeakerWriter;
  spend: Pick<SpendRepo, "record">;
  now: () => Date;
}

const LANE_OFF_WAIT_MS = 3_600_000;

export async function runSpeakers(deps: SpeakersJobDeps, job: EpisodeJobRow): Promise<JobOutcome> {
  const settings = await deps.getSettings();
  const { lane } = readJobPayload(job.payload);
  const sp = settings.speakers;
  if (!sp || !speakersLaneEnabled(settings, lane)) {
    return { kind: "postpone", until: new Date(deps.now().getTime() + LANE_OFF_WAIT_MS), reason: "lane_disabled" };
  }

  const plan = await deps.plan(job.episode_id, sp);
  if (plan.skipped !== "no_segments") await deps.writer.writeEpisode(plan);
  await deps.writer.enqueueIdentify(plan.identify, lane);

  if (plan.usage.length > 0) {
    await deps.spend
      .record({
        lane,
        vendor: plan.usage[0].provider,
        operation: "speakers",
        units: plan.usage.reduce((n, u) => n + u.tokensIn + u.tokensOut, 0),
        unit: "tokens",
        cost_usd: llmCostUsd(plan.usage, sp),
        episode_id: job.episode_id,
      })
      .catch((err) => log.error("podcast-index: spend record failed", { episode: job.episode_id, message: err instanceof Error ? err.message : String(err) }));
  }

  return { kind: "done" };
}

export function createSpeakersHandler(deps: SpeakersJobDeps): JobHandler {
  return {
    type: "speakers",
    slots: (s) => (s.speakers?.enabled ? s.speakers.concurrency : 0),
    run: (job) => runSpeakers(deps, job),
  };
}
