"use client";

import React from "react";
import { Check, Lock } from "lucide-react";
import { formatUsd } from "./potLogic";
import type { Milestone } from "./types";

interface MilestoneLadderProps {
  milestones: Milestone[];
  totalCents: number;
  className?: string;
}

/**
 * The full ladder — every rung a real action dLogos takes when the crowd
 * crosses it. Shown grayed as the roadmap in the empty state, and inside the
 * "How the pot works" expander otherwise. The next dollar always has a job.
 */
export function MilestoneLadder({ milestones, totalCents, className = "" }: MilestoneLadderProps) {
  return (
    <ol className={`space-y-0 ${className}`}>
      {milestones.map((milestone, i) => {
        const crossed = totalCents >= milestone.thresholdCents;
        const isNext = !crossed && milestones.slice(0, i).every((m) => totalCents >= m.thresholdCents);
        return (
          <li key={milestone.name} className="relative flex gap-3 pb-5 last:pb-0">
            {/* Rail */}
            {i < milestones.length - 1 && (
              <span
                aria-hidden
                className={`absolute left-[11px] top-6 h-full w-px ${
                  crossed ? "bg-amber-400/60" : "bg-gray-200 dark:bg-white/10"
                }`}
              />
            )}
            <span
              className={`relative z-10 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border text-[10px] ${
                crossed
                  ? "border-amber-400 bg-amber-400 text-gray-950"
                  : isNext
                    ? "border-amber-400/70 bg-transparent text-amber-500"
                    : "border-gray-300 text-gray-400 dark:border-white/15 dark:text-gray-600"
              }`}
            >
              {crossed ? <Check className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3" />}
            </span>
            <div className="min-w-0 pt-0.5">
              <div className="font-dm-sans flex flex-wrap items-baseline gap-x-2 text-sm">
                <span
                  className={`font-bold tabular-nums ${
                    crossed || isNext ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-600"
                  }`}
                >
                  {formatUsd(milestone.thresholdCents, { compact: true })}
                </span>
                <span
                  className={`font-semibold uppercase tracking-[0.14em] text-[11px] ${
                    crossed
                      ? "text-amber-600 dark:text-dld-gold2"
                      : isNext
                        ? "text-gray-700 dark:text-gray-300"
                        : "text-gray-400 dark:text-gray-600"
                  }`}
                >
                  {milestone.name}
                </span>
              </div>
              <p
                className={`font-dm-sans mt-0.5 text-[13px] leading-relaxed ${
                  crossed || isNext ? "text-gray-500 dark:text-gray-400" : "text-gray-400 dark:text-gray-600"
                }`}
              >
                {milestone.unlock}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
