"use client";

import { Flame, Clock, TrendingUp, Trophy } from "lucide-react";
import { cn } from "@/utils/utils";

export type SortOption = "highest_velocity" | "new" | "most_voted";

const SORT_OPTIONS: { value: SortOption; label: string; icon: typeof Trophy }[] = [
  { value: "highest_velocity", label: "Trending", icon: Flame },
  { value: "new", label: "New", icon: Clock },
  { value: "most_voted", label: "Most voted", icon: TrendingUp },
];

interface NominationFilterBarProps {
  activeSort: SortOption;
  onSortChange: (sort: SortOption) => void;
  resultCount: number;
  className?: string;
}

export function NominationFilterBar({
  activeSort,
  onSortChange,
  resultCount,
  className,
}: NominationFilterBarProps) {
  return (
    <div
      className={cn(
        "py-4 mb-4",
        "flex items-center gap-2.5 flex-wrap",
        className
      )}
    >
      <span className="font-mono text-xs text-gray-400 dark:text-gray-500">
        {resultCount} nomination{resultCount !== 1 ? "s" : ""}
      </span>

      <div className="flex gap-1.5 bg-gray-50 dark:bg-dld-white/[0.03] rounded-xl p-1.5 border border-gray-200 dark:border-dld-white/10 w-fit ml-auto">
        {SORT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => onSortChange(opt.value)}
            className={cn(
              "flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors",
              activeSort === opt.value
                ? "bg-dld-violet/15 text-dld-violet"
                : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            )}
          >
            <opt.icon className="w-3.5 h-3.5" />
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
