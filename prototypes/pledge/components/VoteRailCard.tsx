"use client";

import React, { useState } from "react";
import { Check, Info, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { CountUpNumber } from "./CountUpNumber";

interface VoteRailCardProps {
  votesCount: number;
  hasVoted: boolean;
  onVote: () => void;
}

/** Same next-goal ladder feel as the live card's "Next goal: 1.4K". */
function nextGoal(votes: number): number {
  const goals = [100, 250, 500, 1000, 1400, 2000, 5000, 10000];
  return goals.find((g) => g > votes) ?? Math.ceil(votes / 5000) * 5000 + 5000;
}

function formatGoal(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n);
}

/**
 * The real page's sign-form, faithfully: big verified-votes count, violet
 * progress bar with "Next goal", first/last/email fields, the display-name
 * checkbox, the ✨ Vote button, and the OR + sign-with-X/Google pair.
 * All mock — the form accepts anything, sign-with buttons toast.
 */
export function VoteRailCard({ votesCount, hasVoted, onVote }: VoteRailCardProps) {
  const goal = nextGoal(votesCount);
  const pct = Math.min(100, Math.round((votesCount / goal) * 100));
  const [displayPublicly, setDisplayPublicly] = useState(true);

  const inputClass =
    "font-dm-sans w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-dld-violet dark:border-white/15 dark:bg-white/[0.04] dark:text-white";

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-xl dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="text-center">
        <CountUpNumber
          value={votesCount}
          className="font-author text-6xl font-black tabular-nums tracking-tight text-gray-900 dark:text-white"
        />
        <div className="font-dm-sans mt-1 flex items-center justify-center gap-1 text-sm font-semibold text-gray-700 dark:text-gray-300">
          Verified Votes <Info className="h-3.5 w-3.5 text-gray-400" />
        </div>
      </div>

      <div className="mt-4">
        <div className="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-dld-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/70 transition-all duration-700"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="font-dm-sans mt-1 text-right text-xs text-gray-500">Next goal: {formatGoal(goal)}</div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="font-dm-sans mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
            First name
          </label>
          <input className={inputClass} aria-label="First name" />
        </div>
        <div>
          <label className="font-dm-sans mb-1 block text-xs font-semibold text-gray-700 dark:text-gray-300">
            Last name
          </label>
          <input className={inputClass} aria-label="Last name" />
        </div>
      </div>
      <div className="mt-3">
        <label className="font-dm-sans mb-1 flex items-center gap-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
          Email <Info className="h-3 w-3 text-gray-400" />
        </label>
        <input className={inputClass} type="email" aria-label="Email" />
      </div>

      <label className="font-dm-sans mt-3 flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
        <input
          type="checkbox"
          checked={displayPublicly}
          onChange={(e) => setDisplayPublicly(e.target.checked)}
          className="h-4 w-4 accent-dld-violet"
        />
        Display my name publicly
      </label>

      <Button size="lg" className="mt-4 w-full" onClick={onVote} disabled={hasVoted}>
        {hasVoted ? (
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4" /> Voted
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <Wand2 className="h-4 w-4" /> Vote
          </span>
        )}
      </Button>

      <div className="font-dm-sans my-3 flex items-center gap-3 text-xs text-gray-400">
        <span className="h-px flex-1 bg-gray-200 dark:bg-white/10" />
        OR
        <span className="h-px flex-1 bg-gray-200 dark:bg-white/10" />
      </div>

      <button
        type="button"
        onClick={() => toast("Sign-in flows aren't wired in this prototype.")}
        className="font-dm-sans w-full rounded-lg border border-gray-200 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 dark:border-white/15 dark:text-white dark:hover:bg-white/[0.04]"
      >
        Sign petition with 𝕏
      </button>
      <button
        type="button"
        onClick={() => toast("Sign-in flows aren't wired in this prototype.")}
        className="font-dm-sans mt-2 w-full rounded-lg border border-gray-200 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 dark:border-white/15 dark:text-white dark:hover:bg-white/[0.04]"
      >
        Sign petition with Google
      </button>
    </div>
  );
}
