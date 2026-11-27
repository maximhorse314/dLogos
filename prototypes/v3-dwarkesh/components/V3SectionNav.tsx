"use client";

import React, { useRef, useEffect, useState } from "react";
import Link from "next/link";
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
  adminEdit?: React.ReactNode;
}

export function V3SectionNav({ sections, activeSection, onSectionClick, onShare, isFavorited: isFavoritedProp, onFavoriteClick, favoriteLoading = false, backHref = "/podcasts", adminEdit }: V3SectionNavProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [localFavorited, setLocalFavorited] = useState(false);
  const isFavorited = onFavoriteClick ? (isFavoritedProp ?? false) : localFavorited;
  const handleFavorite = onFavoriteClick ?? (() => setLocalFavorited((v) => !v));
  const [barPct, setBarPct] = useState(0);

  useEffect(() => {
    if (!scrollRef.current) return;
    const activeBtn = scrollRef.current.querySelector(`[data-section="${activeSection}"]`) as HTMLElement | null;
    if (!activeBtn) return;

    const container = scrollRef.current;
    // Scroll the active button into view
    const scrollLeft = activeBtn.offsetLeft - container.offsetWidth / 2 + activeBtn.offsetWidth / 2;
    container.scrollTo({ left: scrollLeft, behavior: "smooth" });

    // Get first and last button centers to define the range
    const buttons = container.querySelectorAll("[data-section]") as NodeListOf<HTMLElement>;
    if (buttons.length < 2) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const rangeStart = first.offsetLeft + first.offsetWidth / 2;
    const rangeEnd = last.offsetLeft + last.offsetWidth / 2;
    const btnCenter = activeBtn.offsetLeft + activeBtn.offsetWidth / 2;
    const pct = rangeEnd > rangeStart ? ((btnCenter - rangeStart) / (rangeEnd - rangeStart)) * 100 : 0;
    setBarPct(Math.max(pct, 0));
  }, [activeSection]);

  return (
    <TooltipProvider delayDuration={200}>
    <div className="fixed bottom-0 inset-x-0 z-30 bg-white shadow-sm dark:shadow-none dark:bg-[#0d0718] border-t border-gray-200 dark:border-dld-violet/10 md:sticky md:top-[-1px] md:border-t-0 md:border-b md:border-gray-200 md:dark:border-dld-violet/10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-[env(safe-area-inset-bottom)] md:pb-0">
        <div className="flex items-center gap-1 py-2">
          {/* Back — pinned left */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href={backHref}
                className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                aria-label="Back to Podcasts"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="bottom">Back to Podcasts</TooltipContent>
          </Tooltip>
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
                  isFavorited ? "text-dld-gold2" : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                }`}
                aria-label="Favorite"
              >
                <Star className="w-4 h-4" fill={isFavorited ? "currentColor" : "none"} />
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{isFavorited ? "Unfavorite podcast" : "Favorite podcast"}</TooltipContent>
          </Tooltip>
          {onShare && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onShare}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label="Share"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Share podcast</TooltipContent>
            </Tooltip>
          )}
          {adminEdit && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>{adminEdit}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom">Admin tools</TooltipContent>
            </Tooltip>
          )}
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
