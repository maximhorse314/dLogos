"use client";

import { useEffect, useRef } from "react";
import { useLinkPending } from "@/app/_shared/primitives/linkPending";
import { NavigationProgressModel } from "@/app/_shared/lib/navigationProgress";

/**
 * The top progress bar while a tapped `SiteLink` waits for its page (links never prefetch, so
 * the first tap to a route waits for the server). The current page stays on screen and usable
 * meanwhile; the bar is the only sign. Fixed above the chrome, no layout, no pointer events,
 * the brand violet token in both themes. The motion (show delay, forward-only easing towards
 * 90 %, finish and fade on commit, reduced motion) lives in `NavigationProgressModel`; this
 * paints it once a frame while it moves, straight to the element (no re-render per frame).
 */
export function NavigationProgress() {
  const pending = useLinkPending();
  const bar = useRef<HTMLDivElement>(null);
  const model = useRef<NavigationProgressModel | null>(null);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    model.current ??= new NavigationProgressModel(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
    );
    const progress = model.current;
    progress.setPending(pending, performance.now());
    let frame = 0;
    const paint = () => {
      const { value, opacity, active } = progress.sample(performance.now());
      // Only a change is written: during the show delay the bar is still, and a style write per
      // frame made the browser redo the page's compositing every frame while the tapped page
      // rendered (~30 ms a frame on a card grid at 390 px), which slowed the commit itself.
      const transform = `scaleX(${value})`;
      const alpha = String(opacity);
      if (el.style.transform !== transform) el.style.transform = transform;
      if (el.style.opacity !== alpha) el.style.opacity = alpha;
      frame = active ? requestAnimationFrame(paint) : 0;
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [pending]);

  return (
    <div
      ref={bar}
      aria-hidden
      data-navigation-progress
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left scale-x-0 bg-dld-violet opacity-0"
    />
  );
}
