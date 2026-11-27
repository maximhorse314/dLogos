"use client";

import React, { useRef, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { ArrowLeft, Share2, Star } from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import type { V3Section } from "./types";

interface V3SectionNavProps {
  sections: V3Section[];
  activeSection: string;
  scrollProgress?: number;
  onSectionClick?: (sectionId: string) => void;
  onShare?: () => void;
  isFavorited?: boolean;
  onFavoriteClick?: () => void;
  favoriteLoading?: boolean;
  backHref?: string;
  backLabel?: string;
  favoriteLabel?: string;
  unfavoriteLabel?: string;
  shareLabel?: string;
  adminEdit?: React.ReactNode;
}

export function V3SectionNav({
  sections,
  activeSection,
  onSectionClick,
  onShare,
  isFavorited: isFavoritedProp,
  onFavoriteClick,
  favoriteLoading = false,
  backHref = "/podcasts",
  backLabel = "Back to Podcasts",
  favoriteLabel = "Favorite podcast",
  unfavoriteLabel = "Unfavorite podcast",
  shareLabel = "Share podcast",
  adminEdit,
}: V3SectionNavProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [localFavorited, setLocalFavorited] = useState(false);
  const isFavorited = onFavoriteClick ? (isFavoritedProp ?? false) : localFavorited;
  const handleFavorite = onFavoriteClick ?? (() => setLocalFavorited((v) => !v));
  const [barPct, setBarPct] = useState(0);

  // Keep the active tab scrolled into view in the horizontal tab bar.
  useEffect(() => {
    if (!scrollRef.current) return;
    const activeBtn = scrollRef.current.querySelector(`[data-section="${activeSection}"]`) as HTMLElement | null;
    if (!activeBtn) return;
    const container = scrollRef.current;
    const scrollLeft = activeBtn.offsetLeft - container.offsetWidth / 2 + activeBtn.offsetWidth / 2;
    container.scrollTo({ left: scrollLeft, behavior: "smooth" });
  }, [activeSection]);

  // Back stays a real <Link> (right-click, middle-click, ctrl/cmd-click and
  // no-JS all keep working off backHref) but a plain left click is upgraded
  // to router.back() when there is somewhere to go back to. history.length > 2
  // is the same rough signal PodcastPageV2 and DwarkeshPodcastPage already use:
  // a fresh tab lands with history.length 2 (about:blank + this page), so
  // anything past that means the visitor actually navigated here in-app.
  const handleBackClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      e.preventDefault();
      if (typeof window !== "undefined" && window.history.length > 2) {
        router.back();
      } else {
        router.push(backHref);
      }
    },
    [router, backHref]
  );

  // Progress bar reflects actual scroll position in the page, so it stays
  // correct regardless of how sections are ordered in the nav or on the page.
  useEffect(() => {
    const getScrollEl = () => {
      const appShellMain = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
      return appShellMain && appShellMain.clientHeight > 0 ? appShellMain : null;
    };

    const compute = () => {
      const scrollEl = getScrollEl();
      const scrollTop = scrollEl ? scrollEl.scrollTop : (window.scrollY || document.documentElement.scrollTop);
      const scrollHeight = scrollEl ? scrollEl.scrollHeight : document.documentElement.scrollHeight;
      const clientHeight = scrollEl ? scrollEl.clientHeight : document.documentElement.clientHeight;
      const maxScroll = scrollHeight - clientHeight;
      const pct = maxScroll > 0 ? (scrollTop / maxScroll) * 100 : 0;
      setBarPct(Math.max(0, Math.min(100, pct)));
    };

    const scrollEl = getScrollEl();
    // capture:true catches scroll events from any scroll container on the page
    window.addEventListener("scroll", compute, { passive: true, capture: true });
    if (scrollEl) scrollEl.addEventListener("scroll", compute, { passive: true });
    window.addEventListener("resize", compute, { passive: true });

    compute();

    return () => {
      window.removeEventListener("scroll", compute, { capture: true });
      if (scrollEl) scrollEl.removeEventListener("scroll", compute);
      window.removeEventListener("resize", compute);
    };
  }, []);

  return (
    <TooltipProvider delayDuration={200}>
    <div className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-0 z-30 bg-white shadow-sm dark:shadow-none dark:bg-[#0d0718] max-md:border-t max-md:border-gray-200 max-md:dark:border-dld-violet/10 md:border-b md:border-gray-200 md:dark:border-dld-violet/10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-[env(safe-area-inset-bottom)] md:pb-0">
        <div className="flex items-center gap-1 py-2">
          {/* Back — pinned left */}
          <Link
            href={backHref}
            onClick={handleBackClick}
            className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
            aria-label={backLabel}
            title={backLabel}
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1" />

          {/* Section tabs — scrollable */}
          <div
            ref={scrollRef}
            className="flex-1 flex items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] min-w-0"
          >
            {sections.map((section) => (
              <button
                key={section.id}
                data-section={section.id}
                onClick={() => onSectionClick?.(section.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                  activeSection === section.id
                    ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-white"
                    : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                }`}
              >
                {section.label}
              </button>
            ))}
          </div>

          {/* Favorite + Share — pinned right */}
          <div className="shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1" />
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={handleFavorite}
                disabled={favoriteLoading}
                className={`shrink-0 p-1.5 rounded-lg transition-colors disabled:opacity-50 ${
                  isFavorited ? "text-dld-goldInk" : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                }`}
                aria-label="Favorite"
              >
                <Star className="w-4 h-4" fill={isFavorited ? "currentColor" : "none"} />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{isFavorited ? unfavoriteLabel : favoriteLabel}</TooltipContent>
          </Tooltip>
          {onShare && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onShare}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label={shareLabel}
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{shareLabel}</TooltipContent>
            </Tooltip>
          )}
          {adminEdit && <span>{adminEdit}</span>}
        </div>
        {/* Progress Bar — 0% at first tab center, 100% at last tab center */}
        <div className="hidden md:block h-0.5 bg-gray-200 dark:bg-dld-violet/10 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/60 transition-all duration-300 ease-out rounded-full"
            style={{ width: `${barPct}%` }}
          />
        </div>
      </div>
    </div>
    </TooltipProvider>
  );
}
