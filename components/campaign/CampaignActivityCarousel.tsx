"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { PenLine, Video, MessageCircle, Play, Pause, UserCheck, Podcast } from "lucide-react";
import { cn } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import { useCampaignActivity } from "@/hooks/useCampaignData";
import type { CampaignActivity, CampaignActivityType } from "@/interfaces/campaign";

interface CampaignActivityCarouselProps {
  campaignSlug: string;
  className?: string;
  autoPlaySpeed?: number;
}

// Internal activity type for display
interface Activity {
  id: string;
  type: CampaignActivityType;
  displayName: string;
  createdAt: string;
  actorImageUrl?: string;
  targetName?: string; // For votes: speaker/podcast name
  targetImageUrl?: string; // For votes: speaker/podcast image
  comment?: string; // For comments
  videoPlaybackId?: string; // For videos
}

// Format time ago helper
const formatTimeAgo = (timestamp: string) => {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInHours / 24);

  if (diffInMinutes < 1) return "just now";
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;
  return date.toLocaleDateString();
};

// Individual activity item component
const ActivityItem: React.FC<{
  activity: Activity;
  index: number;
  onHover: (activity: Activity | null) => void;
}> = ({ activity, index, onHover }) => {
  const getIcon = () => {
    switch (activity.type) {
      case "video":
        return <Video className="w-4 h-4 text-pink-600 dark:text-pink-400" />;
      case "comment":
        return <MessageCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case "speaker_vote":
        return <UserCheck className="w-4 h-4 text-green-600 dark:text-green-400" />;
      case "podcast_vote":
        return <Podcast className="w-4 h-4 text-orange-600 dark:text-orange-400" />;
      default:
        return <PenLine className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
    }
  };

  const getIconBg = () => {
    switch (activity.type) {
      case "video":
        return "bg-pink-50 dark:bg-pink-900/20";
      case "comment":
        return "bg-blue-50 dark:bg-blue-900/20";
      case "speaker_vote":
        return "bg-green-50 dark:bg-green-900/20";
      case "podcast_vote":
        return "bg-orange-50 dark:bg-orange-900/20";
      default:
        return "bg-purple-50 dark:bg-purple-900/20";
    }
  };

  const getActionText = () => {
    switch (activity.type) {
      case "video":
        return "shared a video";
      case "comment":
        return "left a comment";
      case "speaker_vote":
        return `wants ${activity.targetName} to cover this`;
      case "podcast_vote":
        return `wants ${activity.targetName} to cover this`;
      default:
        return "signed";
    }
  };

  const hasHoverContent = activity.type === "comment" || activity.type === "video";

  return (
    <div
      key={`${activity.id}-${index}`}
      className={cn(
        "flex items-center gap-3 px-4 py-3 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-100 dark:border-gray-800",
        "shadow-sm flex-shrink-0",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-md",
        hasHoverContent && "cursor-pointer"
      )}
      onMouseEnter={() => onHover(hasHoverContent ? activity : null)}
      onMouseLeave={() => onHover(null)}
    >
      {/* Activity Icon */}
      <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0", getIconBg())}>
        {getIcon()}
      </div>

      {/* Avatar - Hexagon variant */}
      <div className="flex-shrink-0">
        <Avatar
          src={
            activity.type === "video" && activity.videoPlaybackId
              ? `https://image.mux.com/${activity.videoPlaybackId}/thumbnail.jpg?time=0&width=80&height=80`
              : activity.actorImageUrl || "/defaultProfile.jpg"
          }
          alt={activity.displayName}
          size="sm"
          variant="hexagon"
        />
      </div>

      {/* Content */}
      <div className="flex flex-col min-w-0">
        <Text
          variant="bodyS"
          className="text-gray-900 dark:text-white font-medium whitespace-nowrap"
        >
          {activity.displayName}
        </Text>
        <Text
          variant="captionS"
          className="text-gray-500 dark:text-gray-400 whitespace-nowrap"
        >
          {getActionText()}
        </Text>
      </div>

      {/* Time */}
      <Text
        variant="captionS"
        className="text-gray-400 dark:text-gray-500 ml-2 flex-shrink-0 whitespace-nowrap"
      >
        {formatTimeAgo(activity.createdAt)}
      </Text>
    </div>
  );
};

// Video hover content with playback
const VideoHoverContent: React.FC<{
  activity: Activity;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}> = ({ activity, onMouseEnter, onMouseLeave }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const togglePlayPause = useCallback(() => {
    if (!videoRef.current) return;

    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play();
      setIsPlaying(true);
    }
  }, [isPlaying]);

  if (!activity.videoPlaybackId) return null;

  const playbackId = activity.videoPlaybackId;

  return (
    <div
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="w-80 bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        {/* Video Player */}
        <div className="relative aspect-video bg-black">
          <video
            ref={videoRef}
            src={`https://stream.mux.com/${playbackId}/medium.mp4`}
            poster={`https://image.mux.com/${playbackId}/thumbnail.jpg?time=0`}
            className="w-full h-full object-cover"
            playsInline
            loop
            onClick={togglePlayPause}
          />

          {/* Play/Pause Overlay Button */}
          <button
            onClick={togglePlayPause}
            className="absolute inset-0 flex items-center justify-center bg-black/20 hover:bg-black/30 transition-colors"
          >
            <div className="w-14 h-14 bg-white/90 hover:bg-white rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-105">
              {isPlaying ? (
                <Pause className="w-7 h-7 text-pink-600" />
              ) : (
                <Play className="w-7 h-7 text-pink-600 ml-1" />
              )}
            </div>
          </button>
        </div>

        {/* Info */}
        <div className="p-3">
          <div className="flex items-center gap-2">
            <Avatar
              src={`https://image.mux.com/${playbackId}/thumbnail.jpg?time=0&width=64&height=64`}
              alt={activity.displayName}
              size="sm"
              variant="hexagon"
            />
            <div>
              <span className="font-semibold text-sm text-gray-900 dark:text-white block">
                {activity.displayName}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {formatTimeAgo(activity.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// Comment hover content
const CommentHoverContent: React.FC<{
  activity: Activity;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}> = ({ activity, onMouseEnter, onMouseLeave }) => {
  if (!activity.comment) return null;

  return (
    <div
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="w-80 bg-white dark:bg-gray-900 p-4 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700">
        <div className="space-y-3">
          {/* Header */}
          <div className="flex items-center gap-3">
            <Avatar
              src={activity.actorImageUrl || "/defaultProfile.jpg"}
              alt={activity.displayName}
              size="md"
              variant="hexagon"
            />
            <div className="flex-1 min-w-0">
              <span className="font-semibold text-gray-900 dark:text-white truncate block">
                {activity.displayName}
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                Supporter
              </span>
            </div>
          </div>

          {/* Comment */}
          <div className="flex items-start gap-2.5">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 bg-blue-50 dark:bg-blue-900/20">
              <MessageCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200 italic">
              &ldquo;{activity.comment}&rdquo;
            </p>
          </div>

          {/* Timestamp */}
          <div className="flex items-center justify-end pt-2 border-t border-gray-200 dark:border-gray-700/50">
            <span className="text-xs text-gray-500">
              {new Date(activity.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

// Hover content component
const HoverContent: React.FC<{
  activity: Activity;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}> = ({ activity, onMouseEnter, onMouseLeave }) => {
  if (activity.type === "video") {
    return (
      <VideoHoverContent
        activity={activity}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      />
    );
  }

  if (activity.type === "comment") {
    return (
      <CommentHoverContent
        activity={activity}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      />
    );
  }

  return null;
};

export function CampaignActivityCarousel({
  campaignSlug,
  className,
  autoPlaySpeed = 30,
}: CampaignActivityCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [scrollPosition, setScrollPosition] = useState(0);
  const animationRef = useRef<number>(undefined);
  const [hoveredActivity, setHoveredActivity] = useState<Activity | null>(null);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isHoveringPopupRef = useRef(false);

  // Fetch unified activity feed (signatures, comments, videos, votes)
  const { activities: rawActivities, isLoading } = useCampaignActivity(campaignSlug, {
    limit: 30,
  });

  // Transform API response to internal Activity format
  const activities = useMemo(() => {
    return rawActivities.map((a): Activity => ({
      id: a.id,
      type: a.activity_type,
      displayName: a.actor_name,
      createdAt: a.created_at,
      actorImageUrl: a.actor_image_url,
      targetName: a.target_name,
      targetImageUrl: a.target_image_url,
      comment: a.comment,
      videoPlaybackId: a.video_playback_id,
    }));
  }, [rawActivities]);

  // Duplicate activities for seamless loop
  const duplicatedActivities = useMemo(
    () => [...activities, ...activities, ...activities],
    [activities]
  );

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

  // Clear timeout on unmount
  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  // Handle activity item hover
  const handleItemHover = useCallback((activity: Activity | null) => {
    // Clear any pending close timeout
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }

    if (activity) {
      // Mouse entered an item - show immediately
      setHoveredActivity(activity);
      setIsPaused(true);
    } else {
      // Mouse left an item - delay closing to allow moving to popup
      hoverTimeoutRef.current = setTimeout(() => {
        if (!isHoveringPopupRef.current) {
          setHoveredActivity(null);
          setIsPaused(false);
        }
      }, 300); // 300ms delay before closing
    }
  }, []);

  // Handle popup hover (keeps it open when mouse is on popup)
  const handlePopupMouseEnter = useCallback(() => {
    isHoveringPopupRef.current = true;
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
  }, []);

  const handlePopupMouseLeave = useCallback(() => {
    isHoveringPopupRef.current = false;
    // Delay closing when leaving popup
    hoverTimeoutRef.current = setTimeout(() => {
      setHoveredActivity(null);
      setIsPaused(false);
    }, 300);
  }, []);

  if (isLoading) {
    return (
      <section className={cn("py-4", className)}>
        <div className="flex h-16 items-center justify-center space-x-2">
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse" />
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse delay-150" />
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse delay-300" />
        </div>
      </section>
    );
  }

  if (activities.length === 0) {
    return null;
  }

  return (
    <section className={cn("py-4 bg-gray-50 dark:bg-gray-950", className)}>
      <div className="relative max-w-7xl mx-auto">
        {/* Hover overlay pinned above the carousel */}
        {hoveredActivity && (
          <HoverContent
            activity={hoveredActivity}
            onMouseEnter={handlePopupMouseEnter}
            onMouseLeave={handlePopupMouseLeave}
          />
        )}

        {/* Ticker-style carousel */}
        <div className="relative overflow-hidden">
          {/* Left fade gradient */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          {/* Right fade gradient */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-4 py-2 px-4"
            style={{
              transform: `translateX(-${scrollPosition}px)`,
              willChange: "transform",
            }}
          >
            {duplicatedActivities.map((activity, index) => (
              <ActivityItem
                key={`${activity.id}-${index}`}
                activity={activity}
                index={index}
                onHover={handleItemHover}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default CampaignActivityCarousel;
