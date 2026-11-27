"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getSectionsFor } from "./sections";
import type { PageType } from "./types";

interface SectionDotsProps {
  pageType: PageType;
  flags: Record<string, boolean>;
}

export function SectionDots({ pageType, flags }: SectionDotsProps) {
  const sections = getSectionsFor(pageType);
  const seededCount = sections.filter((s) => flags[s.key]).length;
  const total = sections.length;
  const fractionColor =
    seededCount === total
      ? "text-green-600 dark:text-green-400"
      : "text-amber-600 dark:text-amber-400";

  return (
    <div className="flex items-center gap-1.5">
      {sections.map((s) => {
        const seeded = Boolean(flags[s.key]);
        return (
          <Tooltip key={s.key}>
            <TooltipTrigger asChild>
              <span
                className={
                  seeded
                    ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-green-500 text-[10px] font-semibold text-white"
                    : "inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700 text-[10px] text-slate-400 dark:text-slate-500"
                }
                aria-label={`${s.label}: ${seeded ? "seeded" : "empty"}`}
              >
                {seeded ? "✓" : "—"}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {s.label}: {seeded ? "seeded" : "empty"}
            </TooltipContent>
          </Tooltip>
        );
      })}
      <span className={`ml-1 text-xs font-medium ${fractionColor}`}>
        {seededCount}/{total}
      </span>
    </div>
  );
}
