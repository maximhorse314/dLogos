"use client";

import { useEffect } from "react";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

/**
 * /links' one island. Renders nothing.
 *
 * The `(standalone)` group has no providers, so nothing else starts PostHog on
 * this page. It starts here after the page has loaded (see below), which keeps
 * the SDK off the first paint (the page view is PostHog's own).
 *
 * One delegated listener sends every `a[data-track-action]` click as
 * `landing.ctaClicked`, the event the landing's links already use.
 * `utils/analytics` imports `posthog-js` statically, so it is imported here
 * only on a click, never at module scope.
 */
export function LinksEffects() {
  useEffect(() => {
    // The SDK's parse is the page's one long task, so it waits for the visitor's
    // first touch, key or scroll, or 3.5s after `load`, whichever comes first.
    let timer: number | undefined;
    const triggers = ["pointerdown", "keydown", "scroll"] as const;
    const begin = () => {
      triggers.forEach((type) => window.removeEventListener(type, begin));
      window.clearTimeout(timer);
      void initPosthog();
    };
    const afterLoad = () => {
      timer = window.setTimeout(begin, 3500);
    };
    triggers.forEach((type) => window.addEventListener(type, begin, { once: true, passive: true }));
    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });

    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-track-action]");
      if (!link) return;
      const { trackAction, trackSurface } = link.dataset;
      if (!trackAction || !trackSurface) return;
      const destination = link.getAttribute("href") ?? "";
      void initPosthog()
        .then(() => import("@/utils/analytics"))
        .then(({ captureEvent }) =>
          captureEvent(ANALYTICS_EVENTS.landing.ctaClicked, { action: trackAction, surface: trackSurface, destination }),
        )
        .catch(() => undefined); // Analytics never breaks the page.
    };
    document.addEventListener("click", onClick);

    return () => {
      window.removeEventListener("load", afterLoad);
      triggers.forEach((type) => window.removeEventListener(type, begin));
      window.clearTimeout(timer);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return null;
}
