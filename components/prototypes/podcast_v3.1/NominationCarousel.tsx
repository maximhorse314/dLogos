"use client";

import React, { useState } from "react";
import { UserPlus, ChevronDown, ChevronUp } from "lucide-react";
import { NominationCarouselCard } from "./NominationCarouselCard";
import type { NominationCardData } from "./types";

interface NominationCarouselProps {
  cards: NominationCardData[];
  onVote?: (xHandle: string) => void;
  onShare?: (card: NominationCardData) => void;
  onSuggestGuest?: () => void;
  onSuggestTopic?: () => void;
  onScrollToTopics?: () => void;
}

// Initial rows shown, and how many more rows are revealed on expand
const INITIAL_ROWS = 1; // 3 cards at desktop (1 row × 3 cols)
const EXTRA_ROWS   = 2; // 6 more cards max (2 rows × 3 cols)
const COLS         = 3;
const INITIAL_VISIBLE = INITIAL_ROWS * COLS; // 3
const MAX_VISIBLE     = (INITIAL_ROWS + EXTRA_ROWS) * COLS; // 9

export function NominationCarousel({
  cards,
  onVote,
  onShare,
  onSuggestGuest,
  onSuggestTopic,
  onScrollToTopics,
}: NominationCarouselProps) {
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
            <span className="text-dld-violet">Guests</span> to Invite Next
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
            Vote for who you want on the show &mdash; topics show what they&apos;d discuss.
          </p>
        </div>

        {/* Primary CTA — matches "Suggest a Topic" in topics section */}
        <button
          onClick={onSuggestGuest}
          className="flex-shrink-0 hidden sm:flex items-center gap-1.5 px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Nominate a Guest
        </button>
      </div>

      {/* Grid — 1 col mobile, 2 col sm, 3 col lg */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleCards.map((card) => (
          <NominationCarouselCard
            key={card.id}
            card={card}
            onVote={onVote}
            onShare={onShare}
            onSuggestTopic={onSuggestTopic}
            onScrollToTopics={onScrollToTopics}
          />
        ))}
      </div>

      {/* Show more / Show less */}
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

      {/* Mobile primary CTA */}
      <div className="flex justify-center mt-5 sm:hidden">
        <button
          onClick={onSuggestGuest}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
        >
          <UserPlus className="w-3.5 h-3.5" />
          Nominate a Guest
        </button>
      </div>
    </div>
  );
}
