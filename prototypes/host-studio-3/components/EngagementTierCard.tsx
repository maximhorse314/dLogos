"use client";

import React from "react";
import { engagementBreakdown, ENGAGEMENT_TIERS, formatCount } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface EngagementTierCardProps {
  studio: StudioState;
}

/**
 * How far this audience has moved from listening to co-creating.
 *
 * Measured on the 90-day window against the whole fan base. Pledges use the
 * backer count, which is a like-for-like 90-day figure here: every committed
 * dollar in this dataset landed inside that window, so every backer pledged
 * inside it too.
 *
 * The weights are ours, not a fitted model, which is why the card says so
 * rather than implying a measurement it cannot support.
 */
export function EngagementTierCard({ studio }: EngagementTierCardProps) {
  const window90 = studio.data.stats["90d"];
  const b = engagementBreakdown({
    votes: window90.votes,
    topics: window90.topicsFiled,
    pledges: studio.data.pledges.backers,
    shares: window90.shares,
    fans: studio.data.totalFans,
  });

  return (
    <section
      data-engagement-tier={b.tier.id}
      data-engagement-score={b.score}
      className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          Audience engagement
        </h3>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
          Last 90 days
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-4">
        <div>
          <div className="font-author text-[32px] font-semibold leading-none tracking-[-0.02em] text-gray-900 dark:text-white">
            {b.tier.label}
          </div>
          <div className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
            {b.next ? (
              <>
                <span className="font-semibold tabular-nums text-gray-700 dark:text-gray-300">
                  {b.pointsToNext}
                </span>{" "}
                points to {b.next.label}
              </>
            ) : (
              <>Top tier. Your audience shapes the show.</>
            )}
          </div>
        </div>
        <div className="font-author text-[28px] font-semibold tabular-nums text-[#947845] dark:text-[#FFCC5F]">
          {b.score}
          <span className="text-base text-gray-400 dark:text-gray-500">/100</span>
        </div>
      </div>

      {/* Meter with the tier floors marked, so the ladder is visible, not implied. */}
      <div className="relative mt-4">
        <div className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
          <div
            data-engagement-meter
            className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995] transition-all duration-700"
            style={{ width: `${b.score}%` }}
          />
        </div>
        {ENGAGEMENT_TIERS.filter((t) => t.floor > 0).map((t) => (
          <span
            key={t.id}
            aria-hidden
            className="absolute top-0 h-2 w-px bg-white/70 dark:bg-black/50"
            style={{ left: `${t.floor}%` }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between">
        {ENGAGEMENT_TIERS.map((t) => (
          <span
            key={t.id}
            className={`text-[10px] uppercase tracking-[0.12em] ${
              t.id === b.tier.id
                ? "font-semibold text-gray-700 dark:text-gray-200"
                : "text-gray-400 dark:text-gray-600"
            }`}
          >
            {t.label}
          </span>
        ))}
      </div>

      <div className="mt-5 border-t border-gray-100 pt-4 dark:border-white/5">
        <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
          What moves this
        </div>
        <ul className="mt-3 space-y-2">
          {b.parts.map((p) => (
            <li key={p.key} data-engagement-part={p.key} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{p.label}</span>
              <span className="h-1 w-24 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                <span
                  className="block h-full rounded-full bg-dld-violet"
                  style={{ width: `${b.score > 0 ? (p.points / b.score) * 100 : 0}%` }}
                />
              </span>
              <span className="w-16 text-right text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatCount(p.points)} pts
              </span>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
        Illustrative. The tier is a weighted composite of votes, pledges, shares and topics per 100 fans, not a
        measured benchmark.
      </p>
    </section>
  );
}
