"use client";

import React from "react";
import { Play, Eye, Share2 } from "lucide-react";
import type { V3Clip } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

interface V3HotClipsProps {
  clips: V3Clip[];
  onShare?: (context: ShareContext) => void;
}

export function V3HotClips({ clips, onShare }: V3HotClipsProps) {
  return (
    <V3SectionHeader title="Hot Clips">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {clips.map((clip) => (
          <div key={clip.id} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 overflow-hidden hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors group cursor-pointer">
            {/* Thumbnail */}
            <div className="relative h-28 bg-gradient-to-br from-dld-violet/10 to-gray-900 flex items-center justify-center">
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              <button className="w-10 h-10 rounded-full bg-dld-white/10 backdrop-blur flex items-center justify-center text-white hover:bg-dld-white/20 transition-colors group-hover:scale-110 z-10">
                <Play className="w-4 h-4 ml-0.5" />
              </button>
              <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-gray-300">
                {clip.duration}
              </span>
            </div>
            {/* Info */}
            <div className="p-3">
              <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-2 mb-1">{clip.title}</p>
              <p className="text-xs text-gray-500 mb-2">{clip.guestName}</p>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-600">
                  <Eye className="w-3 h-3" />
                  {formatCount(clip.playCount)} plays
                </div>
                <button
                  onClick={() => onShare?.({ type: "clip", title: clip.title, guestName: clip.guestName, playCount: clip.playCount })}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                  title="Share"
                >
                  <Share2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </V3SectionHeader>
  );
}
