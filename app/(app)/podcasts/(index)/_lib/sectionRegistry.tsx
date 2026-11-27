import { Suspense, type JSX } from "react";
import { PODCAST_SORTS, type BrowseSectionId } from "@/lib/browse/sections";
import { PODCASTS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import s from "@/app/_shared/styles/explore.module.css";
import { BrowseGridRegion, BrowseGridSkeleton, defaultGridState } from "@/app/_shared/sections/browse/Grid";
import { Closer, CloserSkeleton, PodcastsGridBody, PodcastsRails, PodcastsRailsSkeleton, Suggest } from "../_components/sections";
import { loadPodcastsGrid } from "./sectionActions";
import { PODCASTS_MODEL } from "./pageModel";

/**
 * /PODCASTS' SECTION REGISTRY: each region under the toolbar (`BROWSE_SECTIONS.podcasts`) → its
 * component and the skeleton of its final size (none for the static "suggest" band). Every
 * region renders from the deploy tier; the cards' numbers inside are live holes.
 */
type Id = BrowseSectionId<"podcasts">;
type Entry = { Region: () => Promise<JSX.Element | null> | JSX.Element; Skeleton?: () => JSX.Element };

async function Grid() {
  return (
    <BrowseGridRegion action={loadPodcastsGrid}>
      <PodcastsGridBody model={PODCASTS_MODEL} state={defaultGridState(PODCAST_SORTS)} />
    </BrowseGridRegion>
  );
}

const REGISTRY: Record<Id, Entry> = {
  grid: { Region: Grid, Skeleton: () => <BrowseGridSkeleton cards={LIMITS.gridPage} gridClassName={s.grid} cardClassName="h-[292px]" /> },
  rails: { Region: PodcastsRails, Skeleton: PodcastsRailsSkeleton },
  suggest: { Region: Suggest },
  closer: { Region: () => <Closer model={PODCASTS_MODEL} />, Skeleton: () => <CloserSkeleton model={PODCASTS_MODEL} /> },
};

/** A region in its own boundary, behind its skeleton (a static one renders in place). */
export function PodcastsSection({ id }: { id: Id }) {
  const { Region, Skeleton } = REGISTRY[id];
  if (!Skeleton) return <Region />;
  return (
    <Suspense fallback={<Skeleton />}>
      <Region />
    </Suspense>
  );
}
