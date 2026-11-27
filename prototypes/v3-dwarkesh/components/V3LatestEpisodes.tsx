"use client";

import React, { useState } from "react";
import { Play, Pause, Clock, Calendar, Share2, Pencil, Star } from "lucide-react";
import type { V3Episode } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

interface V3LatestEpisodesProps {
  episodes: V3Episode[];
  onShare?: (context: ShareContext) => void;
  isAdmin?: boolean;
  onEditFeatured?: () => void;
}

export function V3LatestEpisodes({ episodes, onShare, isAdmin, onEditFeatured }: V3LatestEpisodesProps) {
  const [playingId, setPlayingId] = useState<string | null>(null);

  return (
    <V3SectionHeader
      title="Latest Episodes"
      rightContent={
        <div className="flex items-center gap-2">
          {isAdmin && onEditFeatured && (
            <button
              onClick={onEditFeatured}
              className="p-1.5 rounded-lg text-gray-400 hover:text-dld-violet hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              title="Edit featured episodes"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          <button className="text-xs text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
        </div>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {episodes.map((ep) => {
          const isPlaying = playingId === ep.id;
          return (
            <div key={ep.id} className={`rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border shadow-sm dark:shadow-none overflow-hidden hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors group ${ep.isFeatured ? "border-amber-300 dark:border-amber-600/40 ring-1 ring-amber-200/50 dark:ring-amber-700/30" : "border-gray-200 dark:border-dld-white/10"}`}>
              {/* Thumbnail / Play area */}
              <div className="relative h-32 bg-gradient-to-br from-dld-violet/20 to-dld-violet/5 flex items-center justify-center">
                {ep.isFeatured && (
                  <div className="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/90 text-white text-[10px] font-medium">
                    <Star className="w-2.5 h-2.5 fill-white" />
                    Featured
                  </div>
                )}
                <button
                  onClick={() => setPlayingId(isPlaying ? null : ep.id)}
                  className="w-12 h-12 rounded-full bg-white/80 dark:bg-dld-white/10 dark:backdrop-blur flex items-center justify-center text-gray-900 dark:text-white hover:bg-white dark:hover:bg-dld-white/20 transition-colors group-hover:scale-105"
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                </button>
                <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/60 text-xs text-gray-200 dark:text-gray-300">
                  {ep.duration}
                </div>
              </div>
              {/* Info */}
              <div className="p-4">
                <p className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2 mb-1">{ep.title}</p>
                <p className="text-xs text-dld-violet mb-2">with {ep.guestName}</p>
                <div className="flex items-center gap-3 text-xs text-gray-500">
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{ep.date}</span>
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{ep.duration}</span>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-gray-500 line-clamp-1 flex-1">{ep.description}</p>
                  <button
                    onClick={() => onShare?.({ type: "episode", title: ep.title, guestName: ep.guestName, date: ep.date, duration: ep.duration })}
                    className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1 flex-shrink-0 ml-2"
                    title="Share"
                  >
                    <Share2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </V3SectionHeader>
  );
}
