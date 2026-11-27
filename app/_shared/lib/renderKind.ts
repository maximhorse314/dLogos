import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";

/**
 * Inside a prerender (the build's, a revalidation, the runtime prerender Next runs after a render):
 * Next never sends a no-store fetch there, and rejects it when the prerender ends; an uncached read it
 * starts is aborted with it.
 */
export function inPrerender(): boolean {
  const type = workUnitAsyncStorage.getStore()?.type;
  return !!type && (type.startsWith("prerender") || type === "validation-client");
}

/** Rendering for a request (not a prerender, not inside a `"use cache"` body): a per-request read started now is the request's own. */
export function inRequestRender(): boolean {
  return workUnitAsyncStorage.getStore()?.type === "request";
}

const SAVING = Symbol.for("dlogos.render.runtimeSave");
type MarkedWork = { isBuildTimePrerendering?: boolean; [SAVING]?: boolean };

/**
 * Records once per render whether it SAVES A PAGE AT RUNTIME: a static prerender after the build (a
 * URL's own page saved after its first visit, or a saved page's revalidation), never the build's own
 * prerender, a request or a runtime-shell prefetch. Call it outside any `"use cache"` body (a layout,
 * a page's first wave): the render's kind is not visible inside one, but the work store this marks is
 * (Next restores it for every cache fill), so `inRuntimeSave()` can read it there
 * (docs/playbooks/caching.md §1, "A failed read never saves a page").
 */
export function markRenderKind(): void {
  const work = workAsyncStorage.getStore() as MarkedWork | undefined;
  if (!work || work[SAVING] !== undefined) return;
  work[SAVING] =
    workUnitAsyncStorage.getStore()?.type === "prerender" &&
    work.isBuildTimePrerendering !== true &&
    process.env.NEXT_PHASE !== "phase-production-build";
}

/** This render saves a page at runtime (`markRenderKind`); readable inside a `"use cache"` body. */
export function inRuntimeSave(): boolean {
  return (workAsyncStorage.getStore() as MarkedWork | undefined)?.[SAVING] === true;
}
