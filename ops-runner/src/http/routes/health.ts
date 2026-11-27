import { Router } from "express";
import { callService } from "@/lib/services/callService";
import { getHeartbeat } from "@/services/podcastIndex";
import { successResponse } from "../respond";
import { INDEX_SERVICE } from "../../podcastIndex/heartbeat";

const router = Router();

router.get("/health", (_req, res) => {
  res.json(successResponse({ status: "ok" }));
});

/** The index process's last heartbeat. Informational: never fails the HTTP app's health. */
router.get("/health/index", async (_req, res) => {
  try {
    const { beatAt: lastBeatAt } = (await callService(getHeartbeat, { service: INDEX_SERVICE })).data;
    res.json(successResponse({ lastBeatAt, ageSeconds: lastBeatAt ? Math.round((Date.now() - Date.parse(lastBeatAt)) / 1000) : null }));
  } catch {
    res.json(successResponse({ lastBeatAt: null, ageSeconds: null }));
  }
});

export default router;
