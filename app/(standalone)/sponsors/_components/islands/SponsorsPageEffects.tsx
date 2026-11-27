"use client";

import { useEffect } from "react";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getUserInfo } from "@/utils/userStorage";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import { prefillBrief } from "./briefBus";
import { BRIEF_FIRST_INPUT_ID, BRIEF_SECTION_ID } from "./ids";

const TIERS: readonly string[] = ["gold", "silver", "bronze"];

/**
 * The page's effects, none of which render anything:
 *
 * 1. PostHog. A `(standalone)` page has no shell providers, so it starts the
 *    lazy init itself (held events release once it loads), then sends the
 *    page view. Nothing on the server reads the viewer, so "signed in" is read
 *    in the browser.
 * 2. Dark mode for anything that portals to <body>. The page wears `.dark` on
 *    its own root from the first byte; <html> carries it too while the page is
 *    mounted, removed on the way out unless something else had already set it.
 * 3. One delegated click: any `[data-brief]` link (its value is the surface)
 *    scrolls to the brief form and focuses its first field, and a
 *    `[data-brief-tier]` link also picks that tier on the form. Without JS
 *    they are plain `#brief` jumps.
 */
export function SponsorsPageEffects() {
  useEffect(() => {
    void initPosthog();
    const user = getUserInfo();
    captureEvent(ANALYTICS_EVENTS.sponsors.pageView, {
      source: "sponsors_page",
      user_signed_in: !!user,
      user_id: user?.id ?? null,
    });
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (html.classList.contains("dark")) return undefined;
    html.classList.add("dark");
    return () => html.classList.remove("dark");
  }, []);

  useEffect(() => {
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLElement>("[data-brief]");
      if (!link) return;
      const section = document.getElementById(BRIEF_SECTION_ID);
      if (!section) return;
      event.preventDefault();
      const tier = link.dataset.briefTier;
      if (tier && TIERS.includes(tier)) prefillBrief({ tier: tier as SponsorTier });
      captureEvent(ANALYTICS_EVENTS.sponsors.briefLinkClicked, { surface: link.dataset.brief ?? "unknown", tier: tier ?? null });
      section.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      // The scroll is smooth, so focusing at once would yank it to the input.
      window.setTimeout(
        () => (document.getElementById(BRIEF_FIRST_INPUT_ID) as HTMLInputElement | null)?.focus({ preventScroll: true }),
        reduceMotion ? 0 : 600,
      );
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
