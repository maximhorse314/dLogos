import { Suspense } from "react";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { PledgeScreenSkeleton } from "../../_components/PledgeScreenSkeleton";
import { PledgeScreenFitLanded, pledgeScreenViewerHoles } from "../../_lib/viewerHoles";
import { CompletePledge } from "./_components/CompletePledge";

/**
 * `/pledges/[id]/complete` — App Router twin of
 * `pages/pledges/[id]/complete.tsx` (reached from the renewal panel's
 * "Complete the charge"). A client island: the pledge is private money data
 * only the fan's verified Supabase session may read, so the server renders the
 * frame and the island reads the pledge. Unknown ids answer "We couldn't find
 * that pledge." as on the Pages route (a 404 would disclose which ids exist to
 * someone who does not own them). No gate, no `loading.tsx`. The id is read
 * inside the screen's `<Suspense>`, behind its skeleton, which the `fit` viewer
 * hole sizes to the viewer's pledge (`_lib/viewerHoles.tsx`).
 */

type Props = { params: Promise<{ id: string }> };

/** One sample id prerendered at build: the shell (frame, nav, skeleton) is the same for every
 *  visitor, and the shell's nav reads the pathname, which a build without a sample id cannot know
 *  (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.pledgeComplete.params();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return pageMetadata({ title: "Pledge | dLogos", url: `${SITE_URL}/pledges/${encodeURIComponent(id)}/complete`, robots: "noindex, nofollow" });
}

export default function CompletePledgePage({ params }: Props) {
  return (
    <ViewerHoles render={pledgeScreenViewerHoles("complete", params)}>
      {/* The skeleton fit: a <style>, no box. */}
      <ViewerSlot id="fit" pending="none">
        <PledgeScreenFitLanded />
      </ViewerSlot>
      <div data-pledge-screen="" className="[html[data-auth=in]_&]:min-h-screen">
        <Suspense fallback={<PledgeScreenSkeleton screen="complete" />}>
          <CompleteRegion params={params} />
        </Suspense>
      </div>
    </ViewerHoles>
  );
}

async function CompleteRegion({ params }: Props) {
  const { id } = await params;
  return <CompletePledge pledgeId={id} />;
}
