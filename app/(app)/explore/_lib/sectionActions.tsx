"use server";

import { EXPLORE_SORTS } from "@/lib/browse/sections";
import { guard } from "@/lib/guard";
import { parseGridState } from "@/app/_shared/sections/browse/Grid";
import { SWAP_MAX, SwapState } from "@/app/_shared/lib/swapState";
import { ExploreGridBody } from "../_components/sections";
import { EXPLORE_MODEL } from "./pageModel";

/** The grid in another state (sort, categories, show all): `SwapRegion` asks for it on a control
 *  or a URL that names one. The state is the client's, so it is parsed and clamped; a refused
 *  request (over the limit, not a state) is no swap. */
export async function loadExploreGrid(state: unknown) {
  const guarded = await guard(state, { schema: SwapState, limit: { key: "explore-grid", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  return <ExploreGridBody model={EXPLORE_MODEL} state={parseGridState(guarded.input, EXPLORE_SORTS)} />;
}
