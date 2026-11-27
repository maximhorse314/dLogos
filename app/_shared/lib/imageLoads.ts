import { renderableImage } from "@/lib/images/renderable";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * HEAD checks for pictures a deploy-tier read is about to bake in: X avatars rot and podcast hosts
 * rotate artwork URLs, and a dead one would make every visitor request a 404. Called inside a
 * `"use cache"` read, so a check runs once per build, not per visit. Used by the persona pages
 * (`(standalone)/_audience/media.ts`) and the site footer's strip.
 */

const PHOTO_TIMEOUT_MS = 2500;

/** Does this URL answer with an image right now? `lenient`: a host that refuses HEAD (405) passes. */
async function answers(url: string | null, lenient: boolean): Promise<boolean> {
  if (!url) return false;
  // Demo mode never reaches a real host; its fixtures are trusted as-is. Our own files are.
  if (isDemoMode() || url.startsWith("/")) return true;
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
    if (lenient && res.status === 405) return true;
    return res.ok && (res.headers.get("content-type") ?? (lenient ? "image/" : "")).startsWith("image/");
  } catch {
    return false;
  }
}

/** HEAD the photo a page will draw (the stored value, resolved as `renderableImage` resolves a person's). */
export function photoLoads(raw: string | null | undefined): Promise<boolean> {
  return answers(renderableImage(raw, "person"), false);
}

/** Whether a show's render-ready artwork still answers. */
export function artworkLoads(renderable: string | null | undefined): Promise<boolean> {
  return answers(renderable ?? null, true);
}
