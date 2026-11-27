import React, { useState, useEffect, useRef } from "react";
import {
  DollarSign,
  HelpCircle,
  Wand2,
  MessageSquare,
  Share2,
  Lightbulb,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import type { ActivityCarouselProps, ActivityType } from "./ActivityCarousel.types";

// Map activity types to their icons and colors
const ACTIVITY_CONFIG: Record<
  ActivityType,
  { icon: LucideIcon; bgColor: string; iconColor: string; label: string }
> = {
  pledge: {
    icon: DollarSign,
    bgColor: "bg-green-50 dark:bg-green-500/10",
    iconColor: "text-green-600 dark:text-green-400",
    label: "Pledge",
  },
  question: {
    icon: HelpCircle,
    bgColor: "bg-blue-50 dark:bg-blue-500/10",
    iconColor: "text-blue-600 dark:text-blue-400",
    label: "Question",
  },
  vote: {
    icon: Wand2,
    bgColor: "bg-purple-50 dark:bg-purple-500/10",
    iconColor: "text-purple-600 dark:text-purple-400",
    label: "Vote",
  },
  comment: {
    icon: MessageSquare,
    bgColor: "bg-amber-50 dark:bg-amber-500/10",
    iconColor: "text-amber-600 dark:text-amber-400",
    label: "Comment",
  },
  share: {
    icon: Share2,
    bgColor: "bg-pink-50 dark:bg-pink-500/10",
    iconColor: "text-pink-600 dark:text-pink-400",
    label: "Share",
  },
  topic: {
    icon: Lightbulb,
    bgColor: "bg-orange-50 dark:bg-orange-500/10",
    iconColor: "text-orange-600 dark:text-orange-400",
    label: "Topic Suggestion",
  },
};

// Individual activity item component with hover card
const ActivityItem: React.FC<{
  item: ActivityCarouselProps["activities"][0];
  index: number;
  onHoverItem: (item: ActivityCarouselProps["activities"][0] | null) => void;
}> = ({ item, index, onHoverItem }) => {
  const config = ACTIVITY_CONFIG[item.type];
  const IconComponent = config.icon;

  return (
    <div
      key={`${item.id}-${index}`}
      className={cn(
        "flex items-center gap-3 px-4 py-3 rounded-xl",
        "bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm",
        "border border-gray-200 dark:border-dld-white/10",
        "shadow-sm dark:shadow-none flex-shrink-0",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-md dark:hover:shadow-none",
        item.detail && "cursor-pointer"
      )}
      onMouseEnter={() => onHoverItem(item.detail ? item : null)}
      onMouseLeave={() => onHoverItem(null)}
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

      {/* Avatar */}
      {item.isCelebrity ? (
        <div className="relative flex-shrink-0 w-9 h-9">
          <div className="absolute inset-[-2px] rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
          <div className="absolute inset-0 rounded-full bg-gray-950" />
          <div className="absolute inset-[3px] rounded-full overflow-hidden">
            <Avatar
              src={item.avatar || "/faces/default.png"}
              alt={item.name}
              size="sm"
              variant="circle"
              className="!ring-0 w-full h-full"
            />
          </div>
        </div>
      ) : (
        <div className="flex-shrink-0 w-9 h-9 flex items-center justify-center">
          <HexagonVoterAvatar
            src={item.avatar || "/faces/default.png"}
            alt={item.name}
            initials={item.name.slice(0, 2).toUpperCase()}
            size="sm"
          />
        </div>
      )}

      {/* Content */}
      <div className="flex flex-col min-w-0">
        <Text
          variant="bodyS"
          className="text-gray-900 dark:text-white font-medium whitespace-nowrap"
        >
          {item.name}
        </Text>
        <Text
          variant="captionS"
          className="text-gray-500 dark:text-gray-400 whitespace-nowrap"
        >
          {item.action}
        </Text>
      </div>

      {/* Time */}
      <Text
        variant="captionS"
        className="text-gray-400 dark:text-gray-500 ml-2 flex-shrink-0 whitespace-nowrap"
        suppressHydrationWarning
      >
        {item.time}
      </Text>

    </div>
  );
};

export const ActivityCarousel: React.FC<ActivityCarouselProps> = ({
  activities,
  autoPlayInterval = 30,
  className,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [scrollPosition, setScrollPosition] = useState(0);
  const animationRef = useRef<number>(undefined);
  const [hoveredItem, setHoveredItem] = useState<ActivityCarouselProps["activities"][0] | null>(null);

  // Duplicate activities for seamless loop (only if there are 3+ items)
  const duplicatedActivities = activities.length < 3 
    ? activities 
    : [...activities, ...activities, ...activities];

  // Smooth continuous scroll animation
  useEffect(() => {
    if (activities.length <= 1 || isPaused) return;

    const scrollContainer = scrollRef.current;
    if (!scrollContainer) return;

    let lastTime = 0;
    const speed = autoPlayInterval; // pixels per second

    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const deltaTime = currentTime - lastTime;
      lastTime = currentTime;

      setScrollPosition((prev) => {
        const newPosition = prev + (speed * deltaTime) / 1000;
        
        // Get the width of one set of items
        const singleSetWidth = scrollContainer.scrollWidth / 3;
        
        // Reset when we've scrolled past the first set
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
  }, [activities.length, autoPlayInterval, isPaused]);

  const handleItemHover = (item: ActivityCarouselProps["activities"][0] | null) => {
    setHoveredItem(item);
    setIsPaused(Boolean(item));
  };

  if (activities.length === 0) return null;

  return (
    <section className={cn("space-y-4 max-w-[calc(100vw-2rem)] md:max-w-none", className)}>
      <div className="relative">
        {/* Hover overlay pinned above the carousel */}
        {hoveredItem && hoveredItem.detail && (
          <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50">
            <div className="w-80 bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-md p-4 rounded-xl shadow-2xl dark:shadow-none border border-gray-200 dark:border-dld-white/10">
              <div className="space-y-3">
                {/* Header with avatar, name, and type badge */}
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0">
                    <HexagonVoterAvatar
                      src={hoveredItem.avatar || "/faces/default.png"}
                      alt={hoveredItem.name}
                      initials={hoveredItem.name.slice(0, 2).toUpperCase()}
                      size="sm"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-semibold text-gray-900 dark:text-white truncate block">{hoveredItem.name}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">{ACTIVITY_CONFIG[hoveredItem.type].label}</span>
                  </div>
                </div>
                
                {/* Detail content */}
                <div className="flex items-start gap-2.5">
                  <div className={cn("w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5", ACTIVITY_CONFIG[hoveredItem.type].bgColor)}>
                    {(() => {
                      const Icon = ACTIVITY_CONFIG[hoveredItem.type].icon;
                      return <Icon className={cn("w-4 h-4", ACTIVITY_CONFIG[hoveredItem.type].iconColor)} />;
                    })()}
                  </div>
                  <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">{hoveredItem.detail}</p>
                </div>
                
                {/* Timestamp */}
                <div className="flex items-center justify-end pt-2 border-t border-gray-100 dark:border-dld-white/5">
                  <span className="text-xs text-gray-500" suppressHydrationWarning>{hoveredItem.time}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Ticker-style carousel */}
        <div className="relative overflow-hidden">
          {/* Left fade gradient */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-white dark:from-[#0e0b16] to-transparent z-10 pointer-events-none" />

          {/* Right fade gradient */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-[#0e0b16] to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-4 py-1"
            style={{
              transform: `translateX(-${scrollPosition}px)`,
              willChange: "transform",
            }}
          >
            {duplicatedActivities.map((item, index) => (
              <ActivityItem
                key={`${item.id}-${index}`}
                item={item}
                index={index}
                onHoverItem={handleItemHover}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ActivityCarousel;
