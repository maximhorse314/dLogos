"use server";

import { NOMINATIONS_SORTS } from "@/lib/browse/sections";
import { guard } from "@/lib/guard";
import { parseGridState } from "@/app/_shared/sections/browse/Grid";
import { SWAP_MAX, SwapState } from "@/app/_shared/lib/swapState";
import { NominationsGridBody } from "../_components/sections";
import { NOMINATIONS_MODEL } from "./pageModel";

/** The grid in another state (sort, categories, show all), for `SwapRegion`; the state is parsed
 *  and clamped, and a refused request (over the limit, not a state) is no swap. */
export async function loadNominationsGrid(state: unknown) {
  const guarded = await guard(state, { schema: SwapState, limit: { key: "nominations-grid", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  return <NominationsGridBody model={NOMINATIONS_MODEL} state={parseGridState(guarded.input, NOMINATIONS_SORTS)} />;
}
