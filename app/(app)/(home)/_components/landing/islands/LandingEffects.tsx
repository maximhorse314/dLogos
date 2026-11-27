"use client";

import { useEffect } from "react";
import s from "../landing.module.css";
import { recordLandingView } from "@/lib/landing/analytics";

/**
 * The landing's page-level effects, one island, renders nothing:
 *
 * 1. **Reveals** — every `[data-reveal]` element gets the class named in its
 *    attribute (`revealIn`, `sectionIntroIn`, `trGridIn`) once it scrolls near,
 *    the Pages sections' per-section `useReveal` hook as ONE observer.
 * 2. **`?accent=gold`** — the A/B primary-button variant, read on the client
 *    as the Pages landing does (the server paints violet either way), and
 *    **`landing.viewed`** once with the variant.
 */
export function LandingEffects() {
  useEffect(() => {
    const gold = new URLSearchParams(window.location.search).get("accent") === "gold";
    if (gold) document.querySelector("[data-landing-root]")?.classList.add(s.goldPrimary);
    recordLandingView({ accent_variant: gold ? "gold" : "violet", hero_variant: "vote" });
  }, []);

  useEffect(() => {
    const reveal = (el: Element) => {
      const cls = (el as HTMLElement).dataset.reveal;
      if (cls) el.classList.add(cls);
    };
    const pending = Array.from(document.querySelectorAll("[data-reveal]"));
    if (typeof IntersectionObserver === "undefined") {
      pending.forEach(reveal);
      return undefined;
    }
    // Slightly BEFORE the element enters, so fast scrollers never land on a
    // still-hidden section (the Pages hook's rootMargin).
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal(entry.target);
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px 140px 0px" },
    );
    pending.forEach((el) => io.observe(el));
    // Sections stream in after this runs; pick them up as they arrive.
    const mo = new MutationObserver(() => {
      document.querySelectorAll("[data-reveal]").forEach((el) => {
        if (!pending.includes(el)) {
          pending.push(el);
          io.observe(el);
        }
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  return null;
}
