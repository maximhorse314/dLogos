"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Card motion only on screen: inside this scope a nomination card's endless animations (the
 * `BlinkerArrow` sweep, the activity ticker) run only while the card is near the viewport. The
 * stylesheets remove them while a card lacks `data-inview` (`BlinkerArrow.module.css`,
 * `activityTicker.module.css`); one IntersectionObserver, shared by every scope, sets it.
 *
 * Why: /nominations draws ~110 cards (the grid and the rails), and running every card's
 * animations kept the main thread ~97 % busy layerizing them, so a tap waited 3–14 s
 * (testnet QA F1). Cards scrolled into view (or along a rail) start as they arrive; until this
 * scope hydrates, its cards are still.
 *
 * Wrap the cards inside the same `<Suspense>` boundary that renders them: this effect then runs
 * after they hydrated, so the attribute never lands on a node React has yet to hydrate. A box of
 * its own with `display: contents`: no layout.
 */

let shared: IntersectionObserver | null = null;

function observer(): IntersectionObserver {
  shared ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) entry.target.toggleAttribute("data-inview", entry.isIntersecting);
    },
    { rootMargin: "200px 0px" },
  );
  return shared;
}

export function CardMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);
  // After every render, not once: a swap (sort, domains, "Show all") hands this scope new cards.
  useEffect(() => {
    const cards = Array.from(scope.current?.querySelectorAll("[data-nomination-card]") ?? []);
    const io = observer();
    for (const card of cards) io.observe(card);
    return () => {
      for (const card of cards) io.unobserve(card);
    };
  });
  return (
    <div ref={scope} className="contents" data-card-motion="">
      {children}
    </div>
  );
}
