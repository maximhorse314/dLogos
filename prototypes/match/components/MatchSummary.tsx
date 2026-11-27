"use client";

import React from "react";
import Link from "next/link";
import { Compass, Share2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { GoldRingAvatar } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatUsd } from "./deckLogic";
import type { MatchDecision, MatchItem, MatchTally } from "./types";

interface MatchSummaryProps {
  tally: MatchTally;
  decisions: MatchDecision[];
  deck: MatchItem[];
  size: number;
  /** Cards left in the deck beyond the current run. */
  remaining: number;
  onExtend: () => void;
}

const ACTION_LABEL: Record<MatchDecision["action"], string> = {
  vote: "Vote",
  allIn: "All in",
  save: "Saved for later",
  skip: "Passed",
};

export function MatchSummary({
  tally,
  decisions,
  deck,
  size,
  remaining,
  onExtend,
}: MatchSummaryProps) {
  // Renders only after the deck is cleared — i.e. client-side — so a live date
  // can't drift between the server and client paint.
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric" });

  const kept = decisions.filter((d) => d.action !== "skip");
  const rows = kept
    .map((decision) => ({ decision, item: deck.find((i) => i.id === decision.itemId) }))
    .filter((r): r is { decision: MatchDecision; item: MatchItem } => Boolean(r.item))
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-2xl py-10 text-center">
      <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-400 dark:text-gray-600">
        Deck cleared · {today}
      </span>
      <h2 className="font-author mt-3 text-4xl font-bold tracking-tight text-gray-900 dark:text-white">
        That&rsquo;s your {size}. <span className="italic text-dld-gold2">Booked it.</span>
      </h2>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-gray-600 dark:text-gray-400">
        {tally.voted > 0
          ? `You moved ${tally.voted} ${tally.voted === 1 ? "room" : "rooms"} today${
              tally.pledgedUsd > 0 ? ` and put ${formatUsd(tally.pledgedUsd)} behind them` : ""
            }. Hosts see the delta by tomorrow morning.`
          : "Nothing landed today — that's fine. Tomorrow's ten will be tuned to what you skipped."}
      </p>

      <div className="mt-8 grid grid-cols-4 gap-3">
        {[
          { value: String(tally.voted), label: "Voted", tone: "text-gray-900 dark:text-white" },
          { value: formatUsd(tally.pledgedUsd), label: "Pledged", tone: "text-dld-gold2" },
          { value: String(tally.saved), label: "Saved", tone: "text-teal-500" },
          { value: String(tally.passed), label: "Passed", tone: "text-gray-400 dark:text-gray-600" },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-gray-200 py-4 dark:border-dld-white/10"
          >
            <div className={`text-xl font-bold tabular-nums ${stat.tone}`}>{stat.value}</div>
            <div className="mt-0.5 text-[10px] uppercase tracking-[0.1em] text-gray-400 dark:text-gray-600">
              {stat.label}
            </div>
          </div>
        ))}
      </div>

      {rows.length > 0 && (
        <ul className="mt-6 flex flex-col divide-y divide-gray-200 text-left dark:divide-dld-white/10">
          {rows.map(({ decision, item }) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <GoldRingAvatar
                name={item.speaker.name}
                imageUrl={imageUrlOr(item.speaker.imageUrl)}
                size="sm"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-900 dark:text-white">
                  {item.speaker.name} × {item.show.name}
                </span>
                <span className="block text-[11px] text-gray-500 dark:text-gray-500">
                  {ACTION_LABEL[decision.action]}
                  {decision.pledgedUsd > 0 && ` · $${decision.pledgedUsd} pledged`}
                  {decision.commented && " · commented"}
                  {decision.rallied && " · rallied"}
                </span>
              </span>
              {item.href && (
                <Link
                  href={item.href}
                  className="shrink-0 text-[11px] font-medium text-dld-violet hover:underline dark:text-violet-300"
                >
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 rounded-xl border border-gray-200 p-6 dark:border-dld-white/10">
        <h3 className="flex items-center justify-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          <Share2 className="h-4 w-4 text-dld-violet" aria-hidden />
          Make today&rsquo;s picks count twice
        </h3>
        <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          One share moves a room further than ten votes.{" "}
          {tally.voted > 0 ? `${tally.voted} rooms, one link.` : "Come back tomorrow for a fresh ten."}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          {remaining > 0 ? (
            <Button variant="primary" size="sm" onClick={onExtend} className="text-sm font-semibold">
              Keep swiping — {remaining} more
            </Button>
          ) : (
            <Button asChild variant="primary" size="sm" className="text-sm font-semibold">
              <Link href="/">
                <Compass className="h-4 w-4" aria-hidden />
                Browse every room
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
