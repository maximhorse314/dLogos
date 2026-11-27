"use client";

import React from "react";
import { ArrowRight, HandCoins, Heart, Mic, Zap } from "lucide-react";
import { boostImpressions, formatCount, formatUsd } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface MoneyFlowStripProps {
  studio: StudioState;
  onLearnMore: () => void;
}

/**
 * The one diagram this tab exists for. Hosts read "boosts" and "pledges" as
 * the same thing, and then cannot explain either to their audience.
 *
 * So the strip is built around the single difference that matters: a boost is
 * charged today and buys attention, a pledge is charged only if the episode
 * happens and ends up with a cause. The boost branch visibly LEAVES the flow
 * rather than joining the cause path, because that is exactly the confusion.
 */
export function MoneyFlowStrip({ studio, onLearnMore }: MoneyFlowStripProps) {
  const { pledges } = studio.data;
  const reached = boostImpressions(pledges.chargedCents);

  const arrow = (
    <ArrowRight
      aria-hidden
      className="h-4 w-4 flex-shrink-0 rotate-90 self-center text-gray-300 dark:text-gray-600 lg:rotate-0"
    />
  );

  const node = "rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900";

  return (
    <section
      data-money-flow
      className="rounded-2xl border border-gray-200 bg-gray-50/70 p-5 dark:border-white/10 dark:bg-white/[0.02]"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">How the money moves</span>
          <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
            Two things fans can do with money, and they do different jobs
          </h3>
          <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">
            One is charged today and spent on reach. The other is charged only if the episode happens.
          </p>
        </div>
        <button
          type="button"
          data-money-learn-more
          onClick={onLearnMore}
          className="text-sm font-medium text-dld-violet hover:underline"
        >
          Learn more
        </button>
      </div>

      <div className="mt-5 flex flex-col gap-2 lg:flex-row lg:items-stretch">
        <div className={`${node} lg:w-[190px]`}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20">
            <Heart className="h-4 w-4" />
          </span>
          <div className="font-author mt-3 font-semibold text-gray-900 dark:text-white">A fan votes</div>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            For a guest they want to hear on this show. Free, and it is the only step everyone takes.
          </p>
        </div>

        {arrow}

        <div className="flex flex-col gap-2 lg:flex-1">
          <div
            data-flow-pledge
            className={`${node} border-l-4 border-l-[#947845] dark:border-l-[#FFCC5F]`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#947845]/10 text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                <HandCoins className="h-4 w-4" />
              </span>
              <span className="font-author font-semibold text-gray-900 dark:text-white">They pledge</span>
              <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {formatUsd(pledges.committedCents)} committed
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              Pledged to one guest request. Charged only if that episode happens. Nothing is taken today.
            </p>
          </div>

          <div data-flow-boost className={`${node} border-l-4 border-l-sky-500`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                <Zap className="h-4 w-4" />
              </span>
              <span className="font-author font-semibold text-gray-900 dark:text-white">Or they boost</span>
              <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {formatUsd(pledges.chargedCents)} charged
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              Charged today and spent on reach: placement on dLogos and in the newsletter. It stops here. A boost
              is never distributed to a cause.
            </p>
            <p className="font-mono mt-2 text-[11px] tabular-nums text-sky-700 dark:text-sky-300">
              {formatCount(reached)} people reached so far
            </p>
          </div>
        </div>

        {arrow}

        <div className={`${node} lg:w-[190px]`}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Mic className="h-4 w-4" />
          </span>
          <div className="font-author mt-3 font-semibold text-gray-900 dark:text-white">The episode happens</div>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Pledges for that request are charged. dLogos takes 5%, listed separately on every receipt.
          </p>
        </div>

        {arrow}

        <div className={`${node} lg:w-[190px]`}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#947845]/10 text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
            <Heart className="h-4 w-4" />
          </span>
          <div className="font-author mt-3 font-semibold text-gray-900 dark:text-white">Distributed to your causes</div>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            <span className="font-semibold tabular-nums text-gray-700 dark:text-gray-200">
              {formatUsd(pledges.releasedCents)}
            </span>{" "}
            to date. The show earns nothing from pledges.
          </p>
        </div>
      </div>
    </section>
  );
}
