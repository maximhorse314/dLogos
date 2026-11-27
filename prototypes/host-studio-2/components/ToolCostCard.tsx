"use client";

import React from "react";
import { Scissors } from "lucide-react";
import {
  averageRuntimeMinutes, engagementBreakdown, formatCount, formatUsd, TIER_DISCOUNT_PCT,
  totalRuntimeMinutes, transcriptionQuote, TRANSCRIPTION_RATE_PER_HOUR_CENTS,
} from "./studioLogic";
import type { StudioState } from "./useStudio";

interface ToolCostCardProps {
  studio: StudioState;
}

/** 751 → "12h 31m". Display only; every figure it dresses is derived. */
function formatRuntime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

/**
 * What the tools cost, and what the audience takes off that price.
 *
 * Cost is a function of runtime and the discount is a function of how far the
 * audience has moved, both read off the same numbers the rest of the studio
 * shows, so this card cannot quote a figure Overview disagrees with.
 *
 * It lives on Settings rather than on Episodes: a price list is something a
 * host looks up once, not something they should have to scroll past every time
 * they want to feature an episode.
 */
export function ToolCostCard({ studio }: ToolCostCardProps) {
  const episodes = studio.episodes;

  const window90 = studio.data.stats["90d"];
  const engagement = engagementBreakdown({
    votes: window90.votes,
    topics: window90.topicsFiled,
    pledges: studio.data.pledges.backers,
    shares: window90.shares,
    fans: studio.data.totalFans,
  });
  const tier = engagement.tier;
  const discountPct = TIER_DISCOUNT_PCT[tier.id];
  const nextTier = engagement.next;
  const nextGainPct = nextTier ? TIER_DISCOUNT_PCT[nextTier.id] - discountPct : 0;
  const totalMinutes = totalRuntimeMinutes(episodes);
  const avgMinutes = averageRuntimeMinutes(episodes);
  const runQuote = transcriptionQuote(totalMinutes, discountPct);
  const oneQuote = transcriptionQuote(avgMinutes, discountPct);

  return (
    <section
      data-incentive-card
      data-incentive-tier={tier.id}
      className="rounded-xl border border-gray-200 bg-gray-50/70 p-5 dark:border-white/10 dark:bg-white/[0.02]"
    >
      <div className="flex items-center gap-2">
        <Scissors aria-hidden className="h-4 w-4 text-dld-violet" />
        <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          What the tools cost you
        </h3>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-600 dark:text-gray-300">
        Transcription is priced by runtime, at {formatUsd(TRANSCRIPTION_RATE_PER_HOUR_CENTS)} an audio hour. The
        more your audience shapes the show, the less you pay for it.
      </p>

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          {
            k: "runtime",
            label: `${formatCount(episodes.length)} episodes loaded`,
            value: formatRuntime(totalMinutes),
            note: `${formatRuntime(avgMinutes)} on average`,
          },
          {
            k: "list",
            label: "At list price",
            value: formatUsd(runQuote.listCents),
            note: `${formatUsd(oneQuote.listCents)} for one episode`,
          },
          {
            k: "pay",
            label: `Your price, ${tier.label}`,
            value: formatUsd(runQuote.payCents),
            note: `${discountPct}% off, ${formatUsd(runQuote.discountCents)} saved`,
          },
        ].map((s) => (
          <div
            key={s.k}
            data-incentive-stat={s.k}
            className="rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-gray-900"
          >
            <dt className="text-[11px] uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              {s.label}
            </dt>
            <dd className="font-author mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-white">
              {s.value}
            </dd>
            <dd className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{s.note}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Your discount follows the engagement tier on your Overview.{" "}
        {nextTier ? (
          <>
            {engagement.pointsToNext} more points reaches {nextTier.label}, which takes another {nextGainPct}%
            off.
          </>
        ) : (
          <>You are at the top tier, so this is the lowest price the platform offers.</>
        )}{" "}
        Demo pricing.
      </p>
    </section>
  );
}
