"use client";

import React from "react";
import { ChevronUp, ArrowRight, Sparkles } from "lucide-react";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastsCount } from "@/hooks/usePodcastsCount";
import { useProfilesCount } from "@/hooks/useProfilesCount";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { useTopics } from "@/hooks/useTopics";
import { formatCompactNumber } from "@/utils/utils";
import { generateTrendingNarrative } from "./helpers";

interface ExploreHeroProps {
  onSuggestGuest: () => void;
  onScrollToBrowse: () => void;
}

export function ExploreHero({ onSuggestGuest, onScrollToBrowse }: ExploreHeroProps) {
  const { count: weeklyVotes } = usePodcastNominationVotesCount({ days: 7 });
  const { count: totalPodcasts } = usePodcastsCount();
  const { count: totalFans } = useProfilesCount();
  const { nominations: topNominees } = useHottestNominees({ limit: 1, sortBy: "trending" });
  const { topics: topTopics } = useTopics({ sort: "trending", limit: 1 });

  const topNominee = topNominees[0] || null;
  const topTopic = topTopics[0] || null;
  const narrative = generateTrendingNarrative(topNominee, topTopic);

  return (
    <div className="relative py-16 sm:py-20 lg:py-24 overflow-hidden">
      {/* Background gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-dld-violet/[0.08] via-transparent to-transparent pointer-events-none" />

      {/* Decorative radial orb */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{
          background: "radial-gradient(circle, rgba(130,107,255,0.06) 0%, transparent 70%)",
        }}
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        {/* Headline */}
        <h1 className="font-author text-4xl sm:text-5xl lg:text-6xl font-bold text-gray-900 dark:text-white leading-[1.1] tracking-tight">
          Shape the conversations
          <br />
          <span className="animate-gradient-text">that matter</span>
        </h1>

        {/* Live stats subtitle */}
        <div className="mt-5 sm:mt-6 flex items-center justify-center gap-2 flex-wrap text-sm sm:text-base text-gray-600 dark:text-gray-400">
          {/* Pulsing live dot */}
          <span className="relative flex h-2 w-2 flex-shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>

          <span>
            <span className="font-author font-bold text-gray-900 dark:text-white">
              {formatCompactNumber(totalFans)}
            </span>
            {" fans shaped "}
            <span className="font-author font-bold text-gray-900 dark:text-white">
              {formatCompactNumber(totalPodcasts)}
            </span>
            {" podcasts this week "}
            <span className="text-gray-400 dark:text-gray-600 mx-1">&mdash;</span>
            <span className="font-author font-bold text-gray-900 dark:text-white">
              {formatCompactNumber(weeklyVotes)}
            </span>
            {" new votes"}
          </span>
        </div>

        {/* Trending narrative */}
        {narrative && (
          <div className="mt-4 max-w-2xl mx-auto">
            <div className="rounded-lg bg-white/80 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 px-4 py-2.5">
              <div className="flex items-start justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-dld-violet flex-shrink-0 mt-0.5" />
                <p className="text-sm italic text-gray-500 dark:text-gray-400 leading-relaxed">
                  {narrative}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* CTA buttons */}
        <div className="mt-8 sm:mt-10 flex items-center justify-center gap-3 sm:gap-4">
          <button
            onClick={onSuggestGuest}
            className="gradient-btn px-6 py-3 rounded-xl bg-dld-violet text-white text-sm sm:text-base font-medium font-author flex items-center gap-2 transition-all duration-200 hover:brightness-110 active:scale-[0.98] shadow-md shadow-dld-violet/20"
          >
            <ChevronUp className="w-4 h-4" />
            Nominate a Guest
          </button>
          <button
            onClick={onScrollToBrowse}
            className="px-6 py-3 rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-700 dark:text-gray-300 text-sm sm:text-base font-medium flex items-center gap-2 transition-all duration-200 hover:bg-gray-50 dark:hover:bg-dld-white/[0.08] hover:border-gray-300 dark:hover:border-dld-white/20 active:scale-[0.98]"
          >
            Explore Podcasts
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
