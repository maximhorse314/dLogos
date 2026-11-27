"use client";

import React, { useEffect, useRef, useState } from "react";

interface LazyMountProps {
  children: React.ReactNode;
  /**
   * Approximate rendered height, used as the placeholder size for the section
   * while it is still off-screen. Keeps the scrollbar and scroll offsets
   * roughly stable instead of the page growing as you scroll.
   */
  minHeight?: number | string;
  /**
   * Skip the deferral entirely and render this section at full cost right
   * away. The nomination page sets this before a programmatic scroll-to so
   * offsets are computed against real laid-out content rather than the
   * intrinsic-size placeholder.
   */
  forceMount?: boolean;
  /** How far outside the viewport to promote the section to fully rendered. */
  rootMargin?: string;
  className?: string;
}

/**
 * Defers the RENDERING WORK of a below-the-fold section without removing it
 * from the document.
 *
 * WHY THIS IS CSS AND NOT A MOUNT GATE. This component used to render
 * `{show ? children : null}` with `show` starting false and flipping in an
 * effect. That kept the DOM small, but it meant the children were NOT IN THE
 * SSR HTML AT ALL: every one of the ten sections in LAZY_MOUNT_SECTIONS
 * shipped as `<div style="min-height:320px"></div>` and only appeared once
 * React had hydrated and an IntersectionObserver had fired. Anything that does
 * not execute JavaScript — a crawler without a rendering pass, a reader-mode
 * view, a visitor with JS off — saw an empty page below the fold. That defeats
 * the whole point of server-rendering the sections' first page of data, which
 * is exactly what getServerSideProps spends its two round trips fetching.
 *
 * `content-visibility: auto` buys back most of the same cost with none of that:
 * the browser skips style, layout and paint for the subtree while it is
 * off-screen, but THE CONTENT IS IN THE DOM AND IN THE SERVER HTML. It needs no
 * JavaScript to work, so a JS-less visitor gets the content and the browser
 * still skips the work.
 *
 * What this does NOT recover is React hydration cost — everything present in
 * the HTML gets hydrated. That is the deliberate trade: correctness for
 * crawlers and no-JS visitors is not negotiable, so hydration cost is reduced
 * by shrinking what is interactive (dynamic-imported modals, fewer client
 * components), never by hiding content from the document.
 *
 * Once a section has been near the viewport we drop the containment for good:
 * `content-visibility` sizes off-screen content from `contain-intrinsic-size`,
 * which is an estimate, so leaving it on indefinitely would keep scroll
 * offsets slightly wrong for sections you have already visited.
 */
export function LazyMount({
  children,
  minHeight = 320,
  forceMount = false,
  rootMargin = "600px 0px",
  className,
}: LazyMountProps) {
  const ref = useRef<HTMLDivElement>(null);
  // "Has this section been near the viewport yet?" Starts false on BOTH server
  // and first client render, so the markup matches and hydration is clean —
  // but unlike the old gate, `false` now only means "contained", never "empty".
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    if (rendered) return;
    if (forceMount) {
      setRendered(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setRendered(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRendered(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rendered, forceMount, rootMargin]);

  const size = typeof minHeight === "number" ? `${minHeight}px` : minHeight;

  return (
    <div
      ref={ref}
      className={className}
      style={
        rendered
          ? undefined
          : {
              // `auto` on the intrinsic size lets the browser remember the real
              // measured height after the first render and use that instead of
              // our estimate, so the placeholder gets more accurate rather than
              // staying a guess.
              contentVisibility: "auto",
              containIntrinsicSize: `auto ${size}`,
            }
      }
    >
      {children}
    </div>
  );
}
