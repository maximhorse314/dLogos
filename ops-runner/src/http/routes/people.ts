import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { personSearchAndCreateJob } from "../../queue/jobs/personSearchAndCreate";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

const router = Router();

// Enqueues the durable person-search-and-create job, deduped on the normalized query
// so a double-submit collapses into one run. Poll status at GET /jobs/:id.
router.post("/people/search-and-create", async (req, res) => {
  const query = (req.body as { query?: unknown } | undefined)?.query;
  if (typeof query !== "string" || !query.trim()) {
    res.status(400).json(errorResponse("Invalid request: query (string) is required"));
    return;
  }
  const force = (req.body as { force?: unknown } | undefined)?.force === true;
  try {
    const dedupeKey = query.trim().toLowerCase();
    const out = await personSearchAndCreateJob.submit({ query, force }, dedupeKey);
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    const message = errorMessage(err);
    log.error("person-search-and-create: submit failed", { query, error: message });
    res.status(500).json(errorResponse(message));
  }
});

export default router;
