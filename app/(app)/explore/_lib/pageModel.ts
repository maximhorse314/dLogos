import { buildBrowsePageModel } from "@/app/_shared/lib/browsePageModel";

/** /explore's page model: request-free, so it is a constant. */
export const EXPLORE_MODEL = buildBrowsePageModel("/explore");

export const EXPLORE_SORT_OPTIONS = [
  ["trending", "Trending"],
  ["new", "New"],
  ["most", "Most voted"],
] as const;
