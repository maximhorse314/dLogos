"use client";

import React, { useEffect, useRef, useState } from "react";

const DEFAULT_MAX_HEIGHT = 600;

interface HighlightsCollapsibleProps {
  children: React.ReactNode;
  maxHeight?: number;
  className?: string;
  /** Fired whenever the user expands or collapses. Useful for callers that
   *  need to lazy-load additional content on expand (e.g. server-paged lists). */
  onExpandedChange?: (expanded: boolean) => void;
}

export function HighlightsCollapsible({
  children,
  maxHeight = DEFAULT_MAX_HEIGHT,
  className,
  onExpandedChange,
}: HighlightsCollapsibleProps) {
  const [expanded, setExpanded] = useState(false);
  const [needsCollapse, setNeedsCollapse] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const check = () => setNeedsCollapse(el.scrollHeight > maxHeight);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxHeight]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    onExpandedChange?.(next);
  };

  return (
    <div className={className ?? ""}>
      {/* Inner relative wrapper anchors the fade to the bottom of the clipped
          content area — keeping the fade off the show-more/less button so the
          button sits cleanly below the grid in either state. */}
      <div className="relative">
        <div
          ref={contentRef}
          className="overflow-clip transition-[max-height] duration-500 ease-in-out"
          /*
           * CLIPPED BY DEFAULT, not "none until JS measures otherwise". The
           * old version rendered `maxHeight: "none"` until the ResizeObserver's
           * effect ran post-mount, so SSR (and the first client paint, which
           * has to match it) showed the FULL, unclipped content — then a beat
           * later it visibly snapped down to maxHeight once `needsCollapse`
           * flipped true. On mobile especially that read as content popping
           * in and then getting yanked away.
           *
           * The clip is now the server-computed default: it only opens up
           * once the reader actually expands. `needsCollapse` is used ONLY to
           * decide whether the (small) "Show more" control renders — it never
           * again decides whether the CONTENT block itself is clipped, so
           * there is nothing here that can look different after hydration
           * than it did in the SSR HTML. All of `children` is still in the
           * DOM at every state, just visually clipped — a crawler reads the
           * full content regardless of expanded/collapsed.
           */
          style={{ maxHeight: expanded ? "none" : `${maxHeight}px` }}
        >
          {children}
        </div>
        {needsCollapse && !expanded && (
          <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-white via-white/80 dark:from-[#0e0b16] dark:via-[#0e0b16]/80 to-transparent pointer-events-none" />
        )}
      </div>
      {needsCollapse && (
        <div className="flex justify-center mt-6 mb-8">
          <button
            onClick={handleToggle}
            className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        </div>
      )}
    </div>
  );
}
