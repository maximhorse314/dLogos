import type { NominationEntityModel, NominationPageModel } from "./pageModel";
import type { NominationLiveModel } from "./liveModel";
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";

/**
 * The one prop contract every section component takes. A section reads what
 * it renders through `model.data.<read>()` (the page's cached reads — see
 * `pageData.ts`), awaiting several with `Promise.all`, never stacked awaits,
 * and never re-decides a page-level gate: those are on `model`.
 */
export interface SectionProps {
  model: NominationPageModel;
}

/** A region that renders nothing of pledging (the hero, the breadcrumbs): the entity model, so it
 *  never waits for the pledging decision's reads (`pageModel.ts`). */
export interface EntitySectionProps {
  model: NominationEntityModel;
}

/** A live or viewer hole's props: the shared model plus the viewer, the live counts and reads, and the URL state (`liveModel.ts`). */
export interface LiveSectionProps {
  model: NominationLiveModel;
}

/** The page's own request promises, handed to a viewer or live hole nested inside a cached
 *  region: the hole awaits them inside its own boundary (`loadLiveModel`). `viewer` is set only
 *  inside a viewer hole or a Server Action (the hidden-page preview); any other render has none. */
export interface LiveRequest {
  params: Promise<{ slug: string; xHandle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  viewer?: SessionViewer | null;
}
