"use client";

import React from "react";
import Image from "next/image";
import { Heart, Share2, TrendingUp, Zap, Sparkles, Users } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import type { SignalGuest, MomentumStatus } from "./types";
import { formatEngagement } from "./data";

interface SignalGuestCardProps {
  guest: SignalGuest;
  isVoted?: boolean;
  onVote: (guestId: string) => void;
  onShare: (guestId: string) => void;
  onClick: (guest: SignalGuest) => void;
  className?: string;
}

const getMomentumConfig = (momentum: MomentumStatus) => {
  switch (momentum) {
    case "rising":
      return {
        icon: TrendingUp,
        label: "Rising",
        className: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
      };
    case "new":
      return {
        icon: Sparkles,
        label: "New",
        className: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
      };
    default:
      return {
        icon: Zap,
        label: "Stable",
        className: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
      };
  }
};

const getRankStyle = (rank: number) => {
  if (rank === 1) return "bg-gradient-to-br from-yellow-400 to-amber-500 text-gray-900";
  if (rank === 2) return "bg-gradient-to-br from-gray-300 to-gray-400 text-gray-900";
  if (rank === 3) return "bg-gradient-to-br from-amber-600 to-amber-700 text-white";
  return "bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300";
};

export function SignalGuestCard({
  guest,
  isVoted = false,
  onVote,
  onShare,
  onClick,
  className,
}: SignalGuestCardProps) {
  const momentumConfig = getMomentumConfig(guest.momentum);
  const MomentumIcon = momentumConfig.icon;
  const voted = isVoted || guest.isVoted;

  const handleVoteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onVote(guest.id);
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onShare(guest.id);
  };

  return (
    <div
      onClick={() => onClick(guest)}
      className={cn(
        "group relative cursor-pointer",
        "bg-white dark:bg-gray-900",
        "border border-gray-200 dark:border-gray-800",
        "rounded-2xl overflow-hidden",
        "transition-all duration-300",
        "hover:border-purple-300 dark:hover:border-purple-700",
        "hover:shadow-lg hover:shadow-purple-500/10",
        className
      )}
    >
      {/* Rank Badge */}
      <div
        className={cn(
          "absolute top-3 left-3 z-10",
          "w-8 h-8 rounded-full flex items-center justify-center",
          "text-sm font-bold shadow-md",
          getRankStyle(guest.rank)
        )}
      >
        {guest.rank}
      </div>

      {/* Momentum Badge */}
      <div className="absolute top-3 right-3 z-10">
        <Badge className={cn("font-medium text-xs", momentumConfig.className)}>
          <MomentumIcon className="w-3 h-3 mr-1" />
          {momentumConfig.label}
        </Badge>
      </div>

      {/* Content */}
      <div className="p-4 pt-14 space-y-4">
        {/* Avatar with Gold Ring */}
        <div className="flex justify-center">
          <div className="relative">
            <div className="absolute inset-[-3px] rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3" />
            <div className="absolute inset-0 rounded-full bg-white dark:bg-gray-900" />
            <Image
              src={guest.image}
              alt={guest.name}
              width={80}
              height={80}
              className="relative rounded-full object-cover ring-2 ring-white dark:ring-gray-900"
            />
          </div>
        </div>

        {/* Name and Handle */}
        <div className="text-center space-y-1">
          <Text className="text-gray-900 dark:text-white font-bold text-lg truncate">
            {guest.name}
          </Text>
          <Text className="text-gray-500 dark:text-gray-400 text-sm">
            {guest.xHandle}
          </Text>
        </div>

        {/* Topics */}
        <div className="flex flex-wrap justify-center gap-1.5">
          {guest.topics.slice(0, 2).map((topic) => (
            <Tag
              key={topic}
              label={topic}
              variant="secondary"
              size="sm"
              className="text-xs"
            />
          ))}
          {guest.topics.length > 2 && (
            <Tag
              label={`+${guest.topics.length - 2}`}
              variant="secondary"
              size="sm"
              className="text-xs"
            />
          )}
        </div>

        {/* Metrics Row */}
        <div className="flex items-center justify-center gap-4 pt-2">
          <div className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400">
            <Users className="w-4 h-4" />
            <span className="text-sm font-medium">
              {formatEngagement(guest.mentionCount)}
            </span>
            <span className="text-xs text-gray-400 dark:text-gray-500">
              mentions
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
            <Heart className="w-4 h-4" />
            <span className="text-sm font-medium">
              {formatEngagement(guest.voteCount)}
            </span>
            <span className="text-xs text-purple-400 dark:text-purple-500">
              votes
            </span>
          </div>
        </div>

        {/* Platform Breakdown */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1 h-2 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
            <div
              className="h-full bg-[#1DA1F2]"
              style={{ width: `${guest.platformBreakdown.x}%` }}
            />
            <div
              className="h-full bg-orange-500"
              style={{ width: `${guest.platformBreakdown.reddit}%` }}
            />
            <div
              className="h-full bg-red-500"
              style={{ width: `${guest.platformBreakdown.youtube}%` }}
            />
          </div>
          <div className="flex items-center justify-center gap-3 text-xs text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#1DA1F2]" />
              X {guest.platformBreakdown.x}%
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-orange-500" />
              Reddit {guest.platformBreakdown.reddit}%
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              YT {guest.platformBreakdown.youtube}%
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-2">
          <Button
            onClick={handleVoteClick}
            variant={voted ? "default" : "outline"}
            className={cn(
              "flex-1 h-10 rounded-xl font-medium transition-all",
              voted
                ? "bg-purple-600 hover:bg-purple-700 text-white"
                : "border-purple-200 dark:border-purple-800 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20"
            )}
          >
            <Heart
              className={cn("w-4 h-4 mr-1.5", voted && "fill-current")}
            />
            {voted ? "Voted" : "Vote"}
          </Button>
          <Button
            onClick={handleShareClick}
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-xl text-gray-500 hover:text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/20"
          >
            <Share2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export default SignalGuestCard;
