"use server";

import { SPEAKER_SORTS } from "@/lib/browse/sections";
import { guard } from "@/lib/guard";
import { parseGridState } from "@/app/_shared/sections/browse/Grid";
import { SWAP_MAX, SwapState } from "@/app/_shared/lib/swapState";
import { SpeakersGridBody } from "../_components/sections";
import { SPEAKERS_MODEL } from "./pageModel";

/** The grid in another state (sort, categories, show all), for `SwapRegion`; the state is parsed
 *  and clamped, and a refused request (over the limit, not a state) is no swap. */
export async function loadSpeakersGrid(state: unknown) {
  const guarded = await guard(state, { schema: SwapState, limit: { key: "speakers-grid", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  return <SpeakersGridBody model={SPEAKERS_MODEL} state={parseGridState(guarded.input, SPEAKER_SORTS)} />;
}
