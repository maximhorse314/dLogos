import { Suspense } from "react";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { PledgeScreenSkeleton } from "../../_components/PledgeScreenSkeleton";
import { PledgeScreenFitLanded, pledgeScreenViewerHoles } from "../../_lib/viewerHoles";
import { UpdateCard } from "./_components/UpdateCard";

/**
 * `/pledges/[id]/update-card` — App Router twin of
 * `pages/pledges/[id]/update-card.tsx`, the decline-recovery screen. Its URL
 * shape is a contract: the Stripe decline email (`services/pledges/webhook/shared.ts` (`recordChargeOutcomeCommunications`)),
 * the `pledge_charge_failed` notification and the renewal panel all build
 * `/pledges/<id>/update-card`. A client island for the same reason as
 * `/complete`: the pledge is readable only with the fan's verified session.
 * `noindex, nofollow` (the Pages route sets it explicitly; `pageMetadata` does
 * too, and this route must keep it after the cutover). The id is read inside
 * the screen's `<Suspense>`, behind its skeleton, which the `fit` viewer hole
 * sizes to the viewer's pledge (`_lib/viewerHoles.tsx`).
 */

type Props = { params: Promise<{ id: string }> };

/** One sample id prerendered at build: the shell (frame, nav, skeleton) is the same for every
 *  visitor, and the shell's nav reads the pathname, which a build without a sample id cannot know
 *  (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.pledgeUpdateCard.params();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata({
    title: "Update your card | dLogos",
    url: `${SITE_URL}/pledges/${encodeURIComponent(id)}/update-card`,
    robots: "noindex, nofollow",
  });
}

export default function UpdatePledgeCardPage({ params }: Props) {
  return (
    <ViewerHoles render={pledgeScreenViewerHoles("update-card", params)}>
      {/* The skeleton fit: a <style>, no box. */}
      <ViewerSlot id="fit" pending="none">
        <PledgeScreenFitLanded />
      </ViewerSlot>
      <div data-pledge-screen="" className="[html[data-auth=in]_&]:min-h-screen">
        <Suspense fallback={<PledgeScreenSkeleton screen="update-card" />}>
          <UpdateCardRegion params={params} />
        </Suspense>
      </div>
    </ViewerHoles>
  );
}

async function UpdateCardRegion({ params }: Props) {
  const { id } = await params;
  return <UpdateCard pledgeId={id} />;
}
