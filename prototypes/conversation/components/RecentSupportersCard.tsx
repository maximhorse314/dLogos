"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { ConversationData } from "./types";

interface RecentSupportersCardProps {
  data: ConversationData;
}

/**
 * Rail card mirroring the nomination page's "Recent supporters" list: hex
 * avatar + name + relative time rows, then a "View All Supporters" pill that
 * jumps to the supporters wall.
 */
export function RecentSupportersCard({ data }: RecentSupportersCardProps) {
  const scrollToSupporters = () => {
    document.getElementById("supporters")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
        Recent supporters
      </p>
      <div className="mt-3 space-y-3">
        {data.supporters.slice(0, 6).map((s) => (
          <div key={s.id} className="flex items-center gap-3">
            <HexagonVoterAvatar
              src={s.avatar ?? null}
              alt={s.name}
              initials={s.initials}
              size="sm"
              variant={s.early ? "gold" : "teal"}
            />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">
              {s.name}
            </span>
            <span className="flex-shrink-0 text-xs text-gray-500">{s.whenLabel}</span>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={scrollToSupporters}
        className="mt-4 w-full rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
      >
        View All Supporters
      </button>
    </div>
  );
}
