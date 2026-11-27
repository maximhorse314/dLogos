"use client";

import React from "react";
import { Zap } from "lucide-react";
import { toast } from "sonner";

/**
 * Boost keeps its own slot — upfront promotion funding, charged today,
 * unchanged from the product that ships. Sky is boost's colour here: gold
 * belongs to the pot, violet to votes, teal to fans. The two money products
 * sit side by side without competing: pledge = if it happens, boost = now.
 */
export function BoostRailCard() {
  return (
    <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-b from-sky-50/70 to-white p-5 shadow-xl dark:border-sky-400/25 dark:from-sky-400/[0.08] dark:to-transparent dark:bg-dld-white/[0.02]">
      <div className="font-dm-sans flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-700 dark:text-sky-300">
        <Zap className="h-3.5 w-3.5" fill="currentColor" /> Boost
      </div>
      <p className="font-dm-sans mt-2 text-center text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        Fund promotion <span className="font-semibold text-gray-700 dark:text-gray-200">now</span>: ads, promoted
        posts, content. Charged today, spent on reach.
      </p>
      <button
        type="button"
        onClick={() => toast("Boost is unchanged — this opens the existing boost flow on the real page.")}
        className="font-dm-sans mt-3 w-full rounded-lg border border-sky-500/40 py-2.5 text-sm font-semibold text-sky-700 transition-colors hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-400/10"
      >
        Boost this nomination
      </button>
    </div>
  );
}
