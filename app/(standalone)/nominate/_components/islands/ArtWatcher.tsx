"use client";

import { useEffect } from "react";

/**
 * The two jobs `Art`'s React state did per image, done once for the page.
 *
 * Capture-phase `load`/`error` listeners on the document see every <img>
 * (neither event bubbles, both capture). A sweep when they attach settles the
 * images that finished before — the race the original Art's ref callback
 * existed for (g95): a cached image decodes, or a dead one fails, before any
 * listener is attached.
 *
 * A verdict is one attribute on the image's skeleton, `data-art-state`, and
 * CSS does the rest (`nominate.module.css`): `loaded` hides the skeleton, so
 * its infinite sheen stops painting behind a finished photo; `failed` hides
 * the image and shows the initials the skeleton already holds from the
 * server, never the browser's broken-image glyph.
 *
 * Never text or structure: this layout's watcher runs before the step's
 * islands hydrate (the rails are `PickerStage`'s), and a text change in a node
 * React has not hydrated yet fails hydration (React #418, measured on testnet
 * where dead avatars 404). The watcher also starts only once the page is
 * loaded and idle, by when the islands have hydrated, so even the attribute
 * lands after (React logs an attribute it did not render, in development).
 *
 * Renders nothing.
 */
function settle(img: HTMLImageElement, failed: boolean) {
  const skeleton = img.previousElementSibling;
  if (img.dataset.artFallback === undefined || !skeleton?.hasAttribute("data-art-skeleton")) return;
  skeleton.setAttribute("data-art-state", failed ? "failed" : "loaded");
}

/** After the `load` event and the hydration work it leaves queued (an idle slot, or 2 s at most). */
function afterLoadAndIdle(start: () => void): () => void {
  let idle: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(start, { timeout: 2000 });
    else timer = setTimeout(start, 200);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    if (timer !== undefined) clearTimeout(timer);
  };
}

export function ArtWatcher() {
  useEffect(() => {
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement) settle(e.target, false);
    };
    const onError = (e: Event) => {
      if (e.target instanceof HTMLImageElement) settle(e.target, true);
    };
    let started = false;
    const cancel = afterLoadAndIdle(() => {
      started = true;
      document.addEventListener("load", onLoad, true);
      document.addEventListener("error", onError, true);
      document.querySelectorAll<HTMLImageElement>("img[data-art-fallback]").forEach((img) => {
        if (img.complete) settle(img, img.naturalWidth === 0);
      });
    });
    return () => {
      cancel();
      if (!started) return;
      document.removeEventListener("load", onLoad, true);
      document.removeEventListener("error", onError, true);
    };
  }, []);
  return null;
}
