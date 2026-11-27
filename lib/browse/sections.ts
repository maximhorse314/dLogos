/**
 * THE SECTION REGISTRY for the browse indexes (/podcasts, /speakers, /explore, /nominations): one
 * place per page type where a region's identity lives (DOM id, anchor, `data-skeleton` id, the URL
 * params it owns). These pages have no `page_config`, so order and visibility are fixed. Each
 * page's `_lib/sectionRegistry.tsx` maps these ids to its regions and skeletons, typed against this.
 *
 * The grid's list state is in the URL under its id (`?grid_sort=most&grid_domain=tech,science
 * &grid_all=1`), applied in the browser (`app/_shared/sections/browse/Grid.tsx`).
 */

export type BrowsePageType = "podcasts" | "speakers" | "explore" | "nominations";

export const PODCAST_SORTS = ["trending", "most", "nominated"] as const;
export const SPEAKER_SORTS = ["trending", "most", "audience"] as const;
export const EXPLORE_SORTS = ["trending", "most", "new"] as const;
/** /nominations sorts the same nomination keys as /explore (`SortKey`), each its own ranking. */
export const NOMINATIONS_SORTS = EXPLORE_SORTS;

export const GRID_SECTION = "grid";
/** `?grid_sort=`, `?grid_domain=` (comma list), `?grid_all=1`. */
export const GRID_PARAMS = ["sort", "domain", "all"] as const;

/** The regions under the toolbar, in order (the hero and the toolbar are the static frame). */
export const BROWSE_SECTIONS = {
  podcasts: [GRID_SECTION, "rails", "suggest", "closer"],
  speakers: [GRID_SECTION, "rails", "suggest", "closer"],
  explore: [GRID_SECTION, "rails", "closer"],
  nominations: [GRID_SECTION, "rails", "closer"],
} as const satisfies Record<BrowsePageType, readonly string[]>;

export type BrowseSectionId<P extends BrowsePageType> = (typeof BROWSE_SECTIONS)[P][number];
