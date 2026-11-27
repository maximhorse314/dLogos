"use client";

import React from "react";
import { Zap } from "lucide-react";
import type { DebateData } from "./types";
import { ShareDebateButton } from "./ShareDebateButton";

interface TopBarProps {
  /** Countdown chip copy, e.g. "Locks at debate start" or "Locks in 4d 12h". */
  lockLabel?: string;
  /** Required when you want the share button — it needs debate data to build the share text. */
  data?: DebateData;
}

export function TopBar({ lockLabel = "Locks at debate start", data }: TopBarProps) {
  return (
    <div className="sticky top-0 z-30 w-full border-b border-amber-500/20 bg-gradient-to-r from-white via-neutral-50 to-white dark:from-neutral-950 dark:via-black dark:to-neutral-950">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-500 dark:text-amber-400">
          <Zap className="h-3.5 w-3.5" aria-hidden />
          Official Debate · Open for Backing
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500 sm:inline">
            {lockLabel}
          </span>
          {data && <ShareDebateButton data={data} label="Share" />}
        </div>
      </div>
    </div>
  );
}
