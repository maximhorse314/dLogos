import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import {
  seedingEnsureJob,
  validateSeedingEnsure,
  type SeedingEnsureBody,
} from "../../queue/jobs/seedingEnsure";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

const router = Router();

/**
 * Dedupe key for one seeding target.
 *
 * Scoped to the (podcast, profile, scopes, sections) tuple rather than just the ids,
 * because a targeted backfill of one section must NOT be collapsed into an in-flight
 * gap-fill of everything — they do different work. enqueueJob only dedupes rows in
 * status queued|running, so a completed run never blocks a later one.
 *
 * Sections and scopes are sorted so key equality does not depend on request ordering.
 */
export function seedingEnsureDedupeKey(body: SeedingEnsureBody): string {
  const scopes = [...(body.scopes ?? [])].sort().join("+") || "auto";
  const sections = [...(body.sections ?? [])].sort().join("+") || "missing";
  return `${body.podcast_id ?? "-"}:${body.profile_id ?? "-"}:${scopes}:${sections}`;
}

/**
 * POST /seeding/ensure — "make sure this page has its seeded content".
 *
 * The generalized entry point for seeding work that is not a campaign activation: a
 * page view finding no topics, or an admin backfilling a section across pages. Both
 * app_configs guardrails (admin_management_disabled, ops_runner_seeding_debug) are
 * enforced inside the job, because it wraps runScopedSeeding rather than /ai/generate.
 *
 * 202 + jobId on accept, 200 when deduped onto an in-flight identical request. Poll
 * GET /jobs/:id — this is deliberately async, since a full page can be many LLM calls.
 */
router.post("/seeding/ensure", async (req, res) => {
  const body = (req.body ?? {}) as SeedingEnsureBody;

  // Validate BEFORE enqueueing so a malformed request gets an actionable 400 instead of
  // a job row that fails later and has to be dug out of background_jobs.
  const validated = validateSeedingEnsure(body);
  if ("error" in validated) {
    res.status(400).json(errorResponse(validated.error));
    return;
  }

  try {
    const out = await seedingEnsureJob.submit(body, seedingEnsureDedupeKey(body));
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    const message = errorMessage(err);
    log.error("seeding/ensure: submit failed", {
      podcastId: body.podcast_id,
      profileId: body.profile_id,
      error: message,
    });
    res.status(500).json(errorResponse(message));
  }
});

export default router;
