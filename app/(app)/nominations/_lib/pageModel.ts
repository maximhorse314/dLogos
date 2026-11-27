import { buildBrowsePageModel } from "@/app/_shared/lib/browsePageModel";

/** /nominations' page model: request-free, so it is a constant. */
export const NOMINATIONS_MODEL = buildBrowsePageModel("/nominations");

/** /explore's nomination sorts, in its order. */
export const NOMINATION_SORT_OPTIONS = [
  ["trending", "Trending"],
  ["new", "New"],
  ["most", "Most voted"],
] as const;

export const NOMINATION_STAT_LABELS = ["Nominations", "Votes cast", "Speakers", "Podcasts"];
