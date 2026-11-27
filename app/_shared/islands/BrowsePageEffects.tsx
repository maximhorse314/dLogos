"use client";

import { useEffect } from "react";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

/**
 * The browse pages' one page-level effect (the landing, the fan dashboard,
 * the indexes, polls). Renders nothing.
 *
 * 1. **Page view** — fires `pageView` once on mount, the capture the Pages
 *    browse components ran in their own mount effect (`podcasts.pageView`,
 *    `speakers.pageView`, `landing.viewed`).
 * 2. **Tracked links** — one delegated click listener for every link carrying
 *    `data-track-action` + `data-track-surface` (the landing's CTAs, the browse pages):
 *    `landing.ctaClicked` through the same chokepoint `LandingTrackedLink` used,
 *    with `data-track-props` (JSON) as the extra properties. Links inside the
 *    nav `<header>` and the site footer are skipped — `NavFrame` and the
 *    footer's own `FooterEffects` track those.
 */
export function BrowsePageEffects({ pageView }: { pageView?: { event: string; props: Record<string, unknown> } }) {
  useEffect(() => {
    // The page is the same for everyone, so whether the viewer is signed in comes from the
    // shell's hint (`html[data-auth]`); `captureEvent` adds who they are.
    const signedIn = document.documentElement.getAttribute("data-auth") === "in";
    if (pageView) captureEvent(pageView.event, { user_signed_in: signedIn, ...pageView.props });
    // Once per mount, on purpose: a re-render with new props is not a new page view.
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-track-action]");
      if (!link || link.closest("header, [data-site-footer]")) return;
      const { trackAction, trackSurface, trackProps } = link.dataset;
      if (!trackAction || !trackSurface) return;
      let extra: Record<string, unknown> = {};
      try {
        extra = trackProps ? JSON.parse(trackProps) : {};
      } catch {
        // A malformed payload loses its extras, never the event.
      }
      captureEvent(ANALYTICS_EVENTS.landing.ctaClicked, {
        ...extra,
        action: trackAction,
        surface: trackSurface,
        destination: link.getAttribute("href") ?? "",
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
