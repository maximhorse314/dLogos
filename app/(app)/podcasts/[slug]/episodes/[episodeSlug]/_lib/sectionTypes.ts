import type { EpisodePageModel } from "./pageModel";

/** The one prop contract every section takes: it reads through `model.data` and never re-decides a page-level gate. */
export interface SectionProps {
  model: EpisodePageModel;
}
