"use client";

import React, { useState } from "react";
import { PenLine, ChevronDown, ChevronUp } from "lucide-react";
import { TopicCard } from "./TopicCard";
import type { TopicCardData } from "./types";

interface TopicGridProps {
  cards: TopicCardData[];
  onAskQuestion?: (topicId: string) => void;
  onSuggestGuest?: () => void;
  onShare?: (card: TopicCardData) => void;
  onShareQuestion?: (topicId: string, questionId: string) => void;
  onSuggestTopic?: () => void;
  onScrollToNominations?: () => void;
}

const INITIAL_VISIBLE = 6;  // 2 rows × 3 cols
const MAX_VISIBLE     = 12; // 4 rows × 3 cols

export function TopicGrid({
  cards,
  onAskQuestion,
  onSuggestGuest,
  onShare,
  onShareQuestion,
  onSuggestTopic,
  onScrollToNominations,
}: TopicGridProps) {
  const [expanded, setExpanded] = useState(false);

  if (!cards.length) return null;

  const visibleCards = expanded
    ? cards.slice(0, MAX_VISIBLE)
    : cards.slice(0, INITIAL_VISIBLE);

  const canExpand = cards.length > INITIAL_VISIBLE;

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-5 sm:mb-6">
        <div className="min-w-0">
          <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white leading-tight">
            <span className="text-dld-violet">Topics</span> to Cover Next
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
            What should Tucker cover next? Explore topics and the guests who could discuss them.
          </p>
        </div>

        <button
          onClick={onSuggestTopic}
          className="flex-shrink-0 hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 whitespace-nowrap"
        >
          <PenLine className="w-3.5 h-3.5" />
          Suggest a Topic
        </button>
      </div>

      {/* Grid — sections align across cards in the same row via fixed-height zones */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleCards.map((card) => (
          <TopicCard
            key={card.id}
            card={card}
            onAskQuestion={onAskQuestion}
            onSuggestGuest={onSuggestGuest}
            onShare={onShare}
            onShareQuestion={onShareQuestion}
            onScrollToNominations={onScrollToNominations}
          />
        ))}
      </div>

      {/* Show more / Show less — no vignette, clean button */}
      {canExpand && (
        <div className="flex justify-center mt-6">
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
          >
            {expanded ? (
              <>Show less <ChevronUp className="w-3.5 h-3.5" /></>
            ) : (
              <>Show more <ChevronDown className="w-3.5 h-3.5" /></>
            )}
          </button>
        </div>
      )}

      {/* Mobile CTA */}
      <div className="flex justify-center mt-5 sm:hidden">
        <button
          onClick={onSuggestTopic}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
        >
          <PenLine className="w-3.5 h-3.5" />
          Suggest a Topic
        </button>
      </div>
    </div>
  );
}
