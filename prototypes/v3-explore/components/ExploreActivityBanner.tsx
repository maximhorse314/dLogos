"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastsCount } from "@/hooks/usePodcastsCount";
import { useProfilesCount } from "@/hooks/useProfilesCount";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { useTopics } from "@/hooks/useTopics";
import { formatCompactNumber } from "@/utils/utils";
import { generateTrendingNarrative } from "./helpers";

export function ExploreActivityBanner() {
  const { count: weeklyVotes } = usePodcastNominationVotesCount({ days: 7 });
  const { count: totalPodcasts } = usePodcastsCount();
  const { count: totalFans } = useProfilesCount();
  const { nominations: topNominees } = useHottestNominees({ limit: 1, sortBy: "trending" });
  const { topics: topTopics } = useTopics({ sort: "trending", limit: 1 });

  const topNominee = topNominees[0] || null;
  const topTopic = topTopics[0] || null;
  const narrative = generateTrendingNarrative(topNominee, topTopic);

  return (
    <div className="w-full py-3 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        <div className="rounded-xl dark:backdrop-blur-sm bg-white/80 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 px-4 sm:px-6 py-3">
          {/* Stats line */}
          <div className="flex items-center gap-2 flex-wrap text-sm text-gray-600 dark:text-gray-400">
            {/* Pulsing live dot */}
            <span className="relative flex h-2 w-2 flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>

            <span>
              <span className="font-author font-bold text-gray-900 dark:text-white">{formatCompactNumber(totalFans)}</span>
              {" fans"} shaped{" "}
              <span className="font-author font-bold text-gray-900 dark:text-white">{formatCompactNumber(totalPodcasts)}</span>
              {" podcasts"} this week{" "}
              <span className="text-gray-400 dark:text-gray-600 mx-1">—</span>
              <span className="font-author font-bold text-gray-900 dark:text-white">{formatCompactNumber(weeklyVotes)}</span>
              {" new votes"}
            </span>
          </div>

          {/* Narrative line */}
          {narrative && (
            <div className="flex items-start gap-1.5 mt-1.5">
              <Sparkles className="w-3.5 h-3.5 text-dld-violet flex-shrink-0 mt-0.5" />
              <p className="text-sm italic text-gray-500 dark:text-gray-400 leading-relaxed">
                {narrative}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
