"use client";

import React from "react";
import { Share2 } from "lucide-react";
import type { DebateData, Side } from "./types";
import { sideGradient } from "./sideTokens";

interface MobileBottomBarProps {
  data: DebateData;
  committedSide: Side | null;
  onPickSide: (side: Side) => void;
  onOpenShare: () => void;
}

export function MobileBottomBar({
  data,
  committedSide,
  onPickSide,
  onOpenShare,
}: MobileBottomBarProps) {
  if (committedSide) {
    const speaker = committedSide === "A" ? data.speakerA : data.speakerB;
    const gradient = sideGradient(committedSide);
    return (
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-neutral-200 bg-white px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950 sm:hidden">
        <button
          type="button"
          onClick={() => onPickSide(committedSide)}
          className="flex-1 rounded-lg px-4 py-3 text-sm font-bold text-white"
          style={{ background: gradient }}
        >
          Locked in for {speaker.name.split(" ")[0]} · + Add more
        </button>
        <button
          type="button"
          onClick={onOpenShare}
          aria-label="Share your side"
          className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
        >
          <Share2 className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t border-neutral-200 bg-white px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950 sm:hidden">
      <button
        type="button"
        onClick={() => onPickSide("A")}
        className="rounded-lg px-3 py-3 text-sm font-bold text-white"
        style={{ background: sideGradient("A") }}
      >
        Back {data.speakerA.name.split(" ")[0]}
      </button>
      <button
        type="button"
        onClick={() => onPickSide("B")}
        className="rounded-lg px-3 py-3 text-sm font-bold text-white"
        style={{ background: sideGradient("B") }}
      >
        Back {data.speakerB.name.split(" ")[0]}
      </button>
    </div>
  );
}
