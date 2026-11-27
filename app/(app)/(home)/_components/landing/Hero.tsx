import n from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { Suspense } from "react";
import { BuiltPicker, TeaserOffers } from "@/app/(standalone)/nominate/_components/VoteStep";
import { ArtWatcher } from "@/app/(standalone)/nominate/_components/islands/ArtWatcher";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";

/**
 * THE HERO: the nominate flow's own picker, built at deploy with nothing picked (`BuiltPicker` with
 * `hero`, the same one `/nominate` shows). The picker's URL state (a pair, rail tabs, a search) is
 * applied in the browser by `PickerStage`, which writes each change to the landing's URL in place
 * (its picker params only, `pickerPatch`) with no server render. Vote now enters `/nominate` with
 * `back=/`, on the step the server opens after the vote (the teaser's offers: `TeaserOffers`, content
 * tier, as the landing's numbers).
 */
export function HeroRegion() {
  return (
    <div {...skeletonTarget("hero")}>
      {/* The tiles' one image load/error listener, as on the flow page. */}
      <ArtWatcher />
      <BuiltPicker hero />
      {/* Takes no space: the teaser's pledge offers, at the content tier like the landing's numbers. */}
      <Suspense>
        <TeaserOffers live={false} />
      </Suspense>
    </div>
  );
}

/** The picker's shape while it streams: the two rails and the pairing stage. */
export function HeroSkeleton() {
  return (
    <div className={n.stage} {...skeletonId("hero")} aria-busy="true" aria-label="Loading the picker">
      <Bone className="hidden h-[460px] rounded-2xl md:block" />
      <Bone className="h-[735px] rounded-2xl md:h-[460px]" />
      <Bone className="hidden h-[460px] rounded-2xl md:block" />
    </div>
  );
}
