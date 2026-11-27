"use client";

import React from "react";
import { Flame } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { averageCampaignPageViews, formatCount, reachGuestPicks } from "./studioLogic";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface ReachGuestsCardProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/** How many names a host can actually weigh at once. */
const PICKS = 4;

/**
 * Who is worth a campaign, for a show whose overnight activity is thin.
 *
 * A smaller show gains more from the right name than from a feed of what
 * happened while it slept, so this takes the lead slot on Overview in
 * smaller-show mode. The figures are the same ones the Guests and Amplify tabs
 * show: our heat score, platform-wide demand where it exists, and what a
 * campaign on THIS show has actually drawn, averaged off the real campaign
 * rows rather than promised.
 */
export function ReachGuestsCard({ studio, onNavigate }: ReachGuestsCardProps) {
  const picks = reachGuestPicks(studio.data.suggestedGuests, studio.data.hotGuests, PICKS);
  const avgViews = averageCampaignPageViews(studio.data.campaigns);

  return (
    <section
      data-reach-guests
      className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
    >
      <div className="border-b border-gray-100 px-5 py-4 dark:border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
            Names worth a campaign
          </h3>
          <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          Your campaigns draw {formatCount(avgViews)} page views each on average. One of these is worth more to
          a show your size than a week of votes on a name already booked.
        </p>
      </div>

      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {picks.map((p) => {
          const onBoard = studio.guests.some((g) => g.name.toLowerCase() === p.name.toLowerCase());
          return (
            <li key={p.id} data-reach-pick={p.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{p.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                      <Flame className="h-3 w-3" /> {p.heat}
                      <span className="opacity-70">+{p.heatMove}</span>
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{p.reason}</p>
                  {p.platformVotes !== null && (
                    <p className="font-mono mt-1 text-[11px] tabular-nums text-gray-400 dark:text-gray-500">
                      {formatCount(p.platformVotes)} votes for them across dLogos, none on your board
                    </p>
                  )}
                </div>

                {onBoard ? (
                  <span
                    data-reach-open={p.id}
                    className="flex-shrink-0 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    On your board
                  </span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-shrink-0"
                    data-reach-start={p.id}
                    onClick={() => studio.startNomination(p.name, p.reason)}
                  >
                    Open a request
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="border-t border-gray-100 px-5 py-3 dark:border-white/5">
        <button
          type="button"
          data-reach-goto-amplify
          onClick={() => onNavigate("amplify")}
          className="text-xs font-medium text-dld-violet hover:underline"
        >
          See what the rest of dLogos is asking for →
        </button>
      </div>
    </section>
  );
}
