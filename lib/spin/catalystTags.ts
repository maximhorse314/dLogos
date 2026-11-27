import { CATALYST_TAGS_SHOWN } from "@/constants/catalystResearch";
import { catalystPairFor, type CatalystPair, type TagCatalyst } from "@/lib/nominate/liveData";
import { isTagged } from "./flowCopy";
import type { SpinLanding } from "./types";

/**
 * The nomination a pairing's catalysts are read and researched for (its show id and guest's
 * profile slug), or null when it is not a live nomination. A pairing nobody has voted on has no
 * nomination to read catalysts from, and the research trigger refuses it, so it gets no pills and
 * no call.
 */
export function spinCatalystPair(landing: SpinLanding, live: boolean): CatalystPair | null {
  return live ? catalystPairFor(landing.show.dlogosId, landing.speaker.dlogosSlug) : null;
}

const bare = (handle: string) => handle.replace(/^@/, "").toLowerCase();

/** The guest, the show and the host have their own chips already: one person, one chip.
 *  At most CATALYST_TAGS_SHOWN more, so the share buttons stay in view. */
export function offeredCatalysts(catalysts: TagCatalyst[], pairHandles: string[]): TagCatalyst[] {
  const taken = new Set(pairHandles.map(bare));
  return catalysts.filter((c) => !taken.has(bare(c.handle))).slice(0, CATALYST_TAGS_SHOWN);
}

/** A catalyst is tagged when their handle is in the words of the post, like every other tag here. */
export function taggedCatalystIds(message: string, catalysts: TagCatalyst[]): Set<string> {
  return new Set(catalysts.filter((c) => isTagged(message, c.handle)).map((c) => c.id));
}
