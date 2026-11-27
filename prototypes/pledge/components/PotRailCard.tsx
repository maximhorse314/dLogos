"use client";

import React from "react";
import { Button } from "@/components/ui/atoms/button/Button";
import { CountUpUsd } from "./CountUpUsd";
import { formatUsd } from "./potLogic";
import type { Beneficiary } from "./types";
import type { PotState } from "./usePot";

interface PotRailCardProps {
  pot: PotState;
  beneficiary: Beneficiary;
  onOpenPledge: () => void;
  /** Momentum mode: pledges lead the rail, so the number goes display-size
      and the vote count rides along as a microline. */
  lead?: boolean;
  votesCount?: number;
}

/**
 * The pot's rail presence — the escalation slot directly under the vote card,
 * where the real page's pledge card will live. Compact twin of the big pot
 * band: number, next rung, CTA. Scrolls with the rail so the pot is in reach
 * from any section.
 */
export function PotRailCard({ pot, beneficiary, onOpenPledge, lead = false, votesCount }: PotRailCardProps) {
  const isEmpty = pot.backers.length === 0;
  const { ladder } = pot;

  return (
    <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-amber-50/70 to-white p-6 shadow-xl dark:border-dld-gold3/25 dark:from-amber-400/[0.08] dark:to-transparent dark:bg-dld-white/[0.02]">
      <div className="text-center">
        <div className="font-dm-sans text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-dld-gold2">
          Pledged
        </div>
        {isEmpty ? (
          <>
            <div className="font-author mt-1 text-3xl font-black text-gray-900 dark:text-white">Unopened</div>
            <p className="font-dm-sans mt-2 text-xs leading-relaxed text-gray-500">
              The founding pledge starts the board. Badge forever.
            </p>
          </>
        ) : (
          <>
            <CountUpUsd
              cents={pot.totalCents}
              className={`font-author mt-1 block bg-gradient-to-r from-amber-700 via-amber-600 to-yellow-700 bg-clip-text font-black tabular-nums tracking-tight text-transparent dark:from-dld-gold1 dark:via-dld-gold2 dark:to-dld-gold3 ${
                lead ? "text-6xl" : "text-4xl"
              }`}
            />
            <p className="font-dm-sans mt-1.5 text-xs leading-relaxed text-gray-500">
              from <span className="font-bold tabular-nums text-gray-700 dark:text-gray-300">{pot.backers.length}</span>{" "}
              backers → {beneficiary.name.split(" ").slice(0, 2).join(" ")}, only if it happens
            </p>
            {lead && typeof votesCount === "number" && (
              <p className="font-dm-sans mt-1 text-xs text-gray-500">
                alongside <span className="font-bold tabular-nums text-gray-700 dark:text-gray-300">{votesCount}</span>{" "}
                verified votes
              </p>
            )}
          </>
        )}
      </div>

      {!isEmpty && ladder.next && (
        <div className="mt-4">
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200/80 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 transition-all duration-700 dark:from-dld-gold1 dark:via-dld-gold2 dark:to-dld-gold3"
              style={{ width: `${ladder.progressPct}%` }}
            />
          </div>
          <div className="font-dm-sans mt-1.5 text-center text-[11px] text-gray-500">
            next rung{" "}
            <span className="font-bold tabular-nums text-gray-700 dark:text-gray-300">
              {formatUsd(ladder.next.thresholdCents, { compact: true })}
            </span>{" "}
            · {ladder.next.name}
          </div>
        </div>
      )}

      <Button size="lg" className="mt-4 w-full" onClick={onOpenPledge}>
        {isEmpty ? "Make the founding pledge" : pot.myReceipt ? "Pledge more" : "Add your pledge"}
      </Button>
      {pot.myReceipt && (
        <p className="font-dm-sans mt-2 text-center text-[11px] font-semibold text-amber-700 dark:text-dld-gold2">
          You&rsquo;re #{pot.myReceipt.rank} on the board
        </p>
      )}
    </div>
  );
}
