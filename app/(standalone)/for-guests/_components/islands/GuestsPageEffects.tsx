"use client";

import { useEffect } from "react";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getUserInfo } from "@/utils/userStorage";
import { FIND_INPUT_ID, FIND_SECTION_ID } from "./ids";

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
 * 3. One delegated click: any `[data-book-call]` link is a Cal opening
 *    (`forGuests.bookCall`, its value as the surface), and any `[data-find]`
 *    link scrolls to the search and focuses it. Without JS the latter is a
 *    plain `#find` jump.
 */
export function GuestsPageEffects() {
  useEffect(() => {
    void initPosthog();
    const user = getUserInfo();
    captureEvent(ANALYTICS_EVENTS.forGuests.pageView, {
      source: "for_guests_page",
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
      const target = event.target as Element | null;
      const call = target?.closest?.<HTMLElement>("[data-book-call]");
      if (call?.dataset.bookCall) {
        captureEvent(ANALYTICS_EVENTS.forGuests.bookCall, { surface: call.dataset.bookCall });
        return;
      }
      if (!target?.closest?.("[data-find]")) return;
      const section = document.getElementById(FIND_SECTION_ID);
      if (!section) return;
      event.preventDefault();
      section.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      // The scroll is smooth, so focusing at once would yank it to the input.
      window.setTimeout(
        () => (document.getElementById(FIND_INPUT_ID) as HTMLInputElement | null)?.focus({ preventScroll: true }),
        reduceMotion ? 0 : 600,
      );
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
