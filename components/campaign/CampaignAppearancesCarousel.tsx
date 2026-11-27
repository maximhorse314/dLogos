"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Play, Clock, Podcast } from "lucide-react";
import { cn } from "@/utils/utils";
import { Text } from "@/components/ui/atoms/typography/Text";
import { useCampaignAppearances } from "@/hooks/useCampaignData";
import type { CampaignAppearance } from "@/interfaces/campaign";
import Image from "next/image";
import Link from "next/link";

interface CampaignAppearancesCarouselProps {
  campaignSlug: string;
  className?: string;
  autoPlaySpeed?: number;
}

// Format timestamp seconds to MM:SS or HH:MM:SS
const formatTimestamp = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

// Format duration for display
const formatDuration = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);

  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return `${mins} min`;
};

// Individual appearance card component
const AppearanceCard: React.FC<{
  appearance: CampaignAppearance;
  index: number;
  onHover: (isPaused: boolean) => void;
}> = ({ appearance, index, onHover }) => {
  const audioUrl = useMemo(() => {
    if (!appearance.episode_audio_url) return null;

    // Add timestamp to audio URL if it's a segment
    if (!appearance.is_full_episode && appearance.start_timestamp_seconds) {
      const url = new URL(appearance.episode_audio_url);
      url.hash = `t=${appearance.start_timestamp_seconds}`;
      return url.toString();
    }
    return appearance.episode_audio_url;
  }, [appearance]);

  return (
    <div
      key={`${appearance.id}-${index}`}
      className={cn(
        "flex items-center gap-3 px-4 py-3 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-100 dark:border-gray-800",
        "shadow-sm flex-shrink-0",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-md",
        "min-w-[320px] max-w-[360px]"
      )}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      {/* Podcast Image */}
      <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 bg-gray-100 dark:bg-gray-800">
        {appearance.episode_image_url || appearance.podcast_image_url ? (
          <Image
            src={appearance.episode_image_url || appearance.podcast_image_url || ""}
            alt={appearance.podcast_name}
            fill
            className="object-cover"
            sizes="56px"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Podcast className="w-6 h-6 text-gray-400" />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 space-y-1">
        {/* Podcast Name */}
        <Link
          href={`/podcasts/${appearance.podcast_slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="block hover:underline"
        >
          <Text
            variant="captionS"
            className="text-orange-600 dark:text-orange-400 font-medium truncate"
          >
            {appearance.podcast_name}
          </Text>
        </Link>

        {/* Episode Title */}
        <Text
          variant="bodyS"
          className="text-gray-900 dark:text-white font-medium line-clamp-2 leading-tight"
        >
          {appearance.episode_name || "Episode"}
        </Text>

        {/* Badge and Duration */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Full Episode or Timestamp Badge */}
          {appearance.is_full_episode ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-xs font-medium">
              <Clock className="w-3 h-3" />
              Full Episode
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 text-xs font-medium">
              <Clock className="w-3 h-3" />
              {formatTimestamp(appearance.start_timestamp_seconds || 0)}
              {appearance.end_timestamp_seconds && (
                <> - {formatTimestamp(appearance.end_timestamp_seconds)}</>
              )}
            </span>
          )}

          {/* Duration */}
          {appearance.episode_duration && (
            <Text variant="captionS" className="text-gray-400 dark:text-gray-500">
              {formatDuration(appearance.episode_duration)}
            </Text>
          )}
        </div>
      </div>

      {/* Play Button */}
      {audioUrl && (
        <a
          href={audioUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0",
            "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400",
            "hover:bg-orange-200 dark:hover:bg-orange-900/50 transition-colors"
          )}
          onClick={(e) => e.stopPropagation()}
        >
          <Play className="w-5 h-5 ml-0.5" />
        </a>
      )}
    </div>
  );
};

export function CampaignAppearancesCarousel({
  campaignSlug,
  className,
  autoPlaySpeed = 30,
}: CampaignAppearancesCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [scrollPosition, setScrollPosition] = useState(0);
  const animationRef = useRef<number>(undefined);

  // Fetch appearances
  const { appearances, isLoading } = useCampaignAppearances(campaignSlug, {
    limit: 20,
  });

  // Duplicate appearances for seamless loop
  const duplicatedAppearances = useMemo(
    () => [...appearances, ...appearances, ...appearances],
    [appearances]
  );

  // Smooth continuous scroll animation
  useEffect(() => {
    if (appearances.length <= 1 || isPaused) return;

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
  }, [appearances.length, autoPlaySpeed, isPaused]);

  // Handle hover to pause
  const handleHover = useCallback((paused: boolean) => {
    setIsPaused(paused);
  }, []);

  if (isLoading) {
    return (
      <div className={cn("py-4", className)}>
        <div className="flex h-20 items-center justify-center space-x-2">
          <div className="h-3 w-3 bg-orange-300 dark:bg-orange-700 rounded-full animate-pulse" />
          <div className="h-3 w-3 bg-orange-300 dark:bg-orange-700 rounded-full animate-pulse delay-150" />
          <div className="h-3 w-3 bg-orange-300 dark:bg-orange-700 rounded-full animate-pulse delay-300" />
        </div>
      </div>
    );
  }

  if (appearances.length === 0) {
    return null;
  }

  return (
    <div className={cn("py-2", className)}>
      <div className="relative">
        {/* Ticker-style carousel */}
        <div className="relative overflow-hidden">
          {/* Left fade gradient */}
          <div className="absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r from-white dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          {/* Right fade gradient */}
          <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-gray-950 to-transparent z-10 pointer-events-none" />

          <div
            ref={scrollRef}
            className="flex items-center gap-4 py-2 px-4"
            style={{
              transform: `translateX(-${scrollPosition}px)`,
              willChange: "transform",
            }}
          >
            {duplicatedAppearances.map((appearance, index) => (
              <AppearanceCard
                key={`${appearance.id}-${index}`}
                appearance={appearance}
                index={index}
                onHover={handleHover}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CampaignAppearancesCarousel;
