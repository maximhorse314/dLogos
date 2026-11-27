import { loadNominationPageModel, type NominationPageModel } from "./pageModel";
import { toLiveModel, type NominationLiveModel } from "./liveModel";
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";

/** The pair a section's Server Action is bound to — plain slugs, never ids the
 *  client could swap. */
export interface SectionTarget {
  podcastSlug: string;
  nomineeSlug: string;
}

/**
 * The page model, rebuilt inside a Server Action from the bound slugs and the session the action
 * read (`readSessionViewer`): the same shared model the page renders from, extended with the viewer and the live
 * counts (`toLiveModel`). A section body therefore renders identically on first load and in a
 * swap, and every gate (pledging, boost, visibility, the hidden page) is re-decided on the
 * server — nothing is trusted from the client beyond the slugs and the requested state.
 *
 * Returns null for a missing nomination, or a hidden one this viewer may not see.
 */
export async function loadRequestModel({ podcastSlug, nomineeSlug }: SectionTarget, viewer: SessionViewer | null): Promise<NominationLiveModel | null> {
  const result = await loadNominationPageModel(podcastSlug, nomineeSlug);
  return result.kind === "ok" ? toLiveModel(result.model, {}, viewer) : null;
}

/** The pair to bind a section's action to, from the page's own model. */
export function sectionTarget(model: Pick<NominationPageModel, "routeParams">): SectionTarget {
  return { podcastSlug: model.routeParams.slug, nomineeSlug: model.routeParams.xHandle };
}
