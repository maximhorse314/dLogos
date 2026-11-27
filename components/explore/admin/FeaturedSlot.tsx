"use client";

import * as React from "react";
import Image from "next/image";
import { X, ChevronUp, ChevronDown, Plus } from "lucide-react";
import { cn } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import type { FeaturedDraftItem } from "./types";

interface FeaturedSlotProps {
  position: number;
  item: FeaturedDraftItem | null;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

export function FeaturedSlot({
  position,
  item,
  canMoveUp,
  canMoveDown,
  onAdd,
  onRemove,
  onMoveUp,
  onMoveDown,
}: FeaturedSlotProps) {
  if (!item) {
    return (
      <button
        type="button"
        onClick={onAdd}
        className={cn(
          "relative aspect-[4/5] flex flex-col items-center justify-center gap-2",
          "rounded-2xl border-2 border-dashed",
          "border-gray-300 dark:border-dld-white/10",
          "hover:border-dld-violet hover:bg-dld-violet/5",
          "text-gray-500 dark:text-gray-400 transition-colors",
        )}
        aria-label={`Add nomination to slot ${position}`}
      >
        <span className="absolute top-2 left-2 text-[10px] font-semibold text-gray-400">
          #{position}
        </span>
        <Plus className="w-6 h-6" />
        <span className="text-xs font-medium">Add nomination</span>
      </button>
    );
  }

  const speakerImg = item.nominee_image_url
    ? (imageUrlOr(item.nominee_image_url) ?? "/defaultProfile.jpg")
    : "/defaultProfile.jpg";
  const podImg = item.podcast_image_url
    ? (imageUrlOr(item.podcast_image_url) ?? "/defaultProfile.jpg")
    : "/defaultProfile.jpg";
  const displayName = item.nominee_display_name || item.x_handle;
  const podcastName = item.podcast_name || "Podcast";

  return (
    <div
      className={cn(
        "relative aspect-[4/5] rounded-2xl border border-gray-200 dark:border-dld-white/10",
        "bg-white dark:bg-dld-white/[0.03] overflow-hidden",
        "flex flex-col items-center justify-center px-3 py-4 gap-3",
      )}
    >
      <span className="absolute top-2 left-2 text-[10px] font-semibold text-gray-400">
        #{item.position}
      </span>

      <div className="absolute top-2 right-2 flex items-center gap-1">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={!canMoveUp}
          className="p-1 rounded text-gray-500 hover:bg-gray-100 dark:hover:bg-dld-white/5 disabled:opacity-30"
          aria-label="Move up"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={!canMoveDown}
          className="p-1 rounded text-gray-500 hover:bg-gray-100 dark:hover:bg-dld-white/5 disabled:opacity-30"
          aria-label="Move down"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
          aria-label="Remove"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2 mt-4">
        <div className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
          <div className="w-12 h-12 rounded-full bg-white dark:bg-gray-950 p-[2px]">
            <Image
              src={speakerImg}
              alt={displayName}
              width={96}
              height={96}
              className="w-full h-full object-cover rounded-full"
            />
          </div>
        </div>
        <div
          className="rounded-lg p-[2px]"
          style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
        >
          <div className="w-12 h-12 rounded-md p-[2px] bg-white dark:bg-[#0e0b16]">
            <Image
              src={podImg}
              alt={podcastName}
              width={96}
              height={96}
              className="w-full h-full object-cover rounded"
            />
          </div>
        </div>
      </div>

      <div className="text-center">
        <div className="text-xs font-semibold text-gray-900 dark:text-white truncate max-w-[140px]">
          {displayName}
        </div>
        <div className="text-[10px] text-gray-500 truncate max-w-[140px]">
          on {podcastName}
        </div>
      </div>
    </div>
  );
}
