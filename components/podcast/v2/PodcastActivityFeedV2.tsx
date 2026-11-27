"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Wand2,
  HelpCircle,
  MessageSquare,
  Share2,
  Lightbulb,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/router";
import { cn, getHighResTwitterAvatar } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { usePodcastActivity, PodcastActivity } from "@/hooks/usePodcastActivity";
import { formatDistanceToNow } from "date-fns";

// Activity type configuration
type ActivityType = "vote" | "comment" | "share" | "topic" | "question" | "video_testimonial";

const ACTIVITY_CONFIG: Record<
  ActivityType,
  { icon: LucideIcon; bgColor: string; iconColor: string; label: string; action: string }
> = {
  vote: {
    icon: Wand2,
    bgColor: "bg-purple-50 dark:bg-purple-900/20",
    iconColor: "text-purple-600 dark:text-purple-400",
    label: "Vote",
    action: "voted for",
  },
  comment: {
    icon: MessageSquare,
    bgColor: "bg-amber-50 dark:bg-amber-900/20",
    iconColor: "text-amber-600 dark:text-amber-400",
    label: "Comment",
    action: "commented on",
  },
  share: {
    icon: Share2,
    bgColor: "bg-pink-50 dark:bg-pink-900/20",
    iconColor: "text-pink-600 dark:text-pink-400",
    label: "Share",
    action: "shared",
  },
  topic: {
    icon: Lightbulb,
    bgColor: "bg-orange-50 dark:bg-orange-900/20",
    iconColor: "text-orange-600 dark:text-orange-400",
    label: "Topic",
    action: "suggested a topic",
  },
  question: {
    icon: HelpCircle,
    bgColor: "bg-blue-50 dark:bg-blue-900/20",
    iconColor: "text-blue-600 dark:text-blue-400",
    label: "Question",
    action: "asked about",
  },
  video_testimonial: {
    icon: Video,
    bgColor: "bg-teal-50 dark:bg-teal-900/20",
    iconColor: "text-teal-600 dark:text-teal-400",
    label: "Testimonial",
    action: "shared a testimonial for",
  },
};

// Format relative time
function formatTime(dateString: string): string {
  try {
    return formatDistanceToNow(new Date(dateString), { addSuffix: false })
      .replace("about ", "")
      .replace("less than a minute", "now")
      .replace(" minutes", "m")
      .replace(" minute", "m")
      .replace(" hours", "h")
      .replace(" hour", "h")
      .replace(" days", "d")
      .replace(" day", "d");
  } catch {
    return "";
  }
}

// Build guest page URL from activity target
function getActivityUrl(item: PodcastActivity, podcastSlug: string): string | null {
  const handle = item.target.x_handle?.replace(/^@/, "");
  if (!handle || !podcastSlug) return null;
  return `/podcasts/${podcastSlug}/guests/${encodeURIComponent(handle)}`;
}

// Activity item component
const ActivityItem: React.FC<{
  item: PodcastActivity;
  podcastSlug: string;
  onHover: (item: PodcastActivity | null) => void;
  onClick: (url: string) => void;
}> = ({ item, podcastSlug, onHover, onClick }) => {
  const config = ACTIVITY_CONFIG[item.type];
  const IconComponent = config.icon;
  const hasDetail = Boolean(item.detail);
  const actorAvatarUrl = item.actor.image_url
    ? getHighResTwitterAvatar(item.actor.image_url)
    : null;
  const url = getActivityUrl(item, podcastSlug);

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-3 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-100 dark:border-gray-800",
        "shadow-sm flex-shrink-0",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-md",
        url && "cursor-pointer"
      )}
      onMouseEnter={() => onHover(hasDetail ? item : null)}
      onMouseLeave={() => onHover(null)}
      onClick={() => url && onClick(url)}
    >
      {/* Activity Type Icon */}
      <div
        className={cn(
          "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
          config.bgColor
        )}
      >
        <IconComponent className={cn("w-4 h-4", config.iconColor)} />
      </div>

      {/* Actor Avatar (hexagon) */}
      <div className="flex-shrink-0 w-9 h-9 flex items-center justify-center">
        <Avatar
          src={actorAvatarUrl || undefined}
          alt={item.actor.name}
          fallback={item.actor.name === "A supporter" ? "AS" : item.actor.name.slice(0, 2).toUpperCase()}
          size="sm"
          variant="hexagon"
        />
      </div>

      {/* Content */}
      <div className="flex flex-col min-w-0">
        <span className="text-sm text-gray-900 dark:text-white font-medium whitespace-nowrap">
          {item.actor.name}
        </span>
        <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
          {config.action}
          {/* Show target name for votes, not for topics (shown on hover) */}
          {item.type === "vote" && (
            <>
              {" "}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {item.target.name}
              </span>
            </>
          )}
        </span>
      </div>

      {/* Time */}
      <span
        className="text-xs text-gray-400 dark:text-gray-500 ml-2 flex-shrink-0 whitespace-nowrap"
        suppressHydrationWarning
      >
        {formatTime(item.created_at)}
      </span>
    </div>
  );
};

interface PodcastActivityFeedV2Props {
  podcastId: string;
  podcastSlug: string;
  className?: string;
}

export function PodcastActivityFeedV2({ podcastId, podcastSlug, className }: PodcastActivityFeedV2Props) {
  const router = useRouter();
  const { activities, isLoading } = usePodcastActivity({ podcastId, limit: 30 });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const scrollPositionRef = useRef(0);
  const animationRef = useRef<number>(undefined);
  const [hoveredItem, setHoveredItem] = useState<PodcastActivity | null>(null);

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
    const speed = 30; // pixels per second

    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const deltaTime = currentTime - lastTime;
      lastTime = currentTime;

      const singleSetWidth = scrollContainer.scrollWidth / 3;
      scrollPositionRef.current += (speed * deltaTime) / 1000;
      if (scrollPositionRef.current >= singleSetWidth) {
        scrollPositionRef.current -= singleSetWidth;
      }
      scrollContainer.style.transform = `translateX(-${scrollPositionRef.current}px)`;

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [activities.length, isPaused]);

  const handleItemHover = (item: PodcastActivity | null) => {
    setHoveredItem(item);
    setIsPaused(Boolean(item));
  };

  const handleItemClick = (url: string) => {
    router.push(url);
  };

  // Show skeleton while loading
  if (isLoading) {
    return (
      <section className={cn("py-4", className)}>
        <div className="flex items-center gap-4 px-4 overflow-hidden">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm flex-shrink-0 animate-pulse"
            >
              <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700" />
              <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-gray-700" />
              <div className="w-3 h-3 bg-gray-200 dark:bg-gray-700" />
              <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-gray-700" />
              <div className="space-y-1">
                <div className="w-24 h-4 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="w-32 h-3 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (activities.length === 0) {
    return null;
  }

  return (
    <section className={cn("py-4", className)}>
      <div className="relative">
        {/* Hover card */}
        {hoveredItem && hoveredItem.detail && (
          <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50">
            <div className="w-80 bg-white dark:bg-gray-900 p-4 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <Avatar
                    src={hoveredItem.actor.image_url ? getHighResTwitterAvatar(hoveredItem.actor.image_url) : undefined}
                    alt={hoveredItem.actor.name}
                    fallback={hoveredItem.actor.name.slice(0, 2).toUpperCase()}
                    size="sm"
                    variant="hexagon"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-gray-900 dark:text-white truncate block">
                      {hoveredItem.actor.name}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {ACTIVITY_CONFIG[hoveredItem.type].label}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <div
                    className={cn(
                      "w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5",
                      ACTIVITY_CONFIG[hoveredItem.type].bgColor
                    )}
                  >
                    {(() => {
                      const Icon = ACTIVITY_CONFIG[hoveredItem.type].icon;
                      return <Icon className={cn("w-4 h-4", ACTIVITY_CONFIG[hoveredItem.type].iconColor)} />;
                    })()}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                      {hoveredItem.detail}
                    </p>
                    {hoveredItem.target.name && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        Re: <span className="font-medium">{hoveredItem.target.name}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-gray-200 dark:border-gray-700/50">
                  <span className="text-xs text-gray-500" suppressHydrationWarning>
                    {formatTime(hoveredItem.created_at)} ago
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Carousel */}
        <div className="relative overflow-hidden">
          {/* Left fade - matches page background (white/gray-950) */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-white dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          {/* Right fade */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-4 py-1 px-4"
            style={{
              willChange: "transform",
            }}
          >
            {duplicatedActivities.map((item, index) => (
              <ActivityItem
                key={`${item.id}-${index}`}
                item={item}
                podcastSlug={podcastSlug}
                onHover={handleItemHover}
                onClick={handleItemClick}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default PodcastActivityFeedV2;
