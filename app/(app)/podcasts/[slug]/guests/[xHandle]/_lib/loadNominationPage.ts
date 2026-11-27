import { loadHubViewer } from "@/app/_shared/lib/hubViewer";

/**
 * May this viewer open a HIDDEN nomination page? A dLogos admin, or a manager of its podcast —
 * who needs the page to unhide it. Asked only when the page is hidden, so the manager read never
 * runs on the common path. The request-scoped wrapper is `liveModel.ts` `seesHiddenNomination`.
 */
export async function seesHiddenPage(
  isAdmin: boolean,
  email: string | null,
  podcastId: () => Promise<string | null>,
): Promise<boolean> {
  if (isAdmin) return true;
  if (!email) return false;
  return (await loadHubViewer(email, await podcastId())) === "manager";
}
