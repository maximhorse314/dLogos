"use client";

import React from "react";
import { MessageCircle, ArrowRight, Share2 } from "lucide-react";
import type { V3Dialogue } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

const TAG_COLORS: Record<string, string> = {
  amber: "bg-dld-gold2/15 text-dld-gold2 border-dld-gold2/20",
  blue: "bg-blue-500/15 text-blue-400 border-blue-500/20",
  purple: "bg-dld-violet/15 text-dld-violet border-dld-violet/20",
  rose: "bg-rose-500/15 text-rose-400 border-rose-500/20",
  green: "bg-emerald-500/15 text-emerald-400 border-emerald-500/20",
};

interface V3FanDialoguesProps {
  dialogues: V3Dialogue[];
  onShare?: (context: ShareContext) => void;
}

export function V3FanDialogues({ dialogues, onShare }: V3FanDialoguesProps) {
  return (
    <V3SectionHeader
      title="Fan Dialogues"
      subtitle="Active debates sparked by this show, tracked across Twitter, Reddit, and YouTube"
      rightContent={
        <button className="text-xs text-dld-violet hover:text-dld-violet/80 transition-colors flex items-center gap-1">
          View all <ArrowRight className="w-3 h-3" />
        </button>
      }
    >
      <div className="space-y-3">
        {dialogues.map((dialogue) => (
          <div key={dialogue.id} className="p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors cursor-pointer group">
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <MessageCircle className="w-4 h-4 text-dld-violet flex-shrink-0" />
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{dialogue.title}</h3>
                </div>
                {/* Tags */}
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {dialogue.tags.map((tag) => (
                    <span
                      key={tag.label}
                      className={`px-2 py-0.5 text-[10px] font-medium rounded-full border ${TAG_COLORS[tag.color] || TAG_COLORS.blue}`}
                    >
                      {tag.label}
                    </span>
                  ))}
                </div>
                {/* Participants + stats */}
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-1.5">
                    {dialogue.participants.slice(0, 4).map((p, i) => (
                      <div
                        key={i}
                        className="w-6 h-6 rounded-full bg-gradient-to-br from-dld-violet/40 to-dld-violet/20 border-2 border-white dark:border-gray-950 flex items-center justify-center text-[9px] text-gray-700 dark:text-gray-300 font-bold"
                      >
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                    ))}
                    {dialogue.participants.length > 4 && (
                      <div className="w-6 h-6 rounded-full bg-gray-100 dark:bg-dld-white/5 border-2 border-white dark:border-gray-950 flex items-center justify-center text-[9px] text-gray-500 dark:text-gray-400">
                        +{dialogue.participants.length - 4}
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-gray-500">{dialogue.replyCount} replies</span>
                  <span className="text-xs text-gray-400 dark:text-gray-600">&middot; {dialogue.lastActivity}</span>
                </div>
              </div>
              <div className="flex flex-col items-center gap-2 flex-shrink-0">
                <button
                  onClick={(e) => { e.stopPropagation(); onShare?.({ type: "dialogue", title: dialogue.title, replyCount: dialogue.replyCount, tags: dialogue.tags.map((t) => t.label) }); }}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                  title="Share"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                <ArrowRight className="w-4 h-4 text-gray-400 dark:text-gray-600 group-hover:text-dld-violet transition-colors" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </V3SectionHeader>
  );
}
