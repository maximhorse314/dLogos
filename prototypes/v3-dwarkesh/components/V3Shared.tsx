"use client";

import React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

// --- TrendIndicator ---
export function TrendIndicator({ direction, delta, compact }: { direction: string; delta: number; compact?: boolean }) {
  if (direction === "stable" || delta === 0) {
    return <span className="flex items-center gap-0.5 text-gray-500 text-xs"><Minus className="w-3 h-3" />0</span>;
  }
  if (direction === "up") {
    return <span className="flex items-center gap-0.5 text-emerald-400 text-xs"><TrendingUp className="w-3 h-3" />{compact ? "" : "+"}{delta}</span>;
  }
  return <span className="flex items-center gap-0.5 text-red-400 text-xs"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

// --- RankBadge ---
export function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-gray-900">
        {rank}
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 text-gray-900">
        {rank}
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-white">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
      {rank}
    </span>
  );
}

// --- NomineeAvatar ---
export function NomineeAvatar({ name, rank, imageUrl }: { name: string; rank: number; imageUrl?: string | null }) {
  const isTop3 = rank <= 3;
  const initial = name.charAt(0);

  if (isTop3) {
    return (
      <div className="w-9 h-9 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0">
        <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt={name} className="w-full h-full rounded-full object-cover" />
          ) : (
            <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
              <span className="text-xs font-bold text-dld-gold2">{initial}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-dld-violet/40 to-dld-violet/20 border border-dld-violet/20 flex items-center justify-center text-gray-900 dark:text-white text-sm font-bold flex-shrink-0 overflow-hidden">
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={name} className="w-full h-full object-cover" />
      ) : (
        initial
      )}
    </div>
  );
}
