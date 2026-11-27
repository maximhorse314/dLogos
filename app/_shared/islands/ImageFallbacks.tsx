"use client";

import { useEffect, useState } from "react";

/**
 * The site's one fallback path for a picture that fails (X avatars rot, show hosts rotate artwork
 * URLs, a stored placeholder path can be missing). Mounted once in the document (`RootDocument`),
 * so every page has it.
 *
 * A failed image is hidden through a `<style>` keyed by its `src`, in its own box (no layout
 * shift), so whatever the mark draws under it shows: the initials of `GoldRingAvatar`,
 * `HexagonVoterAvatar`, `NomineeAvatar` and the browse marks, a show plate's placeholder, or the
 * frame's own fill. A mark therefore draws its fallback under the picture, in the same box. The
 * image's markup is never touched, so a failure before its section hydrates is no hydration
 * mismatch (React reports an attribute it did not render).
 *
 * An image that failed before this mounted never fires a listener, so the settled ones are checked
 * once; later failures (lazy images, streamed sections, dialogs) are caught in the capture phase
 * (`error` does not bubble).
 */
export function ImageFallbacks() {
  const [dead, setDead] = useState<string[]>([]);

  useEffect(() => {
    const mark = (img: HTMLImageElement) => {
      const src = img.getAttribute("src");
      if (src) setDead((d) => (d.includes(src) ? d : [...d, src]));
    };
    document.querySelectorAll("img").forEach((img) => {
      if (img.complete && img.naturalWidth === 0 && img.currentSrc) mark(img);
    });
    const onError = (event: Event) => {
      if (event.target instanceof HTMLImageElement) mark(event.target);
    };
    document.addEventListener("error", onError, true);
    return () => document.removeEventListener("error", onError, true);
  }, []);

  if (!dead.length) return null;
  // A quoted attribute value: only `"` and `\` need escaping (a URL holds no newline).
  const rules = dead.map((src) => `img[src="${src.replace(/["\\]/g, "\\$&")}"]{visibility:hidden!important}`);
  return <style>{rules.join("")}</style>;
}
