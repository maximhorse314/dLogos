"use client";

import React from "react";
import type { MatchDecision } from "./types";

interface MatchHeaderProps {
  /** How many cards have been decided. */
  done: number;
  size: number;
  decisions: MatchDecision[];
}

const WORD_FOR = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** "Today's ten" reads better than "Today's 10" — but only while there's a word for it. */
function runLabel(size: number): string {
  return WORD_FOR[size] ?? String(size);
}

export function MatchHeader({ done, size, decisions }: MatchHeaderProps) {
  return (
    <header className="flex flex-col gap-6 border-b border-gray-200 pb-8 dark:border-dld-white/10 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-dld-gold2">
          Match · tuned to you
        </span>
        <h1 className="font-author mt-3 text-4xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-5xl">
          Today&rsquo;s {runLabel(size)}.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
          A short run of conversations worth fighting for — half live rooms, half pairings nobody has
          opened yet. Swipe fast, go deep on the ones that matter.
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 md:items-end">
        <span className="text-xs text-gray-500 dark:text-gray-500">
          <strong className="text-base font-bold tabular-nums text-gray-900 dark:text-white">{done}</strong>
          {" / "}
          {size}
        </span>
        <div className="flex gap-1" aria-hidden>
          {Array.from({ length: size }, (_, i) => {
            const decision = decisions[i];
            const isCurrent = i === done && !decision;
            const tone = decision
              ? decision.action === "skip"
                ? "bg-gray-300 dark:bg-dld-white/20"
                : "bg-dld-violet"
              : isCurrent
                ? "bg-dld-gold2"
                : "bg-gray-200 dark:bg-dld-white/10";
            return <span key={i} className={`h-1.5 w-5 rounded-full transition-colors ${tone}`} />;
          })}
        </div>
      </div>
    </header>
  );
}
