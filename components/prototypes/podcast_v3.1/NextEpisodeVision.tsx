"use client";

import React from "react";
import { ChevronLeft, ChevronRight, Users, MessageSquare, HelpCircle, ArrowRight } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  useCarousel,
} from "@/components/ui/carousel";
import { EpisodePossibilityCard } from "./EpisodePossibilityCard";
import type { V3_1EpisodePossibility, V3_1Countdown } from "./types";

interface NextEpisodeVisionProps {
  possibilities: V3_1EpisodePossibility[];
  countdown: V3_1Countdown;
  onVote?: (possibilityId: string) => void;
  onVoteQuestion?: (questionId: string) => void;
  onScrollTo?: (sectionId: string) => void;
  onViewAll?: () => void;
}

// ─── Carousel navigation arrows for the title row ───
function HeaderNav() {
  const { scrollPrev, scrollNext, canScrollPrev, canScrollNext } = useCarousel();
  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={scrollPrev}
        disabled={!canScrollPrev}
        className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        aria-label="Previous possibility"
      >
        <ChevronLeft className="w-4 h-4 text-gray-600 dark:text-gray-300" />
      </button>
      <button
        onClick={scrollNext}
        disabled={!canScrollNext}
        className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        aria-label="Next possibility"
      >
        <ChevronRight className="w-4 h-4 text-gray-600 dark:text-gray-300" />
      </button>
    </div>
  );
}

// ─── Slide indicator (pill-style dots) ───
function SlideIndicator() {
  const { api } = useCarousel();
  const [current, setCurrent] = React.useState(0);
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap());
    api.on("select", () => setCurrent(api.selectedScrollSnap()));
  }, [api]);

  if (count <= 1) return null;

  return (
    <div className="flex items-center justify-center gap-1.5 mt-4">
      {Array.from({ length: count }).map((_, i) => (
        <button
          key={i}
          className={`transition-all duration-300 rounded-full ${
            i === current
              ? "w-6 h-1.5 bg-dld-violet"
              : "w-1.5 h-1.5 bg-gray-300 dark:bg-white/20 hover:bg-gray-400 dark:hover:bg-white/40"
          }`}
          onClick={() => api?.scrollTo(i)}
          aria-label={`Go to possibility ${i + 1}`}
        />
      ))}
    </div>
  );
}

/** Compute votes gap for each possibility: how many votes to reach the next rank up */
function computeVotesGaps(possibilities: V3_1EpisodePossibility[]) {
  const sorted = [...possibilities].sort((a, b) => b.totalVotes - a.totalVotes);
  const gaps = new Map<string, { votesNeeded: number; targetRank: number } | null>();

  sorted.forEach((p, i) => {
    if (i === 0) {
      gaps.set(p.id, null);
    } else {
      const above = sorted[i - 1];
      gaps.set(p.id, {
        votesNeeded: above.totalVotes - p.totalVotes + 1,
        targetRank: i,
      });
    }
  });

  return gaps;
}

// ─── Main export ───
export function NextEpisodeVision({
  possibilities,
  countdown,
  onVote,
  onVoteQuestion,
  onScrollTo,
  onViewAll,
}: NextEpisodeVisionProps) {
  if (!possibilities.length) return null;

  const daysText = countdown.days === 1 ? "1 Day" : `${countdown.days} Days`;
  const votesGaps = computeVotesGaps(possibilities);

  return (
    <Carousel
      autoPlay
      autoPlayInterval={7000}
      stopOnMouseEnter
      slidesToShow={1}
      opts={{ loop: true }}
    >
      {/* Title row + carousel arrows far right */}
      <div className="flex items-start justify-between gap-4 mb-5 sm:mb-8">
        <div className="min-w-0">
          <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white leading-tight">
            Possible Next Episodes —{" "}
            <span className="text-dld-violet">Locks in {daysText}</span>
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
            Fans are shaping the next episode — <strong className="text-gray-700 dark:text-gray-200 font-semibold">vote</strong> and <strong className="text-gray-700 dark:text-gray-200 font-semibold">share</strong> to make it happen.
          </p>
        </div>
        <div className="flex-shrink-0 flex items-center gap-2">
          <button
            onClick={onViewAll ?? (() => onScrollTo?.("nominations"))}
            className="hidden sm:flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 hover:text-dld-violet transition-all text-gray-600 dark:text-gray-400 whitespace-nowrap"
          >
            View All
            <ArrowRight className="w-3 h-3" />
          </button>
          <HeaderNav />
        </div>
      </div>

      {/* Possibility carousel */}
      <CarouselContent>
        {possibilities.map((possibility) => (
          <CarouselItem key={possibility.id}>
            <EpisodePossibilityCard
              possibility={possibility}
              votesGap={votesGaps.get(possibility.id) ?? null}
              onVote={() => onVote?.(possibility.id)}
              onVoteQuestion={onVoteQuestion}
              onScrollTo={onScrollTo}
            />
          </CarouselItem>
        ))}
      </CarouselContent>

      {/* Slide indicator dots */}
      <SlideIndicator />

      {/* 3. CTA buttons — clarified labels */}
      <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
        <button
          onClick={() => onScrollTo?.("nominations")}
          className="px-5 py-2.5 rounded-full text-sm font-medium border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 hover:text-dld-violet transition-all text-gray-700 dark:text-gray-300 flex items-center justify-center gap-2"
        >
          <Users className="w-3.5 h-3.5 text-dld-violet" />
          See Fan-Nominated Guests
        </button>
        <button
          onClick={() => onScrollTo?.("topics")}
          className="px-5 py-2.5 rounded-full text-sm font-medium border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-teal-400/40 hover:text-teal-500 transition-all text-gray-700 dark:text-gray-300 flex items-center justify-center gap-2"
        >
          <MessageSquare className="w-3.5 h-3.5 text-teal-500" />
          See Community Topics
        </button>
        <button
          onClick={() => onScrollTo?.("topics")}
          className="px-5 py-2.5 rounded-full text-sm font-medium border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-amber-400/40 hover:text-amber-500 transition-all text-gray-700 dark:text-gray-300 flex items-center justify-center gap-2"
        >
          <HelpCircle className="w-3.5 h-3.5 text-amber-500" />
          See Suggested Questions
        </button>
      </div>
    </Carousel>
  );
}
