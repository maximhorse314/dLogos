import { cache } from "react";
import { inRequestRender, markRenderKind } from "@/app/_shared/lib/renderKind";
import { startWave1 } from "@/app/_shared/lib/waves";
import { loadEpisodeContent, loadEpisodeEntity, loadEpisodeGate, loadEpisodeLive, loadEpisodeOnward, loadEpisodeViewer } from "./loaders";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"). Every read of the page is keyed by
 * the route's two slugs and resolves the show and the episode inside its own statement, so none waits
 * for the gate's ids. Wave 1 is the top of the page: the gate statement (and, signed in, the viewer's,
 * whose star and saves paint the hero). Every other read starts once the gate has settled (`inWave2`, in
 * each loader), on the connections it opened. Each loader is `cache()`d on the primitives the regions
 * pass, so a region asking later gets the in-flight promise. Starting only: each loader handles its own
 * failure.
 */
const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * Every read of the page, in the order the page shows them. Wave 1: the gate (entity: nav, hero, head).
 * Wave 2: the content statement (the hero's campaign line, the head, the rail's share card, the sections
 * down to the discussion), the onward statement (the last two sections) and, on a request render only,
 * the live counts (uncached: a prerender would abort them; the holes, which render after the cached
 * stage, find them in flight): three statements, within the connections a warm server keeps open.
 */
export const startPageReads = cache((slug: string, episodeSlug: string): void => {
  // Before any cached read starts: `generateMetadata` may start the wave before the root layout runs.
  markRenderKind();
  start(() => startWave1(() => loadEpisodeEntity(slug, episodeSlug)));
  start(() => loadEpisodeGate(slug, episodeSlug));
  start(() => loadEpisodeContent(slug, episodeSlug));
  start(() => loadEpisodeOnward(slug, episodeSlug));
  if (inRequestRender()) start(() => loadEpisodeLive(slug, episodeSlug));
});

/**
 * The live counts, from a per-request region that awaits nothing but `connection()` (the side effects):
 * keyed by the slugs, so they never wait for the gate's ids, even where `startPageReads` ran in a render
 * that could not start them (wave 2: they start once the gate has settled).
 */
export const startLiveReads = cache((slug: string, episodeSlug: string): void => {
  startPageReads(slug, episodeSlug);
  start(() => loadEpisodeLive(slug, episodeSlug));
});

/** The viewer's own statement, started at the first viewer hole the session answers (one per request and viewer). */
export const startViewerReads = cache((slug: string, episodeSlug: string, profileId: string): void => {
  startPageReads(slug, episodeSlug);
  start(() => loadEpisodeViewer(slug, episodeSlug, profileId));
});
