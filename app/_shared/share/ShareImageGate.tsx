import { parseSeoDefault, SHARE_PAGES, shareImagesOf, type ShareImageRef, type ShareImageRequest } from "@/lib/share-templates/registry";
import { drawLater } from "./draws";

/** A page the gate asks for, with its admin SEO default (`share_overrides.seoDefaultVariant`) when the caller passes one. */
export type ShareGatePage = ShareImageRef & { seoDefault?: string | null };

/**
 * THE APP ROUTER PAGES' SHARE-IMAGE TRIGGER. A page renders this with the pages
 * whose images it shows; each gets the registry entries marked for the `ssr`
 * trigger (its og:image, light) and, when passed, its SEO default. The podcast and
 * speaker pages pass theirs: their metadata is in the saved shell, so this is the
 * one per-request ask for it. It renders nothing and waits for nothing: the server
 * resolves each image's key and hands the missing ones to the draw route (once per
 * image while its draw is in flight, `fireDraws`). Rendered only after
 * `connection()`, so never inside a prerender.
 */
export function ShareImageGate({ pages }: { pages: ShareGatePage[] }) {
  drawLater(pages.flatMap(gateRequests));
  return null;
}

/** The page's `ssr` entries, plus its SEO default when that names another registry image (a custom upload is never drawn). */
function gateRequests(page: ShareGatePage): ShareImageRequest[] {
  const ref = { page: page.page, ids: page.ids } as ShareImageRef;
  // Page-scope entries only: a param entry (a catalyst's card) needs its subject; its own page's og chain asks for it.
  const requests: ShareImageRequest[] = shareImagesOf(ref.page, { trigger: "ssr", scope: "page" }).map((image) => ({ ref, image }));
  const seo = SHARE_PAGES[ref.page].seoDefault ? parseSeoDefault(ref.page, page.seoDefault) : null;
  if (seo?.kind === "image" && !(seo.theme === "light" && requests.some((r) => r.image === seo.image))) {
    requests.push({ ref, image: seo.image, theme: seo.theme });
  }
  return requests;
}
