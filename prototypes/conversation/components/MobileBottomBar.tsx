"use client";

import React from "react";
import { Share2, Wand2 } from "lucide-react";
import type { ConversationData } from "./types";

interface MobileBottomBarProps {
  data: ConversationData;
  votesCount: number;
  hasVoted: boolean;
  onVote: () => void;
  onShare: () => void;
}

export function MobileBottomBar({ data, votesCount, hasVoted, onVote, onShare }: MobileBottomBarProps) {
  // Sits directly above the fixed-bottom SectionNav (~44px tall) on mobile,
  // mirroring the real page's floating vote pill.
  return (
    <div className="fixed inset-x-0 bottom-[calc(2.75rem+env(safe-area-inset-bottom))] z-30 flex gap-2 border-t border-gray-200 bg-white px-3 py-3 dark:border-dld-white/10 dark:bg-[#090909] sm:hidden">
      {hasVoted ? (
        <button
          type="button"
          onClick={onShare}
          className="font-author flex flex-1 items-center justify-center gap-2 rounded-lg bg-dld-black py-3 text-sm font-bold text-dld-gold2 ring-2 ring-dld-gold3"
        >
          <Share2 className="h-4 w-4" aria-hidden />
          Voted — rally more
        </button>
      ) : (
        <button
          type="button"
          onClick={onVote}
          className="gradient-btn font-author relative flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-lg bg-dld-violet py-3 text-sm font-bold text-white active:scale-95"
        >
          <Wand2 className="h-4 w-4" aria-hidden />
          Add your voice · {votesCount.toLocaleString()}
        </button>
      )}
      <span className="sr-only">
        Vote for {data.speakerA.name} × {data.speakerB.name}
      </span>
    </div>
  );
}
