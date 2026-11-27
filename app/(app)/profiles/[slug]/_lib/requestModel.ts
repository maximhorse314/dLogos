import { loadProfileModelOnly, type ProfilePageModel, type ProfileView } from "./pageModel";

/**
 * What a section's Server Action is bound to — the URL's slug and the view the page rendered,
 * never an id the client could swap. The view is bound so a swap renders the same view the page
 * did, whatever decided it (`?v=`, the admin override, node_type).
 */
export interface SectionTarget {
  slug: string;
  view: ProfileView;
}

/** The model inside a Server Action: the page's own (cached gate), so a swapped body renders as
 *  the first one did, without the page's read wave (the body reads what it draws). Null for a
 *  profile that no longer exists. */
export function loadRequestModel({ slug, view }: SectionTarget): Promise<ProfilePageModel | null> {
  return loadProfileModelOnly(slug, view);
}

/** The target to bind a section's action to, from the page's own model. */
export function sectionTarget(model: ProfilePageModel): SectionTarget {
  return { slug: model.routeSlug, view: model.view };
}
