import React from "react";
import Image from "next/image";
import { Video, Mic, Play } from "lucide-react";
import { cn } from "@/utils/utils";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

interface TestimonialCardProps {
  mediaType: "video" | "audio";
  playbackId?: string | null;
  voterName: string;
  voterAvatarUrl?: string | null;
  duration?: number | null;
  comment?: string | null;
  onPlay: () => void;
  /** Compact mode for activity feeds — single row */
  compact?: boolean;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/**
 * Reusable card for displaying a video/audio testimonial.
 * Full mode: thumbnail/card with play overlay for grids.
 * Compact mode: inline row for activity feeds.
 */
export function TestimonialCard({
  mediaType,
  playbackId,
  voterName,
  voterAvatarUrl,
  duration,
  comment,
  onPlay,
  compact = false,
}: TestimonialCardProps) {
  const Icon = mediaType === "video" ? Video : Mic;
  const thumbnailUrl = mediaType === "video" && playbackId
    ? `https://image.mux.com/${playbackId}/thumbnail.jpg?width=400&height=225&time=1`
    : null;

  // ── Compact mode: inline row for activity feeds ──
  if (compact) {
    return (
      <button
        onClick={onPlay}
        className={cn(
          "flex items-center gap-2.5 px-3 py-2 rounded-lg w-full text-left transition-colors",
          "hover:bg-gray-50 dark:hover:bg-gray-800/50"
        )}
      >
        <div className="relative shrink-0">
          <HexagonVoterAvatar
            src={voterAvatarUrl || ""}
            alt={voterName}
            initials={voterName.slice(0, 2).toUpperCase()}
            size="sm"
          />
          <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-teal-500 flex items-center justify-center">
            <Icon className="w-2.5 h-2.5 text-white" />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-sm font-medium text-gray-900 dark:text-white truncate block">
            {voterName}
          </span>
          {comment && (
            <span className="text-xs text-gray-500 dark:text-gray-400 truncate block">
              {comment}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {duration != null && duration > 0 && (
            <span className="text-xs text-gray-400">{formatDuration(duration)}</span>
          )}
          <Play className="w-3.5 h-3.5 text-gray-400" />
        </div>
      </button>
    );
  }

  // ── Full mode: card with thumbnail for grids ──
  return (
    <button
      onClick={onPlay}
      className={cn(
        "group relative rounded-xl overflow-hidden transition-all",
        "border border-gray-200 dark:border-gray-800",
        "hover:border-violet-400 dark:hover:border-violet-500/60",
        "hover:shadow-md",
        "text-left w-full"
      )}
    >
      {/* Thumbnail / Audio visual */}
      {mediaType === "video" && thumbnailUrl ? (
        <div className="relative aspect-video bg-black">
          <Image
            src={thumbnailUrl}
            alt={`${voterName}'s testimonial`}
            fill
            className="object-cover"
            unoptimized
          />
          {/* Play overlay */}
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center">
              <Play className="w-5 h-5 text-gray-900 ml-0.5" />
            </div>
          </div>
          {/* Duration badge */}
          {duration != null && duration > 0 && (
            <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded">
              {formatDuration(duration)}
            </div>
          )}
        </div>
      ) : (
        <div className="relative aspect-video bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-900/20 dark:to-teal-800/20 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-full bg-teal-100 dark:bg-teal-800/40 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mic className="w-6 h-6 text-teal-600 dark:text-teal-400" />
            </div>
            {duration != null && duration > 0 && (
              <span className="text-sm font-medium text-teal-700 dark:text-teal-300">
                {formatDuration(duration)}
              </span>
            )}
          </div>
          {/* Play overlay */}
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-teal-500/90 flex items-center justify-center">
              <Play className="w-5 h-5 text-white ml-0.5" />
            </div>
          </div>
        </div>
      )}

      {/* Info bar */}
      <div className="px-3 py-2.5 bg-white dark:bg-gray-900">
        <div className="flex items-center gap-2">
          <HexagonVoterAvatar
            src={voterAvatarUrl || ""}
            alt={voterName}
            initials={voterName.slice(0, 2).toUpperCase()}
            size="xs"
          />
          <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
            {voterName}
          </span>
          <span className={cn(
            "ml-auto text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded-full",
            mediaType === "video"
              ? "bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400"
              : "bg-teal-100 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400"
          )}>
            {mediaType}
          </span>
        </div>
        {comment && (
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
            &ldquo;{comment}&rdquo;
          </p>
        )}
      </div>
    </button>
  );
}
