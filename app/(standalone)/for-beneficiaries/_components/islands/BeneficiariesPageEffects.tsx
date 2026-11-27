"use client";

import { useEffect } from "react";
import { initPosthog } from "@/app/_shared/analytics/initPosthog";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getUserInfo } from "@/utils/userStorage";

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
 * 3. One delegated click: a `[data-book-call]` link is a Cal opening
 *    (`forBeneficiaries.bookCall`, its value as the surface), a `[data-email]`
 *    link is the contact address (`forBeneficiaries.emailClicked`), and a
 *    `[data-jump]` link scrolls smoothly to its section. Without JS the jump
 *    is a plain hash link.
 */
export function BeneficiariesPageEffects() {
  useEffect(() => {
    void initPosthog();
    const user = getUserInfo();
    captureEvent(ANALYTICS_EVENTS.forBeneficiaries.pageView, {
      source: "for_beneficiaries_page",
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
        captureEvent(ANALYTICS_EVENTS.forBeneficiaries.bookCall, { surface: call.dataset.bookCall });
        return;
      }
      const email = target?.closest?.<HTMLElement>("[data-email]");
      if (email?.dataset.email) {
        captureEvent(ANALYTICS_EVENTS.forBeneficiaries.emailClicked, { surface: email.dataset.email });
        return;
      }
      const jump = target?.closest?.<HTMLAnchorElement>("a[data-jump]");
      const id = jump?.getAttribute("href")?.replace(/^#/, "");
      const section = id ? document.getElementById(id) : null;
      if (!section) return;
      event.preventDefault();
      // No history write: the App Router owns history state (a bare replaceState drops its entry data).
      section.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
