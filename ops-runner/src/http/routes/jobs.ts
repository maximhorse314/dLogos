import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { getRegistration } from "../../queue/registry";
import { getJob } from "../../services/jobs/backgroundJobs";

const router = Router();

router.post("/jobs/:type", (req, res) => {
  const { type } = req.params;
  const reg = getRegistration(type);
  if (!reg) {
    res.status(404).json(errorResponse(`Unknown job type: ${type}`));
    return;
  }
  const payload = req.body ?? {};
  const dedupeKey = reg.dedupeKeyOf(payload);
  const { deduped } = reg.queue.enqueue(dedupeKey, payload);
  res.status(202).json(successResponse({ type, deduped }));
});

router.get("/jobs/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Job not found"));
      return;
    }
    res.status(200).json(
      successResponse({
        status: job.status,
        result: job.result,
        stats: job.stats,
        error: job.error,
      }),
    );
  } catch (err) {
    res
      .status(500)
      .json(errorResponse(err instanceof Error ? err.message : "Unknown error"));
  }
});

export default router;
