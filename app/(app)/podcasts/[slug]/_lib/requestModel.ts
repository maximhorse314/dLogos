import type { PodcastPageModel } from "./pageModel";

/** What a section's Server Action is bound to: the slug, never an id the client could swap. The
 *  action re-reads the show from it (`sectionActions.tsx`). */
export interface SectionTarget {
  slug: string;
}

/** The target to bind a section's action to, from the page's own model. */
export function sectionTarget(model: PodcastPageModel): SectionTarget {
  return { slug: model.podcast.slug };
}
