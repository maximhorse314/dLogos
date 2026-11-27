import { createHash } from "crypto";
import type { Effect } from "@/constants/effect_registry";
import { defineBackgroundJob } from "../defineBackgroundJob";
import { runEffect } from "../../services/effects";

export const SIDE_EFFECT_TYPE = "side-effect";

type SideEffectPayload = Effect & { jobId: string };

/**
 * One job for every side effect (`services/effects`): each run is a `background_jobs` row with its
 * outcome (sent, skipped and why, or the failing step). Concurrency 2: a vote's Slack post is quick,
 * an X lookup waits up to a minute on Apify.
 */
export const sideEffectJob = defineBackgroundJob<Effect, SideEffectPayload>({
  type: SIDE_EFFECT_TYPE,
  concurrency: 2,
  work: (payload) => runEffect({ key: payload.key, payload: payload.payload } as Effect),
});

/** The same effect while one is queued or running is one job: key + a hash of the payload, ids sorted (a 5,000-id key would not fit the index). */
export function effectDedupeKey(effect: Effect): string {
  const payload = effect.key === "vote.recorded" ? { ...effect.payload, signatureIds: [...effect.payload.signatureIds].sort() } : effect.payload;
  return `${effect.key}:${createHash("sha256").update(JSON.stringify(payload)).digest("hex").slice(0, 32)}`;
}

/** Submit in process (ops-runner's own callers: the campaign vote). Same job, same record, as `POST /effects`. */
export function submitSideEffect(effect: Effect): Promise<{ jobId: string; deduped: boolean }> {
  return sideEffectJob.submit(effect, effectDedupeKey(effect));
}
