"use client";

import React, { useState } from "react";
import { ChevronUp, MessageSquare, Share2 } from "lucide-react";
import type { V3Commentary } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

const XLogo = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const DlogosLogo = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
    <path d="M4 4h8a8 8 0 0 1 0 16H4V4zm4 3v10h4a5 5 0 0 0 0-10H8z" />
  </svg>
);

const InstagramLogo = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
  </svg>
);

const SOURCE_CONFIG: Record<string, { icon: React.FC; bg: string; color: string }> = {
  x: { icon: XLogo, bg: "bg-white/10", color: "text-white" },
  dlogos: { icon: DlogosLogo, bg: "bg-dld-violet/15", color: "text-dld-violet" },
  instagram: { icon: InstagramLogo, bg: "bg-gradient-to-br from-pink-500/20 to-amber-500/20", color: "text-pink-400" },
};

interface V3FanCommentaryProps {
  commentary: V3Commentary[];
  onShare?: (context: ShareContext) => void;
}

export function V3FanCommentary({ commentary, onShare }: V3FanCommentaryProps) {
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);

  const displayed = showAll ? commentary : commentary.slice(0, 3);

  const handleUpvote = (id: string) => {
    setVotedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <V3SectionHeader
      title="What Listeners are Saying"
      subtitle="Observations from the community — vote to shape follow-up episodes"
    >
      <div className="space-y-3">
        {displayed.map((item) => {
          const isVoted = votedIds.has(item.id);
          return (
            <div key={item.id} className="p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10">
              <div className="flex items-start gap-3">
                {/* Source icon */}
                {(() => {
                  const src = SOURCE_CONFIG[item.source || "dlogos"] || SOURCE_CONFIG.dlogos;
                  const Icon = src.icon;
                  return (
                    <div className={`w-9 h-9 rounded-full ${src.bg} border border-gray-200 dark:border-dld-white/10 flex items-center justify-center ${src.color} flex-shrink-0`}>
                      <Icon />
                    </div>
                  );
                })()}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium text-gray-900 dark:text-white">{item.author.name}</span>
                    <span className="text-xs text-gray-400 dark:text-gray-600">{item.createdAt}</span>
                  </div>
                  <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed mb-2">{item.text}</p>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => handleUpvote(item.id)}
                      className={`flex items-center gap-1 text-xs transition-colors ${
                        isVoted ? "text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                      }`}
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      {item.upvotes + (isVoted ? 1 : 0)}
                    </button>
                    <button
                      onClick={() => onShare?.({ type: "commentary", text: item.text, authorName: item.author.name, upvotes: item.upvotes, tags: item.tags })}
                      className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5"
                      title="Share"
                    >
                      <Share2 className="w-3 h-3" />
                    </button>
                    {item.tags.map((tag) => (
                      <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {commentary.length > 3 && (
        <button
          onClick={() => setShowAll(!showAll)}
          className="mt-3 text-sm text-dld-violet hover:text-dld-violet/80 transition-colors block mx-auto"
        >
          {showAll ? "Show less" : `Show ${commentary.length - 3} more takes`}
        </button>
      )}

      {/* Share CTA */}
      <button className="mt-3 flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors mx-auto">
        <MessageSquare className="w-4 h-4" />
        + Share Your Take
      </button>
    </V3SectionHeader>
  );
}
