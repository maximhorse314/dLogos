"use client";

import React from "react";
import { Heart, Play, Send, Star } from "lucide-react";
import { V3SectionHeader } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import type { DiscussionComment, EpisodeData } from "./types";
import { useEpisodePlayer } from "./playerContext";

function tsToSeconds(ts: string): number {
  const p = ts.split(":").map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
}

/** Compact read-only star rating shown next to a commenter. */
function CommentStars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center" title={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={`h-3 w-3 ${i <= rating ? "fill-dld-gold2 text-dld-gold2" : "fill-transparent text-gray-300 dark:text-gray-600"}`} />
      ))}
    </span>
  );
}

function CommentBlock({ c, depth = 0 }: { c: DiscussionComment; depth?: number }) {
  const { seek } = useEpisodePlayer();
  const [liked, setLiked] = React.useState(false);
  return (
    <div className={depth > 0 ? "ml-11 border-l border-gray-200 pl-4 dark:border-dld-white/10" : ""}>
      <div className="flex items-start gap-3 py-3">
        <div className="flex-shrink-0">
          <HexagonVoterAvatar src={c.anonymous ? null : c.avatar ?? null} alt={c.author} initials={c.initials} size="md" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-xs font-semibold ${c.anonymous ? "italic text-gray-500" : "text-gray-900 dark:text-white"}`}>{c.anonymous ? "Anonymous" : c.author}</span>
            {!c.anonymous && c.handle && <span className="text-[11px] text-gray-500">{c.handle}</span>}
            {c.rating != null && <CommentStars rating={c.rating} />}
            <span className="text-gray-300 dark:text-gray-700">·</span>
            <span className="text-[10px] text-gray-400">{c.timestamp}</span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-gray-700 dark:text-gray-300">{c.body}</p>
          <div className="mt-1.5 flex items-center gap-4">
            <button type="button" onClick={() => setLiked((v) => !v)} className={`inline-flex items-center gap-1 text-[11px] font-medium transition ${liked ? "text-rose-600 dark:text-rose-400" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"}`}>
              <Heart className={`h-3 w-3 ${liked ? "fill-current" : ""}`} />
              {c.likes + (liked ? 1 : 0)}
            </button>
            {c.atTimestamp && (
              <button type="button" onClick={() => seek(tsToSeconds(c.atTimestamp!))} className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 transition hover:text-dld-violet">
                <Play className="h-3 w-3" />
                {c.atTimestamp}
              </button>
            )}
            <button type="button" className="text-[11px] font-medium text-gray-500 transition hover:text-gray-900 dark:hover:text-white">Reply</button>
          </div>
        </div>
      </div>
      {c.replies?.map((r) => <CommentBlock key={r.id} c={r} depth={depth + 1} />)}
    </div>
  );
}

export function EpisodeDiscussionSection({ data }: { data: EpisodeData }) {
  const count = data.discussion.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);
  return (
    <section id="discussion" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="What fans are saying" subtitle={`${count} comments · timestamp your take`}>
        <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-dld-white/10 dark:bg-dld-white/[0.04]">
          <div className="h-8 w-8 flex-shrink-0 rounded-full bg-gradient-to-br from-teal-400 to-cyan-500" />
          <input placeholder="Add to the conversation…" className="flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white" />
          <Button variant="primary" size="sm" className="!h-8 !px-3 !text-xs">
            <Send className="h-3 w-3" />
            Post
          </Button>
        </div>
        <div className="mt-3 divide-y divide-gray-100 dark:divide-dld-white/5">
          {data.discussion.map((c) => (
            <CommentBlock key={c.id} c={c} />
          ))}
        </div>
      </V3SectionHeader>
    </section>
  );
}
