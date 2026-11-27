import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { catalystRequestOf, renderCatalyst } from "./render";

type Params = Promise<{ identifier: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * THE CATALYST PAGE'S VIEWER HOLE (docs/playbooks/page.md §6a; docs/routes/catalyst-claim.md): `page`, the
 * whole stage for a signed-in viewer, read on the server in the page's own response. The viewer the
 * identity cookie names gets their version (`renderCatalyst`): the catalyst their own page's words, a
 * dLogos address (the cookie's, `SessionViewer.isAdmin`) the outreach bar, the champion preview and card
 * making; anyone else the visitor's page again. Null when there is nothing to show: the slot keeps the
 * visitor's regions, whose gate answers the 404. The request is parsed here from the route's params and
 * query; the claim and invite actions authorize on their own. Request time only (`connection()`).
 */
export function catalystViewerHoles(params: Params, searchParams: Search): PageHoleRenderer {
  return async (hole, viewer) => {
    if (hole.id !== "page" || !viewer.identity) return null;
    await connection();
    const [{ identifier }, query] = await Promise.all([params, searchParams]);
    const { profile_id: profileId, x_handle: xHandle } = viewer.identity;
    return renderCatalyst(catalystRequestOf(identifier, query), { profileId, xHandle: xHandle ?? null, isAdmin: viewer.isAdmin });
  };
}
