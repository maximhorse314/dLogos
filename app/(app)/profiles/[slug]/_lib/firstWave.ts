import { cache } from "react";
import { inRequestRender, markRenderKind } from "@/app/_shared/lib/renderKind";
import { startWave1 } from "@/app/_shared/lib/waves";
import { loadProfileEntity, normalizeSlug } from "./loaders";
import { loadProfileContent, loadProfileLive, loadProfilePlay, loadSpeakerMoney, loadSpeakerRanking } from "./loaders/page";
import { BOARD_PAGE_SIZE } from "./loaders/speaker";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"). Every read of the page is keyed by
 * the route's slug and resolves the profile's id inside its own statement, so none waits for another's
 * ids. Wave 1 is the top of the page: the entity statement (and, signed in, the viewer's, whose stars
 * paint the nav and the hero). Every other read starts once the entity has settled (`inWave2`, in each
 * loader), on the connections it opened. Each loader is `cache()`d on the same primitives the regions
 * pass, so a region that asks later gets the in-flight promise. Starting only: failures are the regions'
 * to handle (each loader degrades on its own).
 */
const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * Every read of the page, in the order the page shows them. Wave 1: the entity statement (what the hero
 * renders: the gate, the hosted shows, "nominated"). Wave 2: the live statement (the speaker's stats
 * line, the fan's vote totals: a request render only), the board (the hero's podium, the board section,
 * the head's totals and og facts), the money (the rows' badges, the hero's pledge line), the content
 * statement (every list below the hero, the rendered view's) and the play statement (Spin and Swipe):
 * five statements, within the connections a warm server keeps open (docs/playbooks/services.md §4).
 * The default view and the speaker's layout are decided inside the
 * content and play statements (`services/profiles/layout`), so neither waits for the gate; the board and
 * money statements are still read for a fan (index lookups that find nothing; docs/routes/profile.md,
 * "Trade-offs"). The viewer's statement starts in the viewer holes, which hold the session
 * (`viewerHoles.tsx`).
 */
export const startProfileReads = cache((routeSlug: string): void => {
  // Before any cached read starts: `generateMetadata` may start the wave before the root layout runs.
  markRenderKind();
  const slug = normalizeSlug(routeSlug);
  if (!slug) return;
  start(() => startWave1(() => loadProfileEntity(slug)));
  // The live tier only on a request render: uncached, so never in a prerender, which would abort it.
  if (inRequestRender()) start(() => loadProfileLive(slug));
  start(() => loadSpeakerRanking(slug, BOARD_PAGE_SIZE));
  start(() => loadSpeakerMoney(slug));
  start(() => loadProfileContent(slug, null));
  start(() => loadProfilePlay(slug, null));
});

/**
 * The live statement, started by a hole once it is past `connection()` (request time): the same read
 * `startProfileReads` starts on a request render, for a render whose kind it could not see (a hole's
 * own render). `cache()`d on the slug with every other caller.
 */
export function startProfileLiveReads(routeSlug: string): void {
  const slug = normalizeSlug(routeSlug);
  if (slug) start(() => loadProfileLive(slug));
}

