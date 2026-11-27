"use client";

import React from "react";

export interface TabStat {
  /** Stable probe hook. Also the React key. */
  key: string;
  label: string;
  /** Pre-formatted: the caller owns the locale pin (formatCount/formatUsd). */
  value: string;
}

interface TabStatsProps {
  stats: TabStat[];
}

/**
 * The slim rail that sits at the top right of every list tab.
 *
 * Four tabs each opened with a heading and nothing else, so the first thing a
 * host read was a sentence rather than the size of what they were looking at.
 * This is deliberately NOT the Overview's KPI grid: that block is the page's
 * subject, this is a caption on someone else's. Hence one hairline box, no
 * shadow, no deltas, no period switcher — a number and what it counts.
 *
 * Every value is derived from the rows the tab is about to render, so the rail
 * and the list underneath it cannot disagree.
 */
export function TabStats({ stats }: TabStatsProps) {
  if (stats.length === 0) return null;

  return (
    <div
      data-tab-stats
      className="flex flex-shrink-0 divide-x divide-gray-200 rounded-xl border border-gray-200 dark:divide-white/10 dark:border-white/10"
    >
      {stats.map((s) => (
        <div key={s.key} data-tab-stat={s.key} className="px-4 py-2.5">
          <div className="font-author hs4-big text-[19px] leading-none tabular-nums text-gray-900 dark:text-white">
            {s.value}
          </div>
          <div className="font-mono hs4-k mt-1.5 whitespace-nowrap">{s.label}</div>
        </div>
      ))}
    </div>
  );
}
