"use client";

import React, { useState, useRef, useEffect } from "react";
import { ChevronRight } from "lucide-react";

// Scroll jitter a pinned header absorbs before it lets go again. The pin
// point itself is measured, not declared — see checkStuck below.
const UNSTICK_DEADBAND = 16;

interface V3SectionHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  rightContent?: React.ReactNode;
  defaultOpen?: boolean;
  /**
   * Optional override for the default <h2> rendering. Receives `isStuck` so
   * the caller can swap font sizes (matches the built-in 4xl ↔ 2xl behavior).
   */
  titleNode?: (isStuck: boolean) => React.ReactNode;
  /**
   * When false, hides the chevron and disables click-to-toggle. Section
   * stays open at all times. Defaults to true (current V3 behavior).
   */
  collapsible?: boolean;
  children: React.ReactNode;
}

export function V3SectionHeader({
  title,
  subtitle,
  badge,
  rightContent,
  defaultOpen = true,
  titleNode,
  collapsible = true,
  children,
}: V3SectionHeaderProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isStuck, setIsStuck] = useState(false);
  const [spacerHeight, setSpacerHeight] = useState(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const pinLineRef = useRef<number | null>(null);
  const openHeightRef = useRef<number | null>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    // The header is stuck once its sticky row has actually been pushed below
    // its natural top, which the sentinel marks. Measuring the pin beats
    // comparing the sentinel against a copy of the chrome heights above it:
    // the row pins at the scroll container's content top plus its own sticky
    // offset, so a viewport-relative threshold has to add the navbar back in.
    // It didn't, which left a band the height of the navbar where the row was
    // already pinned but still drawn in its tall open form, over the
    // section's own content.
    const checkStuck = () => {
      const row = rowRef.current;
      if (!row) return;
      const sentinelTop = sentinel.getBoundingClientRect().top;
      const rowTop = row.getBoundingClientRect().top;
      const pinned = rowTop - sentinelTop > 0.5;
      if (pinned) pinLineRef.current = rowTop;
      const pinLine = pinLineRef.current;
      // Let go only once the header's own top has cleared the pin line by the
      // deadband, so scroll jitter can't bounce the state across the line.
      setIsStuck((prev) =>
        prev && pinLine !== null ? sentinelTop < pinLine + UNSTICK_DEADBAND : pinned
      );
    };

    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    window.addEventListener("scroll", checkStuck, { passive: true, capture: true });
    if (scrollEl) scrollEl.addEventListener("scroll", checkStuck, { passive: true });

    checkStuck();

    return () => {
      window.removeEventListener("scroll", checkStuck, { capture: true });
      if (scrollEl) scrollEl.removeEventListener("scroll", checkStuck);
    };
  }, []);

  // Collapsing the header drops the subtitle, the mobile CTA and the bottom
  // margin. Left uncompensated that shortens the document every time a header
  // sticks, and near the bottom of the page the browser clamps scrollTop to
  // the new maximum, which pushes the sentinel back over the pin line and
  // unsticks the header. It re-expands, the page grows back, the next scroll
  // sticks it again: with no scroll range left, neither state can settle and
  // the header flickers between the two. Reserving the height it gives up
  // keeps the document a fixed size, so the state can no longer move the
  // scroll position that decides it.
  useEffect(() => {
    const measure = () => {
      const row = rowRef.current;
      if (!row) return;
      const marginBottom = parseFloat(getComputedStyle(row).marginBottom) || 0;
      const height = row.offsetHeight + marginBottom;
      if (!isStuck) {
        openHeightRef.current = height;
        setSpacerHeight(0);
        return;
      }
      setSpacerHeight(
        openHeightRef.current === null ? 0 : Math.max(0, openHeightRef.current - height)
      );
    };

    measure();
    window.addEventListener("resize", measure, { passive: true });
    return () => window.removeEventListener("resize", measure);
  }, [isStuck, isOpen]);

  const handleToggle = () => {
    if (collapsible) setIsOpen(!isOpen);
  };

  const renderedTitle = titleNode
    ? titleNode(isStuck)
    : (
        <h2
          className={`font-author font-[550] tracking-[-0.015em] text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 leading-[1.15] ${
            isStuck ? "text-lg sm:text-xl" : "text-[22px] sm:text-[28px]"
          }`}
        >
          {title}
        </h2>
      );

  return (
    // overflow-anchor: none disables browser scroll anchoring inside this
    // section. When the header collapses on becoming stuck (subtitle/CTA
    // disappear, ~80px on mobile), the browser would otherwise nudge scrollY
    // to keep an anchor in place, which pushes the sentinel back above the
    // threshold and flickers state. The descendant selector covers anchor
    // candidates picked from inside the children list.
    <div className="relative [overflow-anchor:none] [&_*]:[overflow-anchor:none]">
      {/* Sentinel — marks the natural top of the header for stuck detection */}
      <div ref={sentinelRef} className="absolute top-0 h-px w-full pointer-events-none" aria-hidden />

      {/* Sticky title row. While stuck it carries its own opaque paper
          backdrop + hairline bottom edge, ON the row itself, so the geometry
          is correct by construction in every chrome state. (The previous
          design painted a separate viewport-`fixed` full-bleed bar anchored
          to the SIGNED-IN shell — top:103px, left:64/256px for the sidebar —
          which missed the heading entirely when logged out: there the page
          scrolls AppLayout's shellless #app-scroll-container, the row sticks
          at container-top 47px, and there is no sidebar, so hexagon avatars
          and comment text bled straight through the transparent heading.)
          Locked to h-14 in stuck state so every section's bar has the same
          visual height as you scroll between them. */}
      <div
        ref={rowRef}
        className={`sticky top-0 md:top-[47px] z-20 ${
          isStuck
            ? "bg-[#fbf6f0] dark:bg-[#0e0b16] border-b border-[#342249]/10 dark:border-white/10"
            : "mb-5 sm:mb-8"
        }`}
      >
        {/* Title row */}
        <div
          className={`flex items-center justify-between gap-4 ${
            isStuck ? "h-14" : ""
          }`}
        >
          {(() => {
            const titleRowInner = (
              <>
                {collapsible && !isStuck && (
                  <ChevronRight
                    className={`w-5 h-5 mt-1.5 sm:mt-2 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 ${
                      isOpen ? "rotate-90" : ""
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {renderedTitle}
                    {badge}
                  </div>
                  {isOpen && subtitle && !isStuck && (
                    <div className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
                      {subtitle}
                    </div>
                  )}
                </div>
              </>
            );

            return collapsible ? (
              <button
                type="button"
                onClick={handleToggle}
                className="flex items-start gap-2.5 sm:gap-3 group text-left min-w-0"
              >
                {titleRowInner}
              </button>
            ) : (
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                {titleRowInner}
              </div>
            );
          })()}

          {/* CTA buttons — always right-aligned when open */}
          {isOpen && rightContent && (
            <div
              className={`flex-shrink-0 origin-right ${
                isStuck ? "scale-[0.88]" : "hidden sm:block"
              }`}
            >
              {rightContent}
            </div>
          )}
        </div>

        {/* CTA button — below title on mobile, only when not stuck */}
        {isOpen && rightContent && !isStuck && (
          <div className={`mt-4 sm:hidden ${collapsible ? "pl-[30px]" : ""}`}>
            {rightContent}
          </div>
        )}
      </div>

      {/* Holds the space the collapsed header gave up — see the effect above. */}
      {spacerHeight > 0 && <div aria-hidden style={{ height: spacerHeight }} />}

      {isOpen && children}
    </div>
  );
}
