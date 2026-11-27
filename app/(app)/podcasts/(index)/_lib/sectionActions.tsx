"use server";

import { cacheLife } from "next/cache";
import { z } from "zod";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { rankPodcasts } from "@/services/discovery";
import { PODCAST_SORTS } from "@/lib/browse/sections";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { parseGridState } from "@/app/_shared/sections/browse/Grid";
import { PodcastsGridBody } from "../_components/sections";
import { POOL_QUERY, toPodcastPool, type PodcastPool } from "./loaders";
import { PODCASTS_MODEL } from "./pageModel";

/**
 * The grid in another state (sort, categories, show all), for `SwapRegion`: `guard` (a per-IP
 * limit, the state string) → the pool (`services/discovery` `rankPodcasts`, deploy tier) → the body;
 * the state is parsed and clamped. Without its own pool read the body reads the page's.
 */
async function swapPool(): Promise<PodcastPool | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure("pool (swap)", async () => toPodcastPool((await callService(rankPodcasts, POOL_QUERY)).data), { page: "podcasts" });
}

const GRID = { schema: z.object({ state: z.string().max(2000) }), limit: { key: "podcasts-grid-swap", max: 120 } };

export async function loadPodcastsGrid(state: string) {
  try {
    const { input } = await guard({ state }, GRID);
    const pool = (await swapPool()) ?? undefined;
    return <PodcastsGridBody model={PODCASTS_MODEL} state={parseGridState(input.state, PODCAST_SORTS)} pool={pool} />;
  } catch (error) {
    toEnvelope(error);
    return null;
  }
}
