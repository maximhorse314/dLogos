"use client";

import React, { useState, useEffect, useRef } from "react";
import type { CampaignActivity } from "@/interfaces/campaign";

interface ActivityTickerProps {
  campaignSlug: string;
  className?: string;
}

export function ActivityTicker({
  campaignSlug,
  className = "",
}: ActivityTickerProps) {
  const [activities, setActivities] = useState<CampaignActivity[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout>(undefined);

  // Fetch recent activity
  useEffect(() => {
    const fetchActivity = async () => {
      try {
        const response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/activity?limit=5`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            // Filter to only show vote activities
            const voteActivities = (data.data?.activities || []).filter(
              (a: CampaignActivity) =>
                a.activity_type === "speaker_vote" || a.activity_type === "podcast_vote"
            );
            setActivities(voteActivities);
          }
        }
      } catch (error) {
        console.error("Failed to fetch activity:", error);
      }
    };

    fetchActivity();
    // Refresh every 30 seconds
    const refreshInterval = setInterval(fetchActivity, 30000);

    return () => clearInterval(refreshInterval);
  }, [campaignSlug]);

  // Cycle through activities
  useEffect(() => {
    if (activities.length <= 1) return;

    intervalRef.current = setInterval(() => {
      setIsAnimating(true);
      setTimeout(() => {
        setCurrentIndex((prev) => (prev + 1) % activities.length);
        setIsAnimating(false);
      }, 300);
    }, 4000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [activities.length]);

  // Format relative time
  const formatTime = (dateString: string): string => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);

    if (diffSeconds < 60) return "just now";
    if (diffMinutes < 60) return `${diffMinutes}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  // Render activity message based on type
  const renderActivityMessage = (activity: CampaignActivity) => {
    const targetName = activity.target_name || "someone";

    if (activity.activity_type === "speaker_vote") {
      return (
        <>
          <span className="font-medium text-gray-800 dark:text-white">
            {activity.actor_name}
          </span>{" "}
          wants{" "}
          <span className="font-medium text-purple-600 dark:text-purple-400">
            {targetName}
          </span>{" "}
          to talk about this
        </>
      );
    }

    if (activity.activity_type === "podcast_vote") {
      return (
        <>
          <span className="font-medium text-gray-800 dark:text-white">
            {activity.actor_name}
          </span>{" "}
          wants{" "}
          <span className="font-medium text-purple-600 dark:text-purple-400">
            {targetName}
          </span>{" "}
          to cover this
        </>
      );
    }

    return (
      <>
        <span className="font-medium text-gray-800 dark:text-white">
          {activity.actor_name}
        </span>{" "}
        joined the campaign
      </>
    );
  };

  const currentActivity = activities[currentIndex];

  return (
    <div
      className={`
        flex items-center gap-3 px-4 py-2 rounded-xl
        bg-gradient-to-r from-purple-50/80 to-indigo-50/80
        dark:from-purple-900/20 dark:to-indigo-900/20
        border border-purple-100 dark:border-purple-800/30
        ${className}
      `}
    >
      {/* Pulsing dot indicator */}
      <span className="relative flex h-2 w-2 flex-shrink-0">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-purple-500"></span>
      </span>

      {/* Activity text */}
      <div className="flex-1 overflow-hidden">
        {currentActivity ? (
          <p
            className={`
              text-sm text-gray-600 dark:text-gray-300 truncate
              transition-all duration-300
              ${isAnimating ? "opacity-0 -translate-y-2" : "opacity-100 translate-y-0"}
            `}
          >
            {renderActivityMessage(currentActivity)}{" "}
            <span className="text-gray-400 dark:text-gray-500">
              · {formatTime(currentActivity.created_at)}
            </span>
          </p>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Be the first to vote!
          </p>
        )}
      </div>

    </div>
  );
}

export default ActivityTicker;
