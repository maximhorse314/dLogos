import { cache } from "react";
import { createPageData } from "./pageData";
import { loadNominationActivity, loadNominationEntity, loadNominationLive, loadPledgeSavingEnabled } from "./loaders";
import { inRequestRender, markRenderKind } from "@/app/_shared/lib/renderKind";
import { startWave1 } from "@/app/_shared/lib/waves";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"). Every page read is keyed by the
 * route's two slugs and resolves the pair inside its own statement, so none waits for another's ids.
 * Wave 1 is the top of the page alone: the entity statement (`core`: the hero, nav, breadcrumbs, head;
 * and the og:image facts). Every other read starts once it has settled (`inWave2`, in each loader), on
 * the connections it opened. Each loader is `cache()`d on the same primitives the regions pass, so a
 * region that asks later gets the in-flight promise. Starting only: failures are the regions' to handle
 * (each loader degrades on its own).
 */
const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * Every read of the page, started in the order the page shows them. Wave 1: the entity statement; with a
 * signed-in viewer, the viewer bundle beside it (`liveModel.ts` `startLiveReads`: the nav's bolt and the
 * star paint the top). Wave 2: the live bundle (the vote card's count and list, the banner, the pulse's
 * numbers), the content bundle (the vote card's voters, the hero's chip, the pulse; the discovery footer),
 * the section pages (the Pledges cause, which the nav's pledging decision needs, and the first pages of
 * Voices, Shape, Key Catalysts and Updates, below the fold), the activity feed: four statements, within
 * the connections a warm server keeps open (docs/playbooks/services.md §4). Plus two instance-wide reads
 * in wave 2, cached for every page after an instance's first visit: the saving switch (the nav's
 * pledging decision) and "You Might Also Enjoy".
 */
export const startPageReads = cache((podcastSlug: string, nomineeSlug: string): void => {
  // Before any cached read starts: `generateMetadata` may start the wave before the root layout runs.
  markRenderKind();
  const data = createPageData({ podcastSlug, nomineeSlug });
  // The live tier only on a request render: uncached, so never in a prerender, which would abort it.
  // The holes, which start only after the cached stage, then find these in flight (`startLiveReads`,
  // the same `cache()`d loaders).
  const request = inRequestRender();
  start(() => startWave1(() => loadNominationEntity(podcastSlug, nomineeSlug)));
  start(data.core);
  if (request) start(() => loadNominationLive(podcastSlug, nomineeSlug));
  start(data.sections);
  start(data.sectionPages);
  start(loadPledgeSavingEnabled);
  if (request) start(() => loadNominationActivity(podcastSlug, nomineeSlug));
  start(data.recentVotes);
});
