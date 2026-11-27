"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  ChevronRight,
  Calendar,
  Clock,
  Play,
  Pause,
  Loader2,
} from "lucide-react";
import { cn } from "@/utils/utils";
import { useRssEpisodes } from "@/hooks/useRssEpisodes";
import type { RssEpisode } from "@/interfaces/podcast";

const EPISODES_PER_PAGE = 6;

/** Strip CDATA wrappers that may leak through from RSS parsing */
function stripCdata(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)]]>/g, "$1")
    .replace(/&lt;!\[CDATA\[([\s\S]*?)]]&gt;/g, "$1");
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

interface LatestEpisodesProps {
  podcastId: string;
  feedUrl?: string;
}

export function LatestEpisodes({ podcastId, feedUrl }: LatestEpisodesProps) {
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [page, setPage] = useState(1);
  const [allEpisodes, setAllEpisodes] = useState<RssEpisode[]>([]);
  const [playingGuid, setPlayingGuid] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { episodes: fetchedEpisodes, pagination, isLoading } = useRssEpisodes({
    podcastId,
    feedUrl,
    page,
    limit: EPISODES_PER_PAGE,
    enabled: !!feedUrl,
  });

  // Accumulate episodes across pages
  useEffect(() => {
    if (!isLoading && fetchedEpisodes.length > 0) {
      if (page === 1) {
        setAllEpisodes(fetchedEpisodes);
      } else {
        setAllEpisodes((prev) => {
          const existingGuids = new Set(prev.map((e) => e.guid));
          const newItems = fetchedEpisodes.filter(
            (e) => !existingGuids.has(e.guid)
          );
          return [...prev, ...newItems];
        });
      }
    }
  }, [fetchedEpisodes, page, isLoading]);

  const handlePlayToggle = useCallback((episode: RssEpisode) => {
    if (!episode.audio_url) return;

    if (playingGuid === episode.guid) {
      // Pause current
      audioRef.current?.pause();
      setPlayingGuid(null);
      return;
    }

    // Play new episode
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(episode.audio_url);
    audio.addEventListener("ended", () => setPlayingGuid(null));
    audio.addEventListener("error", () => setPlayingGuid(null));
    audio.play();
    audioRef.current = audio;
    setPlayingGuid(episode.guid);
  }, [playingGuid]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  if (!feedUrl) return null;

  // Don't render section at all if loaded and no episodes
  if (!isLoading && page === 1 && fetchedEpisodes.length === 0 && allEpisodes.length === 0) {
    return null;
  }

  return (
    <section>
      {/* Collapsible header */}
      <button
        onClick={() => setIsSectionOpen(!isSectionOpen)}
        className="flex items-center gap-3 group text-left mb-2"
      >
        <ChevronRight
          className={cn(
            "w-5 h-5 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200",
            isSectionOpen && "rotate-90"
          )}
        />
        <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors">
          Latest Episodes
        </h2>
      </button>

      {isSectionOpen && (
        <>
          <p className="font-dm-sans text-gray-500 dark:text-gray-400 mb-6">
            Recent episodes pulled from the RSS feed
          </p>

          {/* Loading skeleton */}
          {isLoading && allEpisodes.length === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: EPISODES_PER_PAGE }).map((_, i) => (
                <div
                  key={i}
                  className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 animate-pulse"
                >
                  <div className="h-4 w-3/4 bg-gray-200 dark:bg-gray-700 rounded mb-3" />
                  <div className="flex gap-3 mb-3">
                    <div className="h-3 w-20 bg-gray-200 dark:bg-gray-700 rounded" />
                    <div className="h-3 w-12 bg-gray-200 dark:bg-gray-700 rounded" />
                  </div>
                  <div className="h-3 w-full bg-gray-200 dark:bg-gray-700 rounded mb-1.5" />
                  <div className="h-3 w-2/3 bg-gray-200 dark:bg-gray-700 rounded" />
                </div>
              ))}
            </div>
          )}

          {/* Episode cards grid */}
          {allEpisodes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {allEpisodes.map((episode) => (
                <EpisodeCard
                  key={episode.guid}
                  episode={episode}
                  isPlaying={playingGuid === episode.guid}
                  onPlayToggle={handlePlayToggle}
                />
              ))}
            </div>
          )}

          {/* Load More */}
          {pagination?.has_more && (
            <div className="flex justify-center mt-6">
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={isLoading}
                className={cn(
                  "inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-medium",
                  "border border-gray-200 dark:border-gray-700",
                  "text-gray-700 dark:text-gray-300",
                  "hover:bg-gray-50 dark:hover:bg-gray-800",
                  "transition-colors",
                  isLoading && "opacity-50 cursor-not-allowed"
                )}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading...
                  </>
                ) : (
                  "Load More Episodes"
                )}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function EpisodeCard({
  episode,
  isPlaying,
  onPlayToggle,
}: {
  episode: RssEpisode;
  isPlaying: boolean;
  onPlayToggle: (episode: RssEpisode) => void;
}) {
  return (
    <div
      className={cn(
        "border rounded-lg p-4 transition-colors",
        isPlaying
          ? "border-purple-300 dark:border-purple-700 bg-purple-50/50 dark:bg-purple-900/10"
          : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
      )}
    >
      <div className="flex items-start gap-3">
        {/* Play/Pause button */}
        {episode.audio_url && (
          <button
            onClick={() => onPlayToggle(episode)}
            className={cn(
              "flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition-colors mt-0.5",
              isPlaying
                ? "bg-purple-600 text-white hover:bg-purple-700"
                : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
            )}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 ml-0.5" />
            )}
          </button>
        )}

        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-gray-900 dark:text-white text-sm leading-snug line-clamp-2 mb-1.5">
            {stripCdata(episode.title)}
          </h3>

          <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-400">
            {episode.date_published && (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(episode.date_published)}
              </span>
            )}
            {episode.duration && (
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatDuration(episode.duration)}
              </span>
            )}
          </div>

          {episode.description && (
            <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-1.5">
              {stripCdata(episode.description)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default LatestEpisodes;
