import { railFor, type FlowEntry } from "@/lib/nominate/logic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import type { FlowModel } from "../_lib/flow";

/** A step after the picker always has a whole pair (`resolveFlow` redirects otherwise). */
export type PairModel = FlowModel & { speaker: LiveSpeaker; show: LiveShow };

export function hasWholePair(model: FlowModel): model is PairModel {
  return model.speaker !== null && model.show !== null;
}

/** Entries whose Rally / Done steps state that this fan's vote exists. */
export const claimsAVote = (kind: FlowEntry["kind"]) => kind === "nominate" || kind === "quick" || kind === "voice" || kind === "voted";

/**
 * Which comment step this is: the journey's writes the vote; the rest attach words to a
 * signature that exists (a voice or voted entry's, or the one a pledge or boost wrote).
 */
export function commentVariant({ step, entry }: FlowModel): "vote" | "voice" | "pledge" | "boost" {
  if (step === "backingComment") return railFor(entry).includes("boost") ? "boost" : "pledge";
  return entry.kind === "voice" || entry.kind === "voted" ? "voice" : "vote";
}
