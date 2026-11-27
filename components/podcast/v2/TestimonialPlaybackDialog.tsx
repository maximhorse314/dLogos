import React from "react";
import dynamic from "next/dynamic";
import { X, Mic } from "lucide-react";
import { cn } from "@/utils/utils";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";

// Lazy load MuxPlayer to avoid SSR issues and reduce bundle size
const MuxPlayer = dynamic(() => import("@mux/mux-player-react"), { ssr: false });

interface TestimonialPlaybackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mediaType: "video" | "audio";
  playbackId: string;
  voterName: string;
  voterAvatarUrl?: string | null;
  comment?: string | null;
  duration?: number | null;
}

/**
 * Modal dialog for playing back a video or audio testimonial.
 * Video: MuxPlayer. Audio: styled <audio> with voter info.
 */
export function TestimonialPlaybackDialog({
  open,
  onOpenChange,
  mediaType,
  playbackId,
  voterName,
  voterAvatarUrl,
  comment,
}: TestimonialPlaybackDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(
        "p-0 overflow-hidden",
        mediaType === "video" ? "max-w-3xl" : "max-w-md"
      )}>
        {/* Close button */}
        <button
          onClick={() => onOpenChange(false)}
          className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {mediaType === "video" ? (
          // ── Video playback ──
          <div className="w-full">
            <div className="relative aspect-video bg-black">
              <MuxPlayer
                playbackId={playbackId}
                accentColor="#7c3aed"
                autoPlay
                style={{ width: "100%", height: "100%" }}
                metadata={{
                  video_title: `${voterName}'s testimonial`,
                }}
              />
            </div>

            {/* Voter info below video */}
            <div className="px-5 py-4 bg-white dark:bg-gray-950">
              <div className="flex items-center gap-3">
                <HexagonVoterAvatar
                  src={voterAvatarUrl || ""}
                  alt={voterName}
                  initials={voterName.slice(0, 2).toUpperCase()}
                  size="sm"
                />
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">
                    {voterName}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Video testimonial
                  </p>
                </div>
              </div>
              {comment && (
                <p className="mt-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  &ldquo;{comment}&rdquo;
                </p>
              )}
            </div>
          </div>
        ) : (
          // ── Audio playback ──
          <div className="p-6">
            {/* Voter header */}
            <div className="flex items-center gap-3 mb-5">
              <HexagonVoterAvatar
                src={voterAvatarUrl || ""}
                alt={voterName}
                initials={voterName.slice(0, 2).toUpperCase()}
                size="md"
              />
              <div>
                <p className="text-base font-medium text-gray-900 dark:text-white">
                  {voterName}
                </p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Audio testimonial
                </p>
              </div>
            </div>

            {/* Audio player */}
            <div className="bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-900/20 dark:to-teal-800/20 rounded-xl p-5 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-teal-100 dark:bg-teal-800/40 flex items-center justify-center">
                <Mic className="w-7 h-7 text-teal-600 dark:text-teal-400" />
              </div>
              <audio
                src={`https://stream.mux.com/${playbackId}/audio.m4a`}
                controls
                autoPlay
                className="w-full"
              />
            </div>

            {/* Comment/transcript */}
            {comment && (
              <p className="mt-4 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                &ldquo;{comment}&rdquo;
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
