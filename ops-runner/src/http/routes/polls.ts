import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { pollsGenerateJob, type PollsGenerateBody } from "../../queue/jobs/pollsGenerate";
import { log } from "../../log";

const router = Router();

/**
 * Dedupe key for a generation run.
 *
 * Scoped to the shape of the request, not just "polls": a targeted run for one
 * subject type must not be collapsed into an in-flight full run, because they
 * do different work. enqueueJob only dedupes queued|running rows, so a finished
 * run never blocks the next one.
 */
export function pollsGenerateDedupeKey(body: PollsGenerateBody): string {
  return `${body.subjectType ?? "mix"}:${body.archetype ?? "auto"}:${body.count ?? "default"}`;
}

/**
 * POST /jobs/polls-generate — generate a batch of polls.
 *
 * Async: one run is a grounded probe plus a generation per candidate, well past
 * a serverless caller's patience, so this returns a jobId to poll.
 */
router.post("/jobs/polls-generate", async (req, res) => {
  const body = (req.body ?? {}) as PollsGenerateBody;

  if (body.count !== undefined && (!Number.isInteger(body.count) || body.count < 1 || body.count > 20)) {
    res.status(400).json(errorResponse("count must be an integer between 1 and 20"));
    return;
  }
  if (body.subjectType && !["nomination", "speaker", "podcast"].includes(body.subjectType)) {
    res.status(400).json(errorResponse(`Unknown subjectType: ${body.subjectType}`));
    return;
  }

  try {
    const out = await pollsGenerateJob.submit(body, pollsGenerateDedupeKey(body));
    res.status(202).json(successResponse(out));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[polls] submit failed: ${message}`);
    res.status(500).json(errorResponse(message));
  }
});

export default router;
