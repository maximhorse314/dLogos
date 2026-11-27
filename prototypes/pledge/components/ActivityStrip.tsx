"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { ActivityEntry } from "./types";

interface ActivityStripProps {
  entries: ActivityEntry[];
}

const KIND_BADGE: Record<ActivityEntry["kind"], { label: string; className: string }> = {
  pledged: { label: "PLEDGED", className: "bg-dld-gold3/20 text-dld-gold2" },
  voted: { label: "VOTED", className: "bg-dld-violet/15 text-dld-violet dark:text-purple-300" },
  boosted: { label: "BOOSTED", className: "bg-sky-400/20 text-sky-600 dark:text-sky-300" },
};

/**
 * The activity chiron under the hero, same anatomy as the live page's strip:
 * hex-avatar pills scrolling horizontally, mono badges, "View all activity"
 * link above. Pot-aware — pledges ride the same feed votes and boosts do.
 */
export function ActivityStrip({ entries }: ActivityStripProps) {
  return (
    <div className="border-b border-gray-200 pb-8 dark:border-white/10">
      <div className="flex justify-end pb-2">
        <span className="font-mono text-xs text-dld-violet dark:text-purple-300">View all activity →</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        {entries.map((entry) => {
          const badge = KIND_BADGE[entry.kind];
          return (
            <div
              key={entry.id}
              className="flex flex-shrink-0 items-center gap-2.5 rounded-full border border-gray-200 bg-white py-1.5 pl-1.5 pr-4 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <HexagonVoterAvatar alt={entry.actor} initials={entry.initials} size="xs" variant={entry.kind === "pledged" ? "gold" : "teal"} />
              <span className="font-dm-sans whitespace-nowrap text-sm text-gray-600 dark:text-gray-300">
                <span className="font-semibold text-gray-900 dark:text-white">{entry.actor}</span> {entry.action}
              </span>
              <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${badge.className}`}>
                {badge.label}
              </span>
              <span className="font-dm-sans whitespace-nowrap text-xs text-gray-400 dark:text-gray-500">
                {entry.when}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
