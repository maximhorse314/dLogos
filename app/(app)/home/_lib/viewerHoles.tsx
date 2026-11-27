import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { BoardRegion, SuggestionsRegion } from "../_components/dashboard/regions";
import { startHomeReads } from "./firstWave";

/**
 * THE DASHBOARD'S VIEWER HOLES (docs/playbooks/page.md §6a; docs/routes/home.md): the board and the
 * suggestions band, each a `ViewerSlot` that reads the session on the server inside its own
 * `<Suspense>` and renders the signed-in fan's region in the page's own response, so the dashboard's
 * reads start on the server render, not after hydration. The first hole to run starts every read
 * (`startHomeReads`, once per request); each region awaits only its own. Signed out, each slot keeps its
 * default (the board's sends the visitor to the landing, `SignedOutHome`). Request time only
 * (`connection()` before the reads): a runtime prerender would abort the uncached reads it started.
 */
export const homeViewerHoles: PageHoleRenderer = async (hole, viewer) => {
  if (!viewer.identity) return null;
  await connection();
  const { profile_id: profileId, email, supabase_user_id: verified } = viewer.identity;
  const pledgingUi = isPledgingUiHost(DEPLOYMENT_HOSTNAME);
  // The fan's pledges are read on the server only where the page shows them, and only for the Supabase
  // user a deep sign-in verified (the cookie's claim, `verifiedBackerRef`); otherwise the island reads them.
  const backer = pledgingUi ? (verified ?? null) : null;
  startHomeReads(profileId, email || null, backer);
  const region = { profileId, email: email || null, backer, pledgingUi };
  if (hole.id === "board") return <BoardRegion {...region} />;
  if (hole.id === "band") return <SuggestionsRegion {...region} />;
  return null;
};
