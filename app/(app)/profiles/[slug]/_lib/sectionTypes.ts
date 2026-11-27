import type { ProfilePageModel } from "./pageModel";

/**
 * The one prop contract every section component takes. A section reads what it
 * renders through the page's cached loaders and never re-decides a page-level
 * gate: those are on `model`.
 */
export interface SectionProps {
  model: ProfilePageModel;
}
