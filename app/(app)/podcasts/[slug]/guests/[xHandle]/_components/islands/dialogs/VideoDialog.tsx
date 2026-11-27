"use client";

import dynamic from "next/dynamic";
import { Mic, X } from "lucide-react";
import { cn } from "@/utils/utils";
import { CopyVideoLinkButton } from "../../primitives/CopyVideoLinkButton";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { DialogProps } from "../ActionHost";

/**
 * Testimonial playback — the App Router copy of
 * `components/podcast/v2/TestimonialPlaybackDialog.tsx` (same markup: Mux
 * player for video, a styled `<audio>` for audio), fed from the clicked tile's
 * `data-*` attributes: `playbackId`, `mediaType`, `voterName`, and optionally
 * `voterAvatarUrl`, `comment`, `permalink` (shows a copy-link button), `videoId`.
 */

// The player is its own chunk, loaded when a video opens.
const MuxPlayer = dynamic(() => import("@mux/mux-player-react"), { ssr: false });

export default function VideoDialog({ data, onClose }: DialogProps) {
  if (!data.playbackId) return null;
  const mediaType = data.mediaType === "audio" ? "audio" : "video";
  const playbackId = data.playbackId;
  const voterName = data.voterName || "Supporter";
  const voterAvatarUrl = data.voterAvatarUrl || "";
  const comment = data.comment || null;
  const permalink = data.permalink || null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn("p-0 overflow-hidden", mediaType === "video" ? "max-w-3xl" : "max-w-md")}>
        <button onClick={onClose} className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors">
          <X className="w-4 h-4" />
        </button>

        {mediaType === "video" ? (
          <div className="w-full">
            <div className="relative aspect-video bg-black">
              <MuxPlayer
                playbackId={playbackId}
                accentColor="#7c3aed"
                autoPlay
                style={{ width: "100%", height: "100%" }}
                metadata={{ video_title: `${voterName}'s testimonial` }}
              />
            </div>

            <div className="px-5 py-4 bg-white dark:bg-gray-950">
              <div className="flex items-center gap-3">
                <HexagonVoterAvatar src={voterAvatarUrl} alt={voterName} initials={voterName.slice(0, 2).toUpperCase()} size="sm" />
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{voterName}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Video testimonial</p>
                </div>
                {permalink && <CopyLink permalink={permalink} videoId={data.videoId ?? ""} voterName={voterName} />}
              </div>
              {comment && <p className="mt-3 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">&ldquo;{comment}&rdquo;</p>}
            </div>
          </div>
        ) : (
          <div className="p-6">
            <div className="flex items-center gap-3 mb-5">
              <HexagonVoterAvatar src={voterAvatarUrl} alt={voterName} initials={voterName.slice(0, 2).toUpperCase()} size="md" />
              <div>
                <p className="text-base font-medium text-gray-900 dark:text-white">{voterName}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">Audio testimonial</p>
              </div>
              {permalink && <CopyLink permalink={permalink} videoId={data.videoId ?? ""} voterName={voterName} />}
            </div>

            <div className="bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-900/20 dark:to-teal-800/20 rounded-xl p-5 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-teal-100 dark:bg-teal-800/40 flex items-center justify-center">
                <Mic className="w-7 h-7 text-teal-600 dark:text-teal-400" />
              </div>
              <audio src={`https://stream.mux.com/${playbackId}/audio.m4a`} controls autoPlay className="w-full" />
            </div>

            {comment && <p className="mt-4 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">&ldquo;{comment}&rdquo;</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CopyLink({ permalink, videoId, voterName }: { permalink: string; videoId: string; voterName: string }) {
  return (
    <CopyVideoLinkButton
      permalink={permalink}
      videoId={videoId}
      voterName={voterName}
      className="ml-auto bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/10 dark:text-white dark:hover:bg-white/20"
    />
  );
}
