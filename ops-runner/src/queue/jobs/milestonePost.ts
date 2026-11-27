import { defineBackgroundJob } from "../defineBackgroundJob";
import { log } from "../../log";
import {
  postManualMilestone,
  postMilestoneEvents,
  type ManualPostInput,
  type MilestonePostReport,
} from "../../services/milestones/post";

export const MILESTONE_POST_TYPE = "milestone-post";

export interface MilestonePostBody {
  eventIds?: string[];
  manual?: ManualPostInput;
  requestedBy?: string;
}

interface MilestonePostPayload extends MilestonePostBody {
  jobId: string;
}

export async function runMilestonePost(payload: MilestonePostPayload): Promise<MilestonePostReport> {
  if (payload.manual) return postManualMilestone(payload.manual);
  return postMilestoneEvents(payload.eventIds ?? []);
}

/**
 * Concurrency 1, and not as a performance choice: two of these running at once
 * could send the same claimed event twice. The queue is the only thing that
 * serialises the account, so it stays at one worker.
 */
export const milestonePostJob = defineBackgroundJob<MilestonePostBody, MilestonePostPayload>({
  type: MILESTONE_POST_TYPE,
  concurrency: 1,
  work: async (payload) => {
    const report = await runMilestonePost(payload);
    log.info("[milestone-post] finished", {
      posted: report.posted.length,
      testMode: report.testMode.length,
      ambiguous: report.ambiguous.length,
      failed: report.failed.length,
      skipped: report.skipped.length,
    });
    return {
      result: report,
      stats: {
        posted: report.posted.length,
        ambiguous: report.ambiguous.length,
        failed: report.failed.length,
        skipped: report.skipped.length,
      },
    };
  },
});
