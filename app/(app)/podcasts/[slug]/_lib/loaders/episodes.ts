import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { listPageRssEpisodes } from "@/services/episodes";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { degradeTo, timedQuery } from "../timing";
import { EPISODES_MAX_LIMIT, type EpisodesSlice } from "./bundles";

/**
 * "Latest Episodes" past its first read (a "More" swap asks for page × size), content tier, over
 * `services/episodes` `listPageRssEpisodes` (one statement; a show never synced is listed from its live
 * feed, a dead feed as no episodes). The first read is the page's episodes statement (`bundles.ts`). The background catalog sync is
 * not a read: the page runs it per request, after the response (`SideEffectsRegion`).
 */

const NO_EPISODES: EpisodesSlice = { episodes: [], hasMore: false };

export const loadEpisodes = cache(
  (podcastId: string, slug: string, limit: number): Promise<EpisodesSlice> =>
    episodesCached(podcastId, slug, Math.min(limit, EPISODES_MAX_LIMIT))
      .then((slice) => slice ?? NO_EPISODES)
      .catch(degradeTo<EpisodesSlice>("episodes", NO_EPISODES, { slug })),
);

/** A failed read is held for seconds, never for the content tier (`nullOnFailure`). */
async function episodesCached(podcastId: string, slug: string, limit: number): Promise<EpisodesSlice | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "episodes",
    async () => {
      const { data } = await timedQuery("episodes:list", callService(listPageRssEpisodes, { podcastId, page: 1, limit }), { slug });
      return { episodes: data.episodes, hasMore: data.pagination.has_more };
    },
    { page: "podcast", slug },
  );
}
