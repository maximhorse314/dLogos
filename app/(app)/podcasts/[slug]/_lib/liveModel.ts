import { connection } from "next/server";
import { loadHeroStats, loadLivePledgeSummary, loadPodcastActivity, loadPodcastViewer } from "./loaders/bundles";
import type { PodcastPageModel } from "./pageModel";

/**
 * THE LIVE AND VIEWER READS — what only the request knows. A live read is called inside its own
 * hole (a `<Suspense>` with a skeleton of its final size, docs/playbooks/page.md §5) and calls
 * `connection()` before its first read: a saved-page render would abort it
 * (docs/playbooks/caching.md §1). On a request render the page's first wave already started them
 * (`firstWave.ts`), by the route's slug, so a hole finds its read in flight. A viewer read answers for
 * `model.viewer`, which only the page's viewer holes set (`viewerHoles.tsx`, which start the viewer's
 * one statement); any other render has none. None of it is cached.
 */

/** The live and viewer reads for a page model. */
export function liveData(model: PodcastPageModel) {
  const slug = model.routeSlug;
  const viewer = model.viewer ?? null;
  const mine = () => loadPodcastViewer(slug, viewer?.profileId ?? null, viewer?.email ?? null);
  return {
    /** The hero's stats line and the welcome's numbers. */
    stats: async () => {
      await connection();
      return loadHeroStats(slug);
    },
    /** The live band and the welcome's chips. */
    activity: async () => {
      await connection();
      return loadPodcastActivity(slug);
    },
    /** The pledge-summary line's current figure. */
    pledgeSummary: async () => {
      await connection();
      return loadLivePledgeSummary(slug);
    },
    favorite: async () => (await mine()).favorite,
    /** The nominees this viewer voted for (each board row's Vote / Voted). */
    voted: async () => (await mine()).voted,
    /** Which of these episode cards this viewer favorited (`ids` comma-joined). */
    episodeFavorites: async (ids: string) => {
      const shown = new Set(ids.split(",").filter(Boolean));
      return (await mine()).favoriteEpisodes.filter((id) => shown.has(id));
    },
    /** The viewer's saves and rating on a featured episode (the Featured Episode's hero). */
    featuredSaves: async (episodeId: string) => (await mine()).featured[episodeId] ?? null,
  };
}
