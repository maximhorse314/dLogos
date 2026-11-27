import { cache } from "react";
import { inRequestRender, markRenderKind } from "@/app/_shared/lib/renderKind";
import { startWave1 } from "@/app/_shared/lib/waves";
import { loadPodcast, loadPodcastEntity } from "./loaders";
import { NOMINATIONS_PAGE_SIZE, loadEpisodesBundle, loadLive, loadNominations, loadSections } from "./loaders/bundles";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"). Every page read is keyed by the
 * route's slug and resolves the show inside its own statement, so none waits for another's ids. Wave 1
 * is the top of the page alone: the entity statement (the gate: hero, nav, head, the 404; the og chain's
 * page facts are its row). Every other read starts once it has settled (`inWave2`, in each loader), on
 * the connections it opened: the gate answers alone, not beside five siblings. Each loader is `cache()`d
 * on the same primitives the regions pass, so a region that asks later gets the in-flight promise.
 * Starting only: failures are the regions' to handle (each loader degrades on its own).
 */
const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * Every read of the page, in the order the page shows them. Wave 1: the entity statement. Wave 2: the
 * board (the hero's podium, pledge line, topics and fans cards; the guest board; Featured Fans), the
 * sections (Spin, Swipe, Topics, Highlights, "You Might Also Like"), the episodes (the Featured Episode
 * and its reads, Latest Episodes) and, on a request render, the live statement (the stats line, the
 * pledge line's figure, the activity feed): four statements, within the connections a warm server keeps
 * open (docs/playbooks/services.md §4). The viewer's statement starts in the viewer holes
 * (`viewerHoles.tsx`), beside the gate: its star and welcome paint the top.
 */
export const startPageReads = cache((slug: string): void => {
  // Before any cached read starts: `generateMetadata` may start the wave before the root layout runs.
  markRenderKind();
  start(() => startWave1(() => loadPodcastEntity(slug)));
  start(() => loadPodcast(slug));
  start(() => loadNominations(slug, NOMINATIONS_PAGE_SIZE));
  start(() => loadSections(slug));
  start(() => loadEpisodesBundle(slug));
  // The live tier only on a request render: uncached, so never in a prerender, which would abort it.
  // The holes, which start only after the cached stage, then find these in flight.
  if (inRequestRender()) startLiveReads(slug);
});

/**
 * The live statement (with the activity feed), by the route's slug. Request time only: called on a request
 * render (`startPageReads`) and by the page's first per-request region right after its `connection()`
 * (`SideEffectsRegion`), so the live holes nested in cached regions (the stats line, the pledge line's
 * figure, the live band, Kairon) find it in flight. Wave 2: it starts once the gate has settled.
 */
export const startLiveReads = cache((slug: string): void => {
  start(() => loadLive(slug));
});
