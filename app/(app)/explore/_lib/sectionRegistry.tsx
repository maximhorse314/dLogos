import { Suspense, type JSX } from "react";
import { BROWSE_SECTIONS, EXPLORE_SORTS, type BrowseSectionId } from "@/lib/browse/sections";
import { EXPLORE_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import s from "@/app/_shared/styles/explore.module.css";
import { BrowseGridRegion, BrowseGridSkeleton, defaultGridState } from "@/app/_shared/sections/browse/Grid";
import { Closer, CloserSkeleton, ExploreGridBody, ExploreRails, ExploreRailsSkeleton } from "../_components/sections";
import { loadExploreGrid } from "./sectionActions";
import { EXPLORE_MODEL } from "./pageModel";

/**
 * /EXPLORE'S SECTION REGISTRY: each region under the toolbar (`BROWSE_SECTIONS.explore`) → its
 * component and the skeleton of its final size. Every region renders from the deploy tier; the
 * cards' numbers inside them are live holes.
 */
type Id = BrowseSectionId<"explore">;
type Entry = { Region: () => Promise<JSX.Element | null> | JSX.Element; Skeleton: () => JSX.Element };

async function Grid() {
  return (
    <BrowseGridRegion action={loadExploreGrid}>
      <ExploreGridBody model={EXPLORE_MODEL} state={defaultGridState(EXPLORE_SORTS)} />
    </BrowseGridRegion>
  );
}

const REGISTRY: Record<Id, Entry> = {
  grid: {
    Region: Grid,
    Skeleton: () => <BrowseGridSkeleton cards={LIMITS.gridPage} gridClassName={`${s.grid} ${s.gridNom}`} cardClassName="h-[365px] min-[721px]:h-[351px]" />,
  },
  rails: { Region: () => <ExploreRails model={EXPLORE_MODEL} />, Skeleton: ExploreRailsSkeleton },
  closer: { Region: () => <Closer model={EXPLORE_MODEL} />, Skeleton: () => <CloserSkeleton model={EXPLORE_MODEL} /> },
};

/** A region in its own boundary, behind its skeleton. */
export function ExploreSection({ id }: { id: Id }) {
  const { Region, Skeleton } = REGISTRY[id];
  return (
    <Suspense fallback={<Skeleton />}>
      <Region />
    </Suspense>
  );
}

export const EXPLORE_SECTIONS = BROWSE_SECTIONS.explore;
