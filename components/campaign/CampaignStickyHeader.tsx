"use client";

import React from "react";
import { useSidebar } from "@/contexts/SidebarContext";
import { useAuthState } from "@/hooks/useAuthState";
import { clsx } from "clsx";
import { Share2, PenLine } from "lucide-react";

interface CampaignStickyHeaderProps {
  campaignTitle: string;
  signatureCount: number;
  isVisible: boolean;
  onShareClick?: () => void;
  onSignClick?: () => void;
}

export function CampaignStickyHeader({
  campaignTitle,
  signatureCount,
  isVisible,
  onShareClick,
  onSignClick,
}: CampaignStickyHeaderProps) {
  const { isCollapsed } = useSidebar();
  const { userSignedIn } = useAuthState();

  // AppShell is active when user is signed in (on desktop md+)
  const hasAppShell = userSignedIn;

  // Format supporter count
  const formatCount = (count: number): string => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toLocaleString();
  };

  return (
    <div
      className={clsx(
        // Fixed positioning with transitions
        "fixed left-0 right-0 transition-all duration-300 ease-in-out",
        // Visibility animation
        isVisible
          ? "translate-y-0 opacity-100"
          : "-translate-y-full opacity-0 pointer-events-none",
        // Desktop positioning (md+): below TopNavbar
        // Mobile: at top of viewport
        "top-0 z-50",
        "md:top-14",
        // Sidebar margin on desktop when AppShell is active
        hasAppShell && (isCollapsed ? "md:ml-20" : "md:ml-72")
      )}
    >
      {/* Mobile layout - title + CTA with subtext below */}
      <div className="md:hidden pt-safe-area-inset-top">
        <div className="px-4 py-3 backdrop-blur-xl bg-white/90 dark:bg-gray-950/90 border-b border-gray-200/50 dark:border-gray-800/50">
          <div className="flex items-center justify-between gap-3">
            {/* Title */}
            <span className="font-author text-sm font-semibold text-gray-900 dark:text-white truncate">
              {campaignTitle}
            </span>
            {/* CTA Button */}
            <button
              onClick={onSignClick}
              className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-yellow-400 to-yellow-500 text-gray-900 text-xs font-semibold shadow-sm"
            >
              <PenLine className="w-3 h-3" />
              Sign
            </button>
          </div>
          {/* Subtext below CTA */}
          <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1.5">
            Join {formatCount(signatureCount)} demanding accountability
          </p>
        </div>
      </div>

      {/* Desktop layout - original pill design */}
      <div className="hidden md:block relative pt-3 pb-2">
        {/* Navigation pill content - aligned to left content area */}
        <div className="relative max-w-6xl mx-auto px-4">
          {/* On desktop (lg+), constrain to left 3/5 of the grid */}
          <div className="lg:w-[60%]">
            <div className="flex justify-center lg:justify-start">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full backdrop-blur-3xl bg-white/60 dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.08] shadow-[0_2px_20px_-4px_rgba(0,0,0,0.1),inset_0_0_0_1px_rgba(255,255,255,0.5)] dark:shadow-[0_2px_20px_-4px_rgba(0,0,0,0.4),inset_0_0_0_1px_rgba(255,255,255,0.05)]">
                {/* Campaign title */}
                <span className="font-author text-[13px] font-semibold text-gray-900 dark:text-white tracking-[-0.01em]">
                  {campaignTitle}
                </span>

                {/* Separator dot */}
                <span className="w-1 h-1 rounded-full bg-gray-400 dark:bg-gray-500 flex-shrink-0" />

                {/* Supporter count */}
                <span className="text-[13px] font-medium text-gray-500 dark:text-gray-400 tracking-[-0.01em] whitespace-nowrap">
                  {formatCount(signatureCount)} supporters
                </span>

                {/* Share button */}
                {onShareClick && (
                  <>
                    <span className="w-1 h-1 rounded-full bg-gray-400 dark:bg-gray-500 flex-shrink-0" />
                    <button
                      onClick={onShareClick}
                      className="p-1 -m-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                      aria-label="Share campaign"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
