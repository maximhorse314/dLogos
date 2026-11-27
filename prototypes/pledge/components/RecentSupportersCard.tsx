"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { formatUsd } from "./potLogic";
import type { Supporter } from "./types";

interface RecentSupportersCardProps {
  supporters: Supporter[];
}

/**
 * The live page's RECENT SUPPORTERS rail card, unchanged in spirit: voters
 * lead, teal hexes, name + time-ago. A supporter who also pledged carries a
 * small gold amount — capital joins the list, it doesn't take it over.
 */
export function RecentSupportersCard({ supporters }: RecentSupportersCardProps) {
  if (supporters.length === 0) return null;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xl dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
      <div className="font-dm-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500">
        Recent supporters
      </div>
      <ul className="mt-3 space-y-2.5">
        {supporters.map((supporter) => (
          <li key={supporter.id} className="flex items-center gap-3">
            <HexagonVoterAvatar
              alt={supporter.name}
              initials={supporter.initials}
              size="xs"
              variant={supporter.kind === "pledged" ? "gold" : "teal"}
            />
            <span className="font-dm-sans min-w-0 flex-1 truncate text-sm font-semibold text-gray-900 dark:text-white">
              {supporter.name}
            </span>
            {supporter.kind === "pledged" && supporter.amountCents ? (
              <span className="font-dm-sans text-xs font-bold tabular-nums text-amber-700 dark:text-dld-gold2">
                {formatUsd(supporter.amountCents, { compact: true })}
              </span>
            ) : null}
            <span className="font-dm-sans w-14 text-right text-xs text-gray-400 dark:text-gray-500">
              {supporter.when}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
