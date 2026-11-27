"use client";

import React from "react";
import type { GatheringData } from "./types";
import { SectionShell } from "./SectionShell";

interface ScheduleSectionProps {
  data: GatheringData;
}

/** The day, as a gold-dotted timeline. */
export function ScheduleSection({ data }: ScheduleSectionProps) {
  return (
    <SectionShell
      id="day"
      kicker="Run of show"
      title="The Day"
      subtitle={`${data.dateLabel} · ${data.timeLabel}`}
    >
      <ol className="relative ml-2 space-y-6 border-l border-gray-200 pl-6 dark:border-dld-white/10">
        {data.schedule.map((stop) => (
          <li key={stop.time} className="relative">
            <span
              className="absolute -left-[31px] top-1 h-2.5 w-2.5 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 ring-4 ring-white dark:ring-[#090909]"
              aria-hidden
            />
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-author text-sm font-bold tabular-nums text-dld-gold2">{stop.time}</span>
              <span className="font-author text-base font-bold text-gray-900 dark:text-white">
                {stop.title}
              </span>
            </div>
            <p className="font-dm-sans mt-1 max-w-xl text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              {stop.body}
            </p>
          </li>
        ))}
      </ol>
    </SectionShell>
  );
}
