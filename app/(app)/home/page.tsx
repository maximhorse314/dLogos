import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SIGNED_OUT_HOME_SCRIPT } from "@/utils/authHint";
import { FanDashboard } from "./_components/dashboard/FanDashboard";
import { BandSkeleton, BoardSkeleton } from "./_components/dashboard/skeletons";
import { SignedOutHome } from "./_components/dashboard/islands/SignedOutHome";
import { homeViewerHoles } from "./_lib/viewerHoles";

export const metadata: Metadata = pageMetadata(PAGE_SEO.home, { title: "Your dashboard | dLogos", robots: "noindex, nofollow" });

/**
 * `/home`: the signed-in fan's dashboard (docs/routes/home.md). A static shell (the frame and each
 * region's skeleton) with two viewer holes, the board and the suggestions band, which read the session
 * on the server and stream the fan's regions in the same response (`_lib/viewerHoles.tsx`). Its first
 * node sends a visitor the hint says is signed out to the landing (`SIGNED_OUT_HOME_SCRIPT`); a stale
 * hint is cleared by the board's signed-out answer (`SignedOutHome`).
 */
export default function HomeDashboardPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SIGNED_OUT_HOME_SCRIPT }} />
      <FanDashboard>
        <ViewerHoles render={homeViewerHoles}>
          <ViewerSlot id="board" pending={<BoardSkeleton />}>
            <SignedOutHome />
          </ViewerSlot>
          <ViewerSlot id="band" pending={<BandSkeleton />}>
            {null}
          </ViewerSlot>
        </ViewerHoles>
      </FanDashboard>
    </>
  );
}
