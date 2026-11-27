"use client";

import React from "react";
import { Check, Wand2 } from "lucide-react";
import { formatUsd } from "./potLogic";
import type { PotState } from "./usePot";

interface PotBottomBarProps {
  pot: PotState;
  votesCount: number;
  hasVoted: boolean;
  onVote: () => void;
  onOpenPledge: () => void;
}

/**
 * Mobile bar riding directly above the fixed-bottom SectionNav (~44px),
 * mirroring the real page's floating vote pill — but arc-aware: before
 * you've voted it asks for your voice; once you have, it escalates to the
 * pledge. The activist's next move is always the one on screen.
 */
export function PotBottomBar({ pot, votesCount, hasVoted, onVote, onOpenPledge }: PotBottomBarProps) {
  const isEmpty = pot.backers.length === 0;

  return (
    <div className="fixed inset-x-0 bottom-[calc(2.75rem+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-gray-200 bg-white px-3 py-3 dark:border-dld-white/10 dark:bg-[#090909] md:hidden">
      {!hasVoted ? (
        <button
          type="button"
          onClick={onVote}
          className="gradient-btn font-author relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-lg bg-dld-violet py-3 text-sm font-bold text-white active:scale-95"
        >
          <Wand2 className="h-4 w-4" aria-hidden />
          Add your voice · {votesCount.toLocaleString("en-US")}
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpenPledge}
          className="font-author flex flex-1 items-center justify-center gap-2 rounded-lg bg-dld-black py-3 text-sm font-bold text-dld-gold2 ring-2 ring-dld-gold3 active:scale-95"
        >
          <Check className="h-4 w-4" aria-hidden />
          {isEmpty
            ? "Voted. Make the founding pledge"
            : pot.myReceipt
              ? `Pledge more · ${formatUsd(pot.totalCents, { compact: true })} pledged`
              : "Voted. Now add your pledge"}
        </button>
      )}
    </div>
  );
}
