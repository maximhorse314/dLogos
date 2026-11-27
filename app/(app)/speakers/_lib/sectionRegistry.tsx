import { Suspense, type JSX } from "react";
import { SPEAKER_SORTS, type BrowseSectionId } from "@/lib/browse/sections";
import { SPEAKERS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import s from "@/app/_shared/styles/explore.module.css";
import { BrowseGridRegion, BrowseGridSkeleton, defaultGridState } from "@/app/_shared/sections/browse/Grid";
import { AddSpeaker, Closer, CloserSkeleton, SpeakersGridBody, SpeakersRails, SpeakersRailsSkeleton } from "../_components/sections";
import { loadSpeakersGrid } from "./sectionActions";
import { SPEAKERS_MODEL } from "./pageModel";

/**
 * /SPEAKERS' SECTION REGISTRY: each region under the toolbar (`BROWSE_SECTIONS.speakers`) → its
 * component and the skeleton of its final size (none for the static "suggest" band). Every
 * region renders from the deploy tier; the cards' numbers inside are live holes.
 */
type Id = BrowseSectionId<"speakers">;
type Entry = { Region: () => Promise<JSX.Element | null> | JSX.Element; Skeleton?: () => JSX.Element };

async function Grid() {
  return (
    <BrowseGridRegion action={loadSpeakersGrid}>
      <SpeakersGridBody model={SPEAKERS_MODEL} state={defaultGridState(SPEAKER_SORTS)} />
    </BrowseGridRegion>
  );
}

const REGISTRY: Record<Id, Entry> = {
  grid: { Region: Grid, Skeleton: () => <BrowseGridSkeleton cards={LIMITS.gridPage} gridClassName={s.grid} cardClassName="h-[294px] min-[721px]:h-[286px]" /> },
  rails: { Region: () => <SpeakersRails model={SPEAKERS_MODEL} />, Skeleton: SpeakersRailsSkeleton },
  suggest: { Region: AddSpeaker },
  closer: { Region: () => <Closer model={SPEAKERS_MODEL} />, Skeleton: () => <CloserSkeleton model={SPEAKERS_MODEL} /> },
};

/** A region in its own boundary, behind its skeleton (a static one renders in place). */
export function SpeakersSection({ id }: { id: Id }) {
  const { Region, Skeleton } = REGISTRY[id];
  if (!Skeleton) return <Region />;
  return (
    <Suspense fallback={<Skeleton />}>
      <Region />
    </Suspense>
  );
}
