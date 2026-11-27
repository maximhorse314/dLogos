import { defineBackgroundJob } from "../defineBackgroundJob";
import { runCatalystResearch } from "../../services/catalysts/research";

export const CATALYST_RESEARCH_TYPE = "catalyst-research";

export interface CatalystResearchBody {
  podcast_id: string;
  nominee_profile_id: string;
}

interface CatalystResearchPayload extends CatalystResearchBody {
  jobId: string;
}

/** Concurrency 2: each run is two Gemini calls and a few X lookups, and the claim
 *  function already caps how many start a day. */
export const catalystResearchJob = defineBackgroundJob<CatalystResearchBody, CatalystResearchPayload>({
  type: CATALYST_RESEARCH_TYPE,
  concurrency: 2,
  work: async (payload) => {
    const report = await runCatalystResearch(payload.podcast_id, payload.nominee_profile_id);
    return report.status === "failed"
      ? { error: report.error ?? "catalyst research failed", result: report }
      : { result: report };
  },
});
