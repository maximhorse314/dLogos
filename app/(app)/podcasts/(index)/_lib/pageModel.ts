import { buildBrowsePageModel } from "@/app/_shared/lib/browsePageModel";

/** /podcasts' page model: request-free, so it is a constant. */
export const PODCASTS_MODEL = buildBrowsePageModel("/podcasts");

export const PODCAST_SORT_OPTIONS = [
  ["trending", "Trending"],
  ["most", "Most voted"],
  ["nominated", "Most nominated"],
] as const;

export const PODCAST_STAT_LABELS = ["Podcasts", "Nominations", "Votes cast", "Speakers"];
