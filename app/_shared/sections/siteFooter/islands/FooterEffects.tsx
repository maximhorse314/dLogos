"use client";

import { useEffect, useRef } from "react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

/**
 * The footer's one eager island. Renders an empty marker and, from the
 * `<footer>` around it:
 *
 * 1. **Tracks every footer link** (`a[data-track-action]`, `primitives/delegated`'s
 *    `tracked(...)`): `landing.ctaClicked` with the page it happened on, since
 *    the footer is on every page — including those without `BrowsePageEffects`
 *    (which skips footer links, so a click is never counted twice).
 * 2. **Back to top** (`[data-footer-top]`): scrolls whichever element holds the
 *    footer, and is tracked with `destination: "#top"`.
 * 3. **Pauses the strip** (`data-offscreen` on the footer) while it is off screen.
 */
function scrollToTop(from: HTMLElement) {
  const behavior: ScrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  let el: HTMLElement | null = from.parentElement;
  while (el) {
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight) {
      el.scrollTo({ top: 0, behavior });
      return;
    }
    el = el.parentElement;
  }
  window.scrollTo({ top: 0, behavior });
}

function track(action: string, surface: string, destination: string, extra: Record<string, unknown> = {}) {
  captureEvent(ANALYTICS_EVENTS.landing.ctaClicked, {
    ...extra,
    action,
    surface,
    destination,
    page: window.location.pathname,
  });
}

export function FooterEffects() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const footer = ref.current?.closest("footer");
    if (!footer) return undefined;

    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest("[data-footer-top]")) {
        scrollToTop(footer);
        track("footer_navigation", "footer", "#top", { label: "Back to top" });
        return;
      }
      const link = target?.closest<HTMLAnchorElement>("a[data-track-action]");
      const { trackAction, trackSurface, trackProps } = link?.dataset ?? {};
      if (!link || !trackAction || !trackSurface) return;
      let extra: Record<string, unknown> = {};
      try {
        extra = trackProps ? JSON.parse(trackProps) : {};
      } catch {
        // A malformed payload loses its extras, never the event.
      }
      track(trackAction, trackSurface, link.getAttribute("href") ?? "", extra);
    };

    footer.addEventListener("click", onClick);

    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(([entry]) => footer.toggleAttribute("data-offscreen", !entry.isIntersecting));
      io.observe(footer);
    }
    return () => {
      footer.removeEventListener("click", onClick);
      io?.disconnect();
    };
  }, []);

  return <span ref={ref} hidden />;
}
