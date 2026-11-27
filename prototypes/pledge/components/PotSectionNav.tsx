"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleDollarSign, Share2, Star, Zap } from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";

const NAV_SECTIONS: Array<{ id: string; label: string }> = [
  { id: "context", label: "Context" },
  { id: "pot", label: "Pledges" },
  { id: "voices", label: "Voices" },
  { id: "updates", label: "Updates" },
  { id: "shape", label: "Topics & Questions" },
  { id: "supporters", label: "Supporters" },
];

/**
 * Section nav mirroring NominationSectionNav's exact layout (via the
 * conversation prototype's port): back arrow + hairline, scrollable
 * violet-tint pills, then the gold boost bolt / favorite star / share
 * cluster, with the tab-position progress bar underneath. Fixed to the
 * bottom on mobile, sticky on top from md up — same as the real page.
 */
export function PotSectionNav({ pairingTitle, onOpenPledge }: { pairingTitle: string; onOpenPledge: () => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const tickingRef = useRef(false);
  const [activeSection, setActiveSection] = useState<string>(NAV_SECTIONS[0].id);
  const [barPct, setBarPct] = useState(0);
  const [isFavorited, setIsFavorited] = useState(false);

  const measure = useCallback(() => {
    tickingRef.current = false;
    let current = NAV_SECTIONS[0].id;
    for (const s of NAV_SECTIONS) {
      const el = document.getElementById(s.id);
      if (el && el.getBoundingClientRect().top <= 140) current = s.id;
    }
    setActiveSection(current);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      if (tickingRef.current) return;
      tickingRef.current = true;
      requestAnimationFrame(measure);
    };
    const shell = document.querySelector("[data-app-shell-main]");
    shell?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    measure();
    return () => {
      shell?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, [measure]);

  // Same progress mechanics as the real nav: 0% at the first tab's center,
  // 100% at the last tab's center, tracking the active tab.
  useEffect(() => {
    if (!scrollRef.current) return;
    const container = scrollRef.current;
    const activeBtn = container.querySelector(`[data-section="${activeSection}"]`) as HTMLElement | null;
    if (!activeBtn) return;

    // Only auto-scroll the pill row when it actually overflows (mobile) —
    // Chromium aborts an in-flight smooth page scroll whenever ANY new
    // programmatic scroll starts.
    if (container.scrollWidth > container.clientWidth) {
      const scrollLeft = activeBtn.offsetLeft - container.offsetWidth / 2 + activeBtn.offsetWidth / 2;
      container.scrollTo({ left: scrollLeft, behavior: "smooth" });
    }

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

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleBoost = () => {
    toast.message("Boost is its own flow", {
      description: "Upfront promotion funding, unchanged. Gold is pledges; sky is boost.",
      position: "bottom-right",
      duration: 3000,
    });
  };

  const handleFavorite = () => {
    setIsFavorited((f) => {
      if (!f) toast.success("Added to your favorites");
      else toast.info("Removed from your favorites");
      return !f;
    });
  };

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.message("Link copied", {
        description: `Anyone who clicks it lands on ${pairingTitle}.`,
        position: "bottom-right",
        duration: 3000,
      });
    } catch {
      toast.error("Couldn't copy link", { position: "bottom-right" });
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-0 z-30 bg-white shadow-sm dark:shadow-none dark:bg-[#0d0718] max-md:border-t max-md:border-gray-200 max-md:dark:border-dld-violet/10 md:border-b md:border-gray-200 md:dark:border-dld-violet/10">
        <div className="max-w-[1440px] mx-auto px-6 md:px-10 pb-[env(safe-area-inset-bottom)] md:pb-0">
          <div className="flex items-center gap-1 py-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/podcasts"
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label="Back to Podcasts"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="bottom">Back to Podcasts</TooltipContent>
            </Tooltip>
            <div className="shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1" />

            <div
              ref={scrollRef}
              className="flex-1 flex items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] min-w-0"
            >
              {NAV_SECTIONS.map((section) => (
                <button
                  key={section.id}
                  data-section={section.id}
                  onClick={() => scrollToSection(section.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                    activeSection === section.id
                      ? "bg-dld-violet text-white"
                      : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                  }`}
                >
                  {section.label}
                </button>
              ))}
            </div>

            <div className="shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1" />

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={onOpenPledge}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label="Pledge"
                >
                  <CircleDollarSign className="w-[18px] h-[18px]" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Pledge</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleBoost}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label="Boost this nomination"
                >
                  <Zap className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Boost</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleFavorite}
                  className={`shrink-0 p-1.5 rounded-lg transition-colors ${
                    isFavorited
                      ? "text-dld-gold2"
                      : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
                  }`}
                  aria-label="Favorite"
                >
                  <Star className="w-4 h-4" fill={isFavorited ? "currentColor" : "none"} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{isFavorited ? "Unfavorite nomination" : "Favorite nomination"}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={handleShare}
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors"
                  aria-label="Share"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Share</TooltipContent>
            </Tooltip>
          </div>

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
