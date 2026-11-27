import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import {
  episodeVideoResolveJob,
  type EpisodeVideoResolveBody,
} from "../../queue/jobs/episodeVideoResolve";
import { log } from "../../log";

const router = Router();

/**
 * One in-flight sweep at a time. Unlike polls, the request shape does not change
 * WHAT work happens — every run drains the same queue of unresolved episodes —
 * so two concurrent sweeps would duplicate reads and spend the metered Podchaser
 * budget twice for the same result.
 */
export const EPISODE_VIDEO_DEDUPE_KEY = "episode-video-resolve";

/**
 * POST /jobs/episode-video-resolve — resolve YouTube videos for watched shows.
 *
 * Async: a sweep is one third-party round trip per show plus a write per
 * episode, so it returns a jobId to poll rather than holding the request open.
 */
router.post("/jobs/episode-video-resolve", async (req, res) => {
  const body = (req.body ?? {}) as EpisodeVideoResolveBody;

  if (
    body.lookback !== undefined &&
    (!Number.isInteger(body.lookback) || body.lookback < 1 || body.lookback > 100)
  ) {
    res.status(400).json(errorResponse("lookback must be an integer between 1 and 100"));
    return;
  }
  if (
    body.maxPodcasts !== undefined &&
    (!Number.isInteger(body.maxPodcasts) || body.maxPodcasts < 1 || body.maxPodcasts > 500)
  ) {
    res.status(400).json(errorResponse("maxPodcasts must be an integer between 1 and 500"));
    return;
  }
  if (body.recheckBefore !== undefined && Number.isNaN(Date.parse(body.recheckBefore))) {
    res.status(400).json(errorResponse("recheckBefore must be an ISO timestamp"));
    return;
  }

  try {
    const out = await episodeVideoResolveJob.submit(body, EPISODE_VIDEO_DEDUPE_KEY);
    res.status(202).json(successResponse(out));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[episode-videos] submit failed: ${message}`);
    res.status(500).json(errorResponse(message));
  }
});

export default router;
