"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { GatheringData } from "./types";

interface RecentRsvpsCardProps {
  data: GatheringData;
}

/** Rail card: the latest people through the door, seat holders in gold. */
export function RecentRsvpsCard({ data }: RecentRsvpsCardProps) {
  const scrollToAttendees = () => {
    document.getElementById("attendees")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <p className="text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
        Recent RSVPs
      </p>
      <div className="mt-3 space-y-3">
        {data.attendees.slice(0, 6).map((a) => (
          <div key={a.id} className="flex items-center gap-3">
            <HexagonVoterAvatar
              src={a.avatar ?? null}
              alt={a.name}
              initials={a.initials}
              size="sm"
              variant={a.seat ? "gold" : "teal"}
            />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900 dark:text-white">
              {a.name}
            </span>
            <span className="flex-shrink-0 text-xs text-gray-500">
              {a.seat ? `#${a.seat}` : "live"}
            </span>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={scrollToAttendees}
        className="mt-4 w-full rounded-xl border border-gray-200 py-2.5 text-sm font-medium text-gray-700 transition-all hover:bg-gray-50 dark:border-dld-white/10 dark:text-gray-200 dark:hover:bg-dld-white/[0.05]"
      >
        See Who&apos;s Coming
      </button>
    </div>
  );
}
