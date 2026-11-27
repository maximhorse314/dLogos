// worker/src/handlers.ts
// The episode_jobs types this worker claims. Transcription moved to ops-runner
// in podcast index P2 and speaker naming in P3; the worker runs the breakdown
// and factcheck LLM passes until ops-runner absorbs them.
import { runBreakdownJob } from "./jobs/breakdown";
import { runFactcheckJob } from "./jobs/factcheck";

export const HANDLERS = {
  breakdown: runBreakdownJob,
  factcheck: runFactcheckJob,
} as const;
