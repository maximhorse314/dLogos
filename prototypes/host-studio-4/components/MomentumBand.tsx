"use client";

import React from "react";
import { StatCard } from "./StatCard";
import { formatCount, formatUsd, impressionRows, totalImpressions } from "./studioLogic";
import type { StatPeriod } from "./types";
import type { StudioState } from "./useStudio";

interface MomentumBandProps {
  studio: StudioState;
  /** Opens the impressions breakdown; rendered by the impressions cell itself. */
  impressionsAction: React.ReactNode;
}

const PERIODS: StatPeriod[] = ["7d", "30d", "90d"];
const PERIOD_LABEL: Record<StatPeriod, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days" };

/**
 * The show at a glance: one hairline grid of equal stats on a swipeable rail.
 *
 * Every stat is the same size on purpose. A headline number with a chart
 * beside it answers "how are votes doing"; this answers "how is the show
 * doing", which is the question the top of an Overview is for, and it does
 * not decide on the host's behalf which of nine numbers matters this morning.
 *
 * Scroll-snap rather than a wrapping grid: at four columns the rest would
 * either wrap into a second row (burying them) or shrink every number past
 * reading size. The overflow lives on the rail, so the PAGE never scrolls
 * sideways.
 */
export function MomentumBand({ studio, impressionsAction }: MomentumBandProps) {
  const stats = studio.data.stats[studio.period];
  const periodWord = `vs previous ${PERIOD_LABEL[studio.period]}`;

  // Impressions rides the rail as one more stat. `pages` is the figure we
  // actually measure, so it leads; the wider total is the note under it.
  const impressions = impressionRows(studio.data.pledges.chargedCents, studio.data.socialImpressions, studio.data.campaigns);
  const pagesRow = impressions.find((r) => r.key === "pages");

  const cards: Array<{ label: string; value: string; delta?: number; deltaLabel?: string; note?: string; action?: React.ReactNode }> = [
    { label: "Votes", value: formatCount(stats.votes), delta: stats.votesDelta, deltaLabel: periodWord },
    { label: "New fans", value: formatCount(stats.newFans), delta: stats.newFansDelta, deltaLabel: periodWord },
    { label: "Page views", value: formatCount(stats.pageViews), delta: stats.pageViewsDelta, deltaLabel: periodWord },
    {
      label: "Impressions",
      value: formatCount(pagesRow?.value ?? 0),
      note: `Views of your dLogos pages. ${formatCount(totalImpressions(impressions))} seen everywhere once boosted and tagged posts are counted.`,
      action: impressionsAction,
    },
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
    <section data-momentum-band className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Momentum</span>
          <h3 className="font-author hs4-h-sec mt-2.5 text-gray-900 dark:text-white">
            Your show at a glance
          </h3>
        </div>

        <div className="hs4-glass-2 flex gap-0.5 p-1" role="tablist" aria-label="Date range">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === studio.period}
              data-period={p}
              onClick={() => studio.setPeriod(p)}
              className={`rounded-[10px] px-3.5 py-1.5 text-sm font-medium transition-colors ${
                p === studio.period
                  ? "bg-dld-violet text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <div
          data-stat-rail
          className="hs4-glass flex snap-x snap-mandatory overflow-x-auto [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
          role="group"
          aria-label="Show statistics"
        >
          {cards.map((c) => (
            <div key={c.label} data-stat-card={c.label} className="w-[248px] flex-shrink-0 snap-start">
              <StatCard
                label={c.label}
                value={c.value}
                delta={c.delta}
                deltaLabel={c.deltaLabel}
                note={c.note}
                action={c.action}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
