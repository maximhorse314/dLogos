"use client";

import React, { useState, useEffect, useRef } from "react";
import { Heart, Share2, HelpCircle, Trophy, User } from "lucide-react";
import { cn } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import type { SignalActivity, SignalActivityType } from "./types";
import { formatTimeAgo } from "./data";

interface SignalActivityTickerProps {
  activities: SignalActivity[];
  autoPlaySpeed?: number;
  className?: string;
}

// Map activity types to their icons and colors
const ACTIVITY_CONFIG: Record<
  SignalActivityType,
  { icon: React.ElementType; bgColor: string; iconColor: string }
> = {
  endorse: {
    icon: Heart,
    bgColor: "bg-purple-50 dark:bg-purple-900/20",
    iconColor: "text-purple-600 dark:text-purple-400",
  },
  share: {
    icon: Share2,
    bgColor: "bg-pink-50 dark:bg-pink-900/20",
    iconColor: "text-pink-600 dark:text-pink-400",
  },
  question: {
    icon: HelpCircle,
    bgColor: "bg-blue-50 dark:bg-blue-900/20",
    iconColor: "text-blue-600 dark:text-blue-400",
  },
  milestone: {
    icon: Trophy,
    bgColor: "bg-amber-50 dark:bg-amber-900/20",
    iconColor: "text-amber-600 dark:text-amber-400",
  },
};

function getActionText(activity: SignalActivity): string {
  switch (activity.type) {
    case "endorse":
      return activity.targetGuest
        ? `endorsed ${activity.targetGuest}`
        : "endorsed";
    case "share":
      return activity.detail || "shared to X";
    case "question":
      return activity.detail || "asked a question";
    case "milestone":
      return activity.detail || "milestone reached!";
    default:
      return "";
  }
}

function ActivityItem({ activity }: { activity: SignalActivity }) {
  const config = ACTIVITY_CONFIG[activity.type];
  const Icon = config?.icon || User;

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-3 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-100 dark:border-gray-800",
        "shadow-sm flex-shrink-0",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-md"
      )}
    >
      {/* Activity Type Icon */}
      <div
        className={cn(
          "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
          config?.bgColor || "bg-gray-50"
        )}
      >
        <Icon className={cn("w-4 h-4", config?.iconColor || "text-gray-500")} />
      </div>

      {/* Avatar */}
      {activity.userAvatar && (
        <div className="flex-shrink-0">
          <Avatar
            src={activity.userAvatar}
            alt={activity.userName}
            size="sm"
            variant="hexagon"
          />
        </div>
      )}

      {/* Content */}
      <div className="flex flex-col min-w-0">
        <Text
          variant="bodyS"
          className="text-gray-900 dark:text-white font-medium whitespace-nowrap"
        >
          {activity.type === "milestone" ? "🎉" : activity.userName}
          {activity.userLocation && (
            <span className="text-gray-400 font-normal ml-1">
              from {activity.userLocation}
            </span>
          )}
        </Text>
        <Text
          variant="captionS"
          className="text-gray-500 dark:text-gray-400 whitespace-nowrap"
        >
          {getActionText(activity)}
        </Text>
      </div>

      {/* Time */}
      <Text
        variant="captionS"
        className="text-gray-400 dark:text-gray-500 ml-2 flex-shrink-0 whitespace-nowrap"
        suppressHydrationWarning
      >
        {formatTimeAgo(activity.createdAt)}
      </Text>
    </div>
  );
}

export function SignalActivityTicker({
  activities,
  autoPlaySpeed = 30,
  className,
}: SignalActivityTickerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [scrollPosition, setScrollPosition] = useState(0);
  const animationRef = useRef<number>(undefined);

  // Duplicate activities for seamless loop
  const duplicatedActivities =
    activities.length < 3
      ? activities
      : [...activities, ...activities, ...activities];

  // Smooth continuous scroll animation
  useEffect(() => {
    if (activities.length <= 1 || isPaused) return;

    const scrollContainer = scrollRef.current;
    if (!scrollContainer) return;

    let lastTime = 0;
    const speed = autoPlaySpeed;

    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const deltaTime = currentTime - lastTime;
      lastTime = currentTime;

      setScrollPosition((prev) => {
        const newPosition = prev + (speed * deltaTime) / 1000;
        const singleSetWidth = scrollContainer.scrollWidth / 3;

        if (newPosition >= singleSetWidth) {
          return newPosition - singleSetWidth;
        }
        return newPosition;
      });

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [activities.length, autoPlaySpeed, isPaused]);

  if (activities.length === 0) return null;

  return (
    <section
      className={cn("py-3 bg-gray-50 dark:bg-gray-950", className)}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="relative max-w-7xl mx-auto">
        {/* Ticker-style carousel */}
        <div className="relative overflow-hidden">
          {/* Left fade gradient */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          {/* Right fade gradient */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-4 py-1 px-4"
            style={{
              transform: `translateX(-${scrollPosition}px)`,
              willChange: "transform",
            }}
          >
            {duplicatedActivities.map((activity, index) => (
              <ActivityItem
                key={`${activity.id}-${index}`}
                activity={activity}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default SignalActivityTicker;
