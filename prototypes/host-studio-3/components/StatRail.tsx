"use client";

import React from "react";
import { StatCard } from "./StatCard";
import { formatCount, formatUsd } from "./studioLogic";
import type { PeriodStats } from "./types";

interface StatRailProps {
  stats: PeriodStats;
  periodWord: string;
}

/**
 * Eight stats on one swipeable rail. Scroll-snap rather than a grid: at four
 * columns the extra four would either wrap into a second row (burying them) or
 * shrink every number past reading size. The rail keeps one consistent card
 * size and lets the surface be longer than the screen.
 *
 * The overflow lives on THIS element, so the page itself never scrolls
 * sideways.
 */
export function StatRail({ stats, periodWord }: StatRailProps) {
  const cards: Array<{ label: string; value: string; delta: number; deltaLabel: string; note?: string }> = [
    { label: "Votes", value: formatCount(stats.votes), delta: stats.votesDelta, deltaLabel: periodWord },
    { label: "New fans", value: formatCount(stats.newFans), delta: stats.newFansDelta, deltaLabel: periodWord },
    { label: "Page views", value: formatCount(stats.pageViews), delta: stats.pageViewsDelta, deltaLabel: periodWord },
    {
      label: "Pledged",
      value: formatUsd(stats.pledgedCents),
      delta: Math.round(stats.pledgedCentsDelta / 100),
      deltaLabel: `dollars ${periodWord}`,
      note: "Pledged by fans. Charged only if the episode happens.",
    },
    { label: "Shares", value: formatCount(stats.shares), delta: stats.sharesDelta, deltaLabel: periodWord },
    { label: "Topics filed", value: formatCount(stats.topicsFiled), delta: stats.topicsFiledDelta, deltaLabel: periodWord },
    {
      label: "Transcripts",
      value: formatCount(stats.transcripts),
      delta: stats.transcriptsDelta,
      deltaLabel: periodWord,
      note: "Episodes with a transcript and AI breakdown.",
    },
    {
      label: "Sponsor intros",
      value: formatCount(stats.sponsorIntros),
      delta: stats.sponsorIntrosDelta,
      deltaLabel: periodWord,
      note: "Introductions made through the dLogos sponsor network.",
    },
  ];

  return (
    <div className="relative">
      {/* One hairline grid, not eight boxes — the mock's stat treatment. The
          rail keeps v2's behaviour (eight stats, scroll-snap, no page-level
          sideways scroll); only the skin is v3's. */}
      <div
        data-stat-rail
        className="hs3-kpis flex snap-x snap-mandatory overflow-x-auto [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
        role="group"
        aria-label="Show statistics"
      >
        {cards.map((c) => (
          <div key={c.label} data-stat-card={c.label} className="w-[248px] flex-shrink-0 snap-start">
            <StatCard {...c} />
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-[11px] text-gray-400 dark:text-gray-500">Swipe for four more.</p>
    </div>
  );
}
