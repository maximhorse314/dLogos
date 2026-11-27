import { Suspense, type JSX } from "react";
import { NOMINATIONS_SORTS, type BrowseSectionId } from "@/lib/browse/sections";
import { NOMINATIONS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import s from "@/app/_shared/styles/explore.module.css";
import { BrowseGridRegion, BrowseGridSkeleton, defaultGridState } from "@/app/_shared/sections/browse/Grid";
import { Closer, CloserSkeleton, NominationsGridBody, NominationsRails, NominationsRailsSkeleton } from "../_components/sections";
import { loadNominationsGrid } from "./sectionActions";
import { NOMINATIONS_MODEL } from "./pageModel";

/**
 * /NOMINATIONS' SECTION REGISTRY: each region under the toolbar (`BROWSE_SECTIONS.nominations`) →
 * its component and the skeleton of its final size. Every region renders from the deploy tier;
 * the cards' numbers inside them are live holes.
 */
type Id = BrowseSectionId<"nominations">;
type Entry = { Region: () => Promise<JSX.Element | null> | JSX.Element; Skeleton: () => JSX.Element };

async function Grid() {
  return (
    <BrowseGridRegion action={loadNominationsGrid}>
      <NominationsGridBody model={NOMINATIONS_MODEL} state={defaultGridState(NOMINATIONS_SORTS)} />
    </BrowseGridRegion>
  );
}

const REGISTRY: Record<Id, Entry> = {
  grid: {
    Region: Grid,
    Skeleton: () => <BrowseGridSkeleton cards={LIMITS.gridPage} gridClassName={`${s.grid} ${s.gridNom}`} cardClassName="h-[365px] min-[721px]:h-[351px]" />,
  },
  rails: { Region: () => <NominationsRails model={NOMINATIONS_MODEL} />, Skeleton: NominationsRailsSkeleton },
  closer: { Region: () => <Closer model={NOMINATIONS_MODEL} />, Skeleton: () => <CloserSkeleton model={NOMINATIONS_MODEL} /> },
};

/** A region in its own boundary, behind its skeleton. */
export function NominationsSection({ id }: { id: Id }) {
  const { Region, Skeleton } = REGISTRY[id];
  return (
    <Suspense fallback={<Skeleton />}>
      <Region />
    </Suspense>
  );
}
