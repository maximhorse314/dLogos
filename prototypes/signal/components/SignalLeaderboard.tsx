"use client";

import React, { useState, useMemo } from "react";
import { ChevronDown, Users, Heart, TrendingUp, LayoutGrid } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/atoms/typography/Text";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SignalGuestCard } from "./SignalGuestCard";
import type { SignalGuest, LeaderboardFilter, LeaderboardSort } from "./types";

interface SignalLeaderboardProps {
  guests: SignalGuest[];
  votedGuestIds: Set<string>;
  onVote: (guestId: string) => void;
  onShare: (guestId: string) => void;
  onGuestClick: (guest: SignalGuest) => void;
  className?: string;
}

const FILTER_OPTIONS: { value: LeaderboardFilter; label: string; icon: React.ElementType }[] = [
  { value: "all", label: "All Guests", icon: LayoutGrid },
  { value: "most-mentioned", label: "Most Mentioned", icon: Users },
  { value: "most-voted", label: "Most Voted", icon: Heart },
  { value: "rising", label: "Rising", icon: TrendingUp },
];

const SORT_OPTIONS: { value: LeaderboardSort; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "new", label: "New" },
  { value: "trending", label: "Trending" },
];

export function SignalLeaderboard({
  guests,
  votedGuestIds,
  onVote,
  onShare,
  onGuestClick,
  className,
}: SignalLeaderboardProps) {
  const [filter, setFilter] = useState<LeaderboardFilter>("all");
  const [sort, setSort] = useState<LeaderboardSort>("top");

  const filteredAndSortedGuests = useMemo(() => {
    let result = [...guests];

    // Apply filter
    switch (filter) {
      case "most-mentioned":
        result = result.sort((a, b) => b.mentionCount - a.mentionCount);
        break;
      case "most-voted":
        result = result.sort((a, b) => b.voteCount - a.voteCount);
        break;
      case "rising":
        result = result.filter((g) => g.momentum === "rising");
        break;
      default:
        // Keep original order (by rank)
        break;
    }

    // Apply sort (only if not already sorted by filter)
    if (filter === "all") {
      switch (sort) {
        case "top":
          result = result.sort((a, b) => a.rank - b.rank);
          break;
        case "new":
          result = result.filter((g) => g.momentum === "new").concat(
            result.filter((g) => g.momentum !== "new")
          );
          break;
        case "trending":
          result = result.sort((a, b) => {
            const aScore = a.voteCount * (a.momentum === "rising" ? 1.5 : 1);
            const bScore = b.voteCount * (b.momentum === "rising" ? 1.5 : 1);
            return bScore - aScore;
          });
          break;
      }
    }

    return result;
  }, [guests, filter, sort]);

  const activeFilter = FILTER_OPTIONS.find((f) => f.value === filter);
  const activeSort = SORT_OPTIONS.find((s) => s.value === sort);

  return (
    <section className={cn("space-y-6", className)}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Text
            variant="h2"
            className="text-gray-900 dark:text-white font-author text-2xl font-bold"
          >
            Guest Demand Leaderboard
          </Text>
          <Text className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            Top {filteredAndSortedGuests.length} guests requested by the community
          </Text>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2">
          {/* Filter Tabs (Desktop) */}
          <div className="hidden md:flex items-center bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
            {FILTER_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isActive = filter === option.value;
              return (
                <button
                  key={option.value}
                  onClick={() => setFilter(option.value)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all",
                    isActive
                      ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden lg:inline">{option.label}</span>
                </button>
              );
            })}
          </div>

          {/* Filter Dropdown (Mobile) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild className="md:hidden">
              <Button variant="outline" className="gap-2">
                {activeFilter && (
                  <>
                    <activeFilter.icon className="w-4 h-4" />
                    {activeFilter.label}
                  </>
                )}
                <ChevronDown className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {FILTER_OPTIONS.map((option) => {
                const Icon = option.icon;
                return (
                  <DropdownMenuItem
                    key={option.value}
                    onClick={() => setFilter(option.value)}
                    className={cn(
                      filter === option.value && "bg-purple-50 dark:bg-purple-900/20"
                    )}
                  >
                    <Icon className="w-4 h-4 mr-2" />
                    {option.label}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Sort Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5">
                Sort: {activeSort?.label}
                <ChevronDown className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {SORT_OPTIONS.map((option) => (
                <DropdownMenuItem
                  key={option.value}
                  onClick={() => setSort(option.value)}
                  className={cn(
                    sort === option.value && "bg-purple-50 dark:bg-purple-900/20"
                  )}
                >
                  {option.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Guest Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredAndSortedGuests.map((guest) => (
          <SignalGuestCard
            key={guest.id}
            guest={guest}
            isVoted={votedGuestIds.has(guest.id)}
            onVote={onVote}
            onShare={onShare}
            onClick={onGuestClick}
          />
        ))}
      </div>

      {/* Empty State */}
      {filteredAndSortedGuests.length === 0 && (
        <div className="text-center py-12">
          <Text className="text-gray-500 dark:text-gray-400">
            No guests match the current filter.
          </Text>
          <Button
            variant="ghost"
            onClick={() => setFilter("all")}
            className="mt-2 text-purple-600"
          >
            Show all guests
          </Button>
        </div>
      )}
    </section>
  );
}

export default SignalLeaderboard;
