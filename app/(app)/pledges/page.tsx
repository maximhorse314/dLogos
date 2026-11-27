import { Suspense } from "react";
import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { PledgingUiGate } from "./_components/PledgingUiGate";
import { PledgesDashboard } from "./_components/PledgesDashboard";
import { PledgesDashboardSkeleton } from "./_components/PledgesSkeleton";
import { PledgesFitLanded, pledgesViewerHoles } from "./_lib/viewerHoles";

/**
 * PLEDGES — the backer's dashboard, at `/pledges`. Architecture: docs/routes/account-pages.md.
 *
 * A static shell: the frame and the skeletons. The dashboard loads in the browser through the
 * page's Server Actions with the fan's Supabase token (money ownership is proven by that token,
 * never by the identity cookie). Until it hydrates, each card shows its skeleton, or its signed-out
 * notice when the layout hint says signed out. One viewer hole, `fit`, streams the skeletons' fit
 * to the fan's pledges in the same response (`_lib/viewerHoles.tsx`). `?pledge=<id>` is read by the
 * dashboard (`useSearchParams`), inside this boundary, and by the fit.
 */

export const metadata: Metadata = pageMetadata({ title: "Pledges | dLogos", url: `${SITE_URL}/pledges`, robots: "noindex, nofollow" });

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function PledgesPage({ searchParams }: Props) {
  return (
    <ViewerHoles render={pledgesViewerHoles(searchParams)}>
      {/* The skeleton fit: a <style>, no box. */}
      <ViewerSlot id="fit" pending="none">
        <PledgesFitLanded />
      </ViewerSlot>
      <Suspense fallback={<PledgesDashboardSkeleton />}>
        <PledgingUiGate>
          <PledgesDashboard />
        </PledgingUiGate>
      </Suspense>
    </ViewerHoles>
  );
}
