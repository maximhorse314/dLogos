import { Router } from "express";
import { parseEffect, type Effect } from "@/constants/effect_registry";
import { successResponse, errorResponse } from "../respond";
import { submitSideEffect } from "../../queue/jobs/sideEffect";
import { log } from "../../log";

export { effectDedupeKey } from "../../queue/jobs/sideEffect";

const router = Router();

/** `{ key, payload }` checked against the registry. */
export function validateEffectBody(body: unknown): Effect | { error: string } {
  const b = (body ?? {}) as { key?: unknown; payload?: unknown };
  const parsed = parseEffect(b.key, b.payload);
  return parsed.ok ? parsed.effect : { error: parsed.error };
}

/** POST /effects — the app's `submitEffect`: queue one side effect. Async: 202 + jobId. */
router.post("/effects", async (req, res) => {
  const effect = validateEffectBody(req.body);
  if ("error" in effect) {
    res.status(400).json(errorResponse(effect.error));
    return;
  }
  try {
    res.status(202).json(successResponse(await submitSideEffect(effect)));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    log.error(`[effects] submit failed: ${message}`, { key: effect.key });
    res.status(500).json(errorResponse("effect submit failed"));
  }
});

export default router;
