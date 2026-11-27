import type { Effect, EffectKey, EffectPayload } from "@/constants/effect_registry";
import type { JobOutcome } from "../../queue/defineBackgroundJob";
import { runProfileXHandleSet } from "./profileXHandleSet";
import { runVoteRecorded } from "./voteRecorded";

/**
 * THE SIDE EFFECTS' DISPATCHER: one handler per registry key (`constants/effect_registry.ts`), run by
 * the `side-effect` job. A handler loads what it needs by id, gates its external sends
 * (`externalSendsEnabled`) and reports each step in the job's result.
 */
export type EffectHandlers = { [K in EffectKey]: (payload: EffectPayload<K>) => Promise<JobOutcome> };

const HANDLERS: EffectHandlers = {
  "vote.recorded": (payload) => runVoteRecorded(payload),
  "profile.xHandleSet": (payload) => runProfileXHandleSet(payload),
};

export function runEffect(effect: Effect, handlers: EffectHandlers = HANDLERS): Promise<JobOutcome> {
  const handler = handlers[effect.key] as (payload: Effect["payload"]) => Promise<JobOutcome>;
  return handler(effect.payload);
}

export { externalSendsEnabled } from "./externalSends";
