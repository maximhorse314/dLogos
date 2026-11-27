"use client";

import { Suspense, startTransition, useEffect, useRef, useState, type ReactNode } from "react";

/** How far below (and above) the viewport a `near` island starts loading, so it is live before it is seen. */
const NEAR = "50% 0px";
/** A pointer or keyboard reaching the region loads it at once. */
const INTENT = ["pointerover", "focusin", "touchstart"] as const;

/**
 * When a deferred island loads: `near`, as its region comes within half a screen of the viewport
 * (below the fold, or at once after hydration when it is already on screen); `load`, once the
 * page's `load` event has fired (above the fold, when the work can wait: /about-us' word field).
 * Either way a pointer or keyboard reaching the region loads it at once.
 */
export type DeferredWhen = "near" | "load";

/**
 * An island that loads its code late (docs/playbooks/page.md §7). The server renders the island's
 * first state (`children`, plain server markup in the HTML, no JavaScript); `live` is the island
 * itself, a `next/dynamic` component whose code is fetched only when `when` says so. The swap runs
 * in a transition: until the island's code has arrived the server's markup stands as its fallback,
 * then the island renders the same first state in its place: no skeleton, no shift. Before the
 * wake there is no Suspense boundary at all: a boundary around the server markup would make React
 * outline it, sending the markup twice and checking the second copy's radios. The region is the
 * marker's parent element.
 */
export function Deferred({ live, children, when = "near" }: { live: ReactNode; children: ReactNode; when?: DeferredWhen }) {
  const marker = useRef<HTMLSpanElement>(null);
  const [awake, setAwake] = useState(false);

  useEffect(() => {
    const region = marker.current?.parentElement;
    if (!region) return undefined;
    let io: IntersectionObserver | null = null;
    const wake = () => {
      io?.disconnect();
      window.removeEventListener("load", wake);
      INTENT.forEach((type) => region.removeEventListener(type, wake));
      startTransition(() => setAwake(true));
    };
    if (when === "load") {
      if (document.readyState === "complete") {
        wake();
        return undefined;
      }
      window.addEventListener("load", wake, { once: true });
    } else if (typeof IntersectionObserver === "undefined") {
      wake();
      return undefined;
    } else {
      io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && wake(), { rootMargin: NEAR });
      io.observe(region);
    }
    INTENT.forEach((type) => region.addEventListener(type, wake, { passive: true }));
    return () => {
      io?.disconnect();
      window.removeEventListener("load", wake);
      INTENT.forEach((type) => region.removeEventListener(type, wake));
    };
  }, [when]);

  return (
    <>
      <span ref={marker} hidden />
      {awake ? <Suspense fallback={children}>{live}</Suspense> : children}
    </>
  );
}
