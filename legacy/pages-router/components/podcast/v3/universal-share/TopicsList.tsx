"use client";

import { ArrowUp, HelpCircle, Lightbulb } from "lucide-react";
import type { TopicItem } from "./types";

interface TopicsListProps {
  topics: TopicItem[];
  onUpvote: (topicId: string) => void;
  votedIds: Set<string>;
  label: string;
}

export default function TopicsList({
  topics,
  onUpvote,
  votedIds,
  label,
}: TopicsListProps) {
  const isSuggested = (t: TopicItem) => t.source === "ai" && t.upvotes === 0;
  const claimed = topics.filter(t => !isSuggested(t));
  const suggested = topics.filter(t => isSuggested(t));

  const renderItem = (topic: TopicItem, isSuggestedItem?: boolean) => {
    const hasVoted = votedIds.has(topic.id);
    return (
      <div
        key={topic.id}
        className={`flex gap-3 items-center p-2.5 rounded-xl transition-all ${
          isSuggestedItem
            ? "border border-dashed border-gray-300 dark:border-gray-700 hover:border-dld-gold2/40"
            : "border border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30"
        }`}
      >
        <button
          onClick={() => onUpvote(topic.id)}
          aria-pressed={hasVoted}
          title={hasVoted ? "Tap to remove your vote" : "Upvote"}
          className={`relative flex flex-col items-center justify-center min-w-[42px] py-2 px-1.5 rounded-xl transition-all border-2 group ${
            hasVoted
              ? "border-dld-gold2 bg-dld-gold1/10 dark:bg-dld-gold2/10 text-dld-goldInk shadow-md shadow-dld-gold1/25"
              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
          }`}
        >
          <ArrowUp className={`w-3.5 h-3.5 transition-transform group-hover:-translate-y-0.5 ${hasVoted ? "fill-current" : ""}`} />
          <span className="text-xs font-semibold mt-0.5">{topic.upvotes}</span>
        </button>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {topic.type === "question" ? (
            <HelpCircle className="w-4 h-4 text-violet-500 dark:text-violet-400 flex-shrink-0" />
          ) : (
            <Lightbulb className="w-4 h-4 text-amber-500 dark:text-amber-400 flex-shrink-0" />
          )}
          <span className="text-sm font-medium text-gray-900 dark:text-white leading-snug line-clamp-2">
            {topic.text}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      {claimed.length > 0 && (
        <>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{label}</p>
          <div className="space-y-2">{claimed.map(t => renderItem(t))}</div>
        </>
      )}
      {suggested.length > 0 && (
        <>
          <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider font-medium mt-3 mb-1">
            Suggested
          </p>
          <div className="space-y-2">{suggested.map(t => renderItem(t, true))}</div>
        </>
      )}
    </div>
  );
}
