import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { catalystResearchJob, type CatalystResearchBody } from "../../queue/jobs/catalystResearch";
import { log } from "../../log";

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validateCatalystResearchBody(body: unknown): CatalystResearchBody | { error: string } {
  const b = (body ?? {}) as Partial<CatalystResearchBody>;
  if (typeof b.podcast_id !== "string" || !UUID.test(b.podcast_id) || typeof b.nominee_profile_id !== "string" || !UUID.test(b.nominee_profile_id)) {
    return { error: "podcast_id and nominee_profile_id must be uuids" };
  }
  return { podcast_id: b.podcast_id, nominee_profile_id: b.nominee_profile_id };
}

/** One in-flight run per nomination (the app's claim already enforces this; this is the backstop). */
export function catalystResearchDedupeKey(body: CatalystResearchBody): string {
  return `${body.podcast_id}:${body.nominee_profile_id}`;
}

/** POST /jobs/catalyst-research — research catalysts for one nomination. Async: 202 + jobId. */
router.post("/jobs/catalyst-research", async (req, res) => {
  const body = validateCatalystResearchBody(req.body);
  if ("error" in body) {
    res.status(400).json(errorResponse(body.error));
    return;
  }
  try {
    const out = await catalystResearchJob.submit(body, catalystResearchDedupeKey(body));
    res.status(202).json(successResponse(out));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[catalyst-research] submit failed: ${message}`);
    res.status(500).json(errorResponse(message));
  }
});

export default router;
