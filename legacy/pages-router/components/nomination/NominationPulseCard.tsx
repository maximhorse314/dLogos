"use client";

import React from "react";
import { V3ActivityFeed } from "@/components/podcast/v3/V3ActivityFeed";
import type { V3Activity } from "@/components/podcast/v3/types";
import { formatNumber } from "@/utils/utils";

interface NominationPulseCardProps {
  topicsCount: number;
  topicsVotes: number;
  questionsCount: number;
  questionsVotes: number;
  sharesCount: number;
  pageViewsCount: number;
  activities: V3Activity[];
  activitySpeed?: number;
  className?: string;
}

export function NominationPulseCard({
  topicsCount,
  topicsVotes,
  questionsCount,
  questionsVotes,
  sharesCount,
  pageViewsCount,
  activities,
  activitySpeed,
  className,
}: NominationPulseCardProps) {
  return (
    <div className={className ?? "bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none overflow-hidden"}>
      {/* Stats Row */}
      <div className="grid grid-cols-4 divide-x divide-gray-100 dark:divide-dld-white/5">
        <StatCell
          label="Topics"
          value={topicsCount}
          sub={topicsVotes >= 10 ? `${formatNumber(topicsVotes)} votes` : undefined}
        />
        <StatCell
          label="Questions"
          value={questionsCount}
          sub={questionsVotes >= 10 ? `${formatNumber(questionsVotes)} votes` : undefined}
        />
        <StatCell label="Shares" value={formatNumber(sharesCount)} />
        <StatCell label="Views" value={formatNumber(pageViewsCount)} />
      </div>

      {/* Activity ticker — only when there's data */}
      {activities.length > 0 && (
        <>
          <div className="h-px bg-gray-100 dark:bg-dld-white/[0.06]" />
          <div className="py-2">
            <V3ActivityFeed activities={activities} speed={activitySpeed} disablePopover hideVoteTarget hideFades />
          </div>
        </>
      )}
    </div>
  );
}

// ─── StatCell ────────────────────────────────────────────────────────────────

function StatCell({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="px-3 sm:px-5 py-4 text-center">
      <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">{value}</p>
      <p className="text-[10px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">{label}</p>
      {sub && (
        <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">{sub}</p>
      )}
    </div>
  );
}
