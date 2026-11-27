import { buildBrowsePageModel } from "@/app/_shared/lib/browsePageModel";

/** /speakers' page model: request-free, so it is a constant. */
export const SPEAKERS_MODEL = buildBrowsePageModel("/speakers");

export const SPEAKER_SORT_OPTIONS = [
  ["trending", "Trending"],
  ["most", "Most requested"],
  ["audience", "Biggest audience"],
] as const;

export const SPEAKER_STAT_LABELS = ["Speakers", "Votes cast", "Nominations", "Podcasts"];
