"use client";

import React, { useRef, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, HandHeart, Share2, Star, Zap } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { NOMINATION_RAIL_COPY as RAIL_COPY } from "@/components/nomination/nominationPledgeCopy";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

interface NominationSection {
  id: string;
  label: string;
}

interface NominationSectionNavProps {
  sections: NominationSection[];
  activeSection: string;
  scrollProgress?: number;
  onSectionClick?: (sectionId: string) => void;
  onShare?: () => void;
  isFavorited?: boolean;
  onFavoriteClick?: () => void;
  favoriteLoading?: boolean;
  backHref?: string;
  notifyMe?: boolean;
  onToggleNotify?: () => void;
  /** BLD-2138: when set, renders a lightning-bolt boost button next to the bell. */
  onBoost?: () => void;
  /** This viewer has boosted this nomination: the bolt renders solid, like a favorited star. */
  hasBoosted?: boolean;
  /**
   * AR-6: when set, renders the pledge coin in the right cluster, matching the prototype's own
   * nav (`prototypes/pledge/components/PotSectionNav.tsx`) where pledge sits before boost.
   * Undefined when the show is not taking pledges or the takeover is unreachable, so this icon
   * can never open a journey with no pledge step in it.
   */
  onPledge?: () => void;
  adminEdit?: React.ReactNode;
}

export function NominationSectionNav({ sections, activeSection, onSectionClick, onShare, isFavorited: isFavoritedProp, onFavoriteClick, favoriteLoading = false, backHref, notifyMe, onToggleNotify, onBoost, hasBoosted = false, onPledge, adminEdit }: NominationSectionNavProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isFavorited = isFavoritedProp ?? false;
  /* The pledge coin follows the one pledging-UI answer, not just the caller's handler. */
  const pledgingUi = usePledgingUiEnabled();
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

  const handleNotify = () => {
    onToggleNotify?.();
    if (!notifyMe) {
      toast.success("You'll be notified when this episode goes live!");
    } else {
      toast.info("Notifications turned off");
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
    <div className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-0 z-30 bg-white dark:bg-[#0d0718] max-md:border-t max-md:border-[#342249]/10 max-md:dark:border-dld-violet/10 md:border-b md:border-[#342249]/10 md:dark:border-dld-violet/10">
      <div className="max-w-[1440px] mx-auto px-6 md:px-10 pb-[env(safe-area-inset-bottom)] md:pb-0">
        <div className="flex items-center gap-1 py-2">
          {/* Back — pinned left, only if backHref provided */}
          {backHref && (
            <>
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
            </>
          )}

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

          {/* Right actions — pinned right */}
          <div className="shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1" />

          {/* AR-6: Pledge — the coin, before boost, as the prototype's nav has it. */}
          {pledgingUi && onPledge && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onPledge}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label={RAIL_COPY.pledgeLabel}
                >
                  <HandHeart className="w-[18px] h-[18px]" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{RAIL_COPY.pledgeLabel}</TooltipContent>
            </Tooltip>
          )}

          {/* Boost — lightning bolt. Only rendered when the show takes boosts; opens the
              boost takeover for every viewer (t123). Sky ink: blue is boost everywhere. */}
          {onBoost && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onBoost}
                  className="shrink-0 p-1.5 rounded-lg text-[#215D86] hover:text-[#0369a1] hover:bg-[rgba(56,189,248,0.12)] dark:text-[#8FCDF0] dark:hover:text-[#bae6fd] transition-colors"
                  aria-label="Boost this nomination"
                >
                  {/* Outline until THIS viewer has boosted: a solid bolt read as "already
                      boosted" to everyone, the same way a filled star means favorited. */}
                  <Zap className="w-4 h-4" fill={hasBoosted ? "currentColor" : "none"} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{hasBoosted ? "You boosted this. Boost again" : "Boost"}</TooltipContent>
            </Tooltip>
          )}

          {/* Notify — only if handler provided */}
          {onToggleNotify && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleNotify}
                  className={`shrink-0 p-1.5 rounded-lg transition-colors ${
                    notifyMe
                      ? "text-dld-violet bg-dld-violet/10 dark:bg-dld-violet/20"
                      : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                  }`}
                  aria-label="Notify me"
                >
                  <Bell className="w-4 h-4" fill={notifyMe ? "currentColor" : "none"} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{notifyMe ? "Turn off notifications" : "Notify me when live"}</TooltipContent>
            </Tooltip>
          )}

          {onFavoriteClick && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onFavoriteClick}
                  disabled={favoriteLoading}
                  className={`shrink-0 p-1.5 rounded-lg transition-colors disabled:opacity-50 ${
                    isFavorited ? "text-dld-goldInk" : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                  }`}
                  aria-label="Favorite"
                >
                  <Star className="w-4 h-4" fill={isFavorited ? "currentColor" : "none"} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{isFavorited ? "Unfavorite nomination" : "Favorite nomination"}</TooltipContent>
            </Tooltip>
          )}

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
              <TooltipContent side="bottom">Share</TooltipContent>
            </Tooltip>
          )}

          {/* No tooltip here on purpose. The admin button renders its own
              dropdown + full-screen modals into this subtree; wrapping it in a
              hover Tooltip leaked "Admin tools" over the open modal (events
              bubble through the React tree across the portal). The pencil icon is
              self-explanatory, so we drop the tooltip rather than fight the leak. */}
          {adminEdit && <span className="inline-flex">{adminEdit}</span>}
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
