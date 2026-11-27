// ops-runner/src/podcastIndex/speakers/write.ts
// The speakers job's two writes, through the app's services/podcastIndex:
// the episode's rows, segments, speaker_map and stage timestamp in one
// transaction (writeEpisodeSpeakers), and the identification queue (one row
// per show and folded name; an existing row wins, so a name is never searched
// twice, unless its last identification failed).
import { callService } from "@/lib/services/callService";
import type { JobLane } from "@/schemas/podcast-index";
import { queueIdentifications, writeEpisodeSpeakers } from "@/services/podcastIndex";
import { JobFailure } from "../jobs/failure";
import type { EpisodeSpeakerPlan, IdentifyRequest } from "./plan";

export interface SpeakerWriter {
  writeEpisode(plan: EpisodeSpeakerPlan): Promise<void>;
  enqueueIdentify(requests: IdentifyRequest[], lane: JobLane): Promise<void>;
}

/**
 * The failure's code for the publicly readable job row: a database error code (deepest first) or the
 * service's error code, never a driver message.
 */
function failureCode(err: unknown): string {
  const codes: string[] = [];
  for (let e = err as { code?: unknown; cause?: unknown } | null, depth = 0; e && depth < 5; e = e.cause as typeof e, depth++) {
    if (typeof e.code === "string") codes.push(e.code);
  }
  return codes.pop() ?? "unknown";
}

export function createSpeakerWriter(): SpeakerWriter {
  return {
    async writeEpisode(plan) {
      try {
        await callService(writeEpisodeSpeakers, { episodeId: plan.episodeId, rows: plan.rows, map: plan.speakerMap });
      } catch (err) {
        throw new JobFailure("write_failed", `writing the episode's speakers failed: ${failureCode(err)}`);
      }
    },
    async enqueueIdentify(requests, lane) {
      if (requests.length === 0) return;
      await callService(queueIdentifications, { requests, lane });
    },
  };
}
