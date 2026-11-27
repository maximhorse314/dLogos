"use client";

import React, { useState } from "react";
import { Users, Star, ChevronRight, Trophy } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/atoms/typography/Text";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { SignalSupporter } from "./types";
import { formatTimeAgo } from "./data";

interface SignalSupporterRecognitionProps {
  supporters: SignalSupporter[];
  totalCount: number;
  userSupporterNumber: number | null;
  className?: string;
}

export function SignalSupporterRecognition({
  supporters,
  totalCount,
  userSupporterNumber,
  className,
}: SignalSupporterRecognitionProps) {
  const [showAll, setShowAll] = useState(false);

  const visibleSupporters = showAll ? supporters : supporters.slice(0, 10);
  const earlySupporters = supporters.filter((s) => s.isEarly);
  const hasMore = supporters.length > 10;

  return (
    <section
      className={cn(
        "p-6 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-200 dark:border-gray-800",
        className
      )}
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <Text className="text-gray-900 dark:text-white font-bold text-lg">
                Community Supporters
              </Text>
              <Text className="text-gray-500 dark:text-gray-400 text-sm">
                {totalCount.toLocaleString()} people have endorsed this thread
              </Text>
            </div>
          </div>
        </div>

        {/* User Recognition Badge (if user has endorsed) */}
        {userSupporterNumber && (
          <div className="p-4 rounded-xl bg-gradient-to-r from-purple-50 to-pink-50 dark:from-purple-900/20 dark:to-pink-900/20 border border-purple-200/50 dark:border-purple-800/30">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-full bg-gradient-to-br from-purple-500 to-pink-500">
                <Trophy className="w-5 h-5 text-white" />
              </div>
              <div className="flex-1">
                <Text className="text-gray-900 dark:text-white font-bold">
                  You&apos;re Supporter #{userSupporterNumber}
                </Text>
                <Text className="text-gray-600 dark:text-gray-400 text-sm">
                  {userSupporterNumber <= 50
                    ? "You're one of the first 50 supporters! 🎉"
                    : userSupporterNumber <= 100
                    ? "You're an early supporter!"
                    : "Thank you for your support!"}
                </Text>
              </div>
              {userSupporterNumber <= 50 && (
                <Badge className="bg-gradient-to-r from-amber-400 to-amber-500 text-amber-900 font-semibold">
                  <Star className="w-3 h-3 mr-1 fill-current" />
                  Early Supporter
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Avatar Stack */}
        <div className="space-y-3">
          {/* Recent Supporters Row */}
          <div className="flex items-center">
            <div className="flex -space-x-2">
              {visibleSupporters.slice(0, 8).map((supporter, index) => (
                <div
                  key={supporter.id}
                  className="relative"
                  style={{ zIndex: 10 - index }}
                >
                  <HexagonVoterAvatar
                    src={supporter.avatar}
                    alt={supporter.name}
                    initials={supporter.name.substring(0, 2)}
                    size="sm"
                    className={cn(
                      "ring-2 ring-white dark:ring-gray-900",
                      supporter.isEarly &&
                        "ring-amber-400 dark:ring-amber-500"
                    )}
                  />
                  {supporter.isEarly && (
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-amber-400 flex items-center justify-center">
                      <Star className="w-2.5 h-2.5 text-amber-900 fill-current" />
                    </div>
                  )}
                </div>
              ))}
            </div>
            {totalCount > 8 && (
              <div className="ml-2 px-3 py-1 rounded-full bg-gray-100 dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-400">
                +{(totalCount - 8).toLocaleString()} more
              </div>
            )}
          </div>

          {/* Early Supporters Highlight */}
          {earlySupporters.length > 0 && (
            <div className="pt-3 border-t border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-2 mb-2">
                <Star className="w-4 h-4 text-amber-500" />
                <Text className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Early Supporters
                </Text>
              </div>
              <div className="flex flex-wrap gap-2">
                {earlySupporters.slice(0, 5).map((supporter) => (
                  <div
                    key={supporter.id}
                    className="flex items-center gap-2 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200/50 dark:border-amber-800/30"
                  >
                    <HexagonVoterAvatar
                      src={supporter.avatar}
                      alt={supporter.name}
                      initials={supporter.name.substring(0, 2)}
                      size="xs"
                    />
                    <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                      #{supporter.supporterNumber} {supporter.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Full Supporters List (expandable) */}
        {showAll && (
          <div className="space-y-2 pt-3 border-t border-gray-100 dark:border-gray-800">
            {visibleSupporters.map((supporter) => (
              <div
                key={supporter.id}
                className="flex items-center justify-between py-2"
              >
                <div className="flex items-center gap-3">
                  <HexagonVoterAvatar
                    src={supporter.avatar}
                    alt={supporter.name}
                    initials={supporter.name.substring(0, 2)}
                    size="sm"
                  />
                  <div>
                    <Text className="text-gray-900 dark:text-white text-sm font-medium">
                      {supporter.name}
                    </Text>
                    <Text className="text-gray-500 dark:text-gray-400 text-xs">
                      {formatTimeAgo(supporter.endorsedAt)}
                    </Text>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {supporter.isEarly && (
                    <Badge
                      variant="outline"
                      className="bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800"
                    >
                      <Star className="w-3 h-3 mr-1" />
                      Early
                    </Badge>
                  )}
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    #{supporter.supporterNumber}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Show All/Less Button */}
        {hasMore && (
          <Button
            variant="ghost"
            onClick={() => setShowAll(!showAll)}
            className="w-full text-purple-600 hover:text-purple-700 hover:bg-purple-50 dark:hover:bg-purple-900/20"
          >
            {showAll ? "Show less" : "View all supporters"}
            <ChevronRight
              className={cn(
                "w-4 h-4 ml-1 transition-transform",
                showAll && "rotate-90"
              )}
            />
          </Button>
        )}
      </div>
    </section>
  );
}

export default SignalSupporterRecognition;
