"use client";

import React from "react";
import Image from "next/image";
import { Lightbulb, HelpCircle, Play, Calendar, Tag, Sparkles, ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  useCarousel,
} from "@/components/ui/carousel";
import { GoldRingAvatar } from "@/components/v3/V3Primitives";
import { imageUrlOr } from "@/lib/images/renderable";
import type { V3_1ShowcaseEpisode } from "./types";

interface EpisodeShowcaseProps {
  episodes: V3_1ShowcaseEpisode[];
  onViewAll?: () => void;
}

// ─── Inline navigation arrows for the section header ───
function HeaderNav() {
  const { scrollPrev, scrollNext, canScrollPrev, canScrollNext } = useCarousel();
  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={scrollPrev}
        disabled={!canScrollPrev}
        className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        aria-label="Previous episode"
      >
        <ChevronLeft className="w-4 h-4 text-gray-600 dark:text-gray-300" />
      </button>
      <button
        onClick={scrollNext}
        disabled={!canScrollNext}
        className="w-8 h-8 flex items-center justify-center rounded-full border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
        aria-label="Next episode"
      >
        <ChevronRight className="w-4 h-4 text-gray-600 dark:text-gray-300" />
      </button>
    </div>
  );
}

// ─── Dot indicator (no arrows — those are in the header) ───
function SlideIndicator() {
  const { api } = useCarousel();
  // Read from the carousel itself; "select" moves the dot.
  const subscribe = (onChange: () => void) => {
    if (!api) return () => {};
    api.on("select", onChange);
    return () => {
      api.off("select", onChange);
    };
  };
  const current = React.useSyncExternalStore(subscribe, () => api?.selectedScrollSnap() ?? 0, () => 0);
  const count = React.useSyncExternalStore(subscribe, () => api?.scrollSnapList().length ?? 0, () => 0);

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
          aria-label={`Go to episode ${i + 1}`}
        />
      ))}
    </div>
  );
}

// ─── Insights (compact, for side panel) ───
function InsightsCompact({ insights }: { insights: Array<{ text: string; tags: string[] }> }) {
  const visible = insights.slice(0, 3);
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Lightbulb className="w-3.5 h-3.5 text-dld-goldInk" />
        <h4 className="text-xs font-semibold text-gray-900 dark:text-white uppercase tracking-wider">Key Takeaways</h4>
      </div>
      <ul className="space-y-2">
        {visible.map((insight, i) => (
          <li key={i} className="flex gap-2">
            <span className="flex-shrink-0 w-4 h-4 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-[9px] font-bold flex items-center justify-center mt-0.5">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed line-clamp-2">{insight.text}</p>
              {insight.tags.length > 0 && (
                <div className="flex items-center gap-1 mt-1">
                  <Tag className="w-2.5 h-2.5 text-gray-400 dark:text-gray-600" />
                  {insight.tags.map((tag) => (
                    <span key={tag} className="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 border border-gray-200 dark:border-gray-800">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Questions (compact, for side panel) ───
function QuestionsCompact({ questions }: { questions: Array<{ text: string }> }) {
  const visible = questions.slice(0, 3);
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
        <h4 className="text-xs font-semibold text-gray-900 dark:text-white uppercase tracking-wider">Still Unanswered</h4>
      </div>
      <ul className="space-y-1.5">
        {visible.map((q, i) => (
          <li key={i} className="flex gap-1.5 items-start">
            <span className="text-amber-400/60 mt-0.5 text-xs">?</span>
            <p className="text-xs text-gray-500 dark:text-gray-400 italic leading-relaxed line-clamp-2">{q.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Single slide ───
function ShowcaseSlide({ episode }: { episode: V3_1ShowcaseEpisode }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
      {/* Left: Full-bleed thumbnail — no outer card wrapper */}
      <div className="lg:col-span-3">
        <div className="relative aspect-video rounded-xl overflow-hidden bg-gray-900 border border-gray-200 dark:border-dld-white/10">
          <Image
            src={imageUrlOr(episode.thumbnailUrl)}
            alt={episode.title}
            fill
            className="object-cover object-top"
            sizes="(max-width: 1024px) 100vw, 60vw"
          />
          {/* Gradient overlays */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 35%, rgba(0,0,0,0.05) 60%, transparent 100%)",
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.3) 100%)",
            }}
          />

          {/* Shaped by fans badge — top-right, subtle glass style */}
          {episode.shapedByFans && (
            <div className="absolute top-3 right-3 z-10">
              <div className="bg-black/40 backdrop-blur-md border border-dld-violet/30 text-white text-[10px] sm:text-xs font-medium px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-dld-violet" />
                <span className="hidden sm:inline">Shaped by fans on</span> dLogos
              </div>
            </div>
          )}

          {/* Play button centered */}
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <button className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-all backdrop-blur-sm hover:scale-105">
              <Play className="w-6 h-6 sm:w-7 sm:h-7 ml-0.5" />
            </button>
          </div>

          {/* Duration badge */}
          <div className="absolute bottom-3 right-3 z-10">
            <span className="text-[11px] text-white/90 bg-black/60 backdrop-blur-sm px-2 py-1 rounded-md font-medium tabular-nums">
              {episode.duration}
            </span>
          </div>

          {/* Episode info overlay — title big & prominent */}
          <div className="absolute bottom-0 left-0 right-0 z-10 p-4 sm:p-5">
            <h3 className="font-author text-xl sm:text-2xl lg:text-3xl font-bold text-white leading-tight drop-shadow-lg line-clamp-2">
              {episode.title}
            </h3>
            <div className="flex items-center gap-2.5 mt-2">
              <GoldRingAvatar name={episode.guestName} imageUrl={episode.guestImage} size="sm" />
              <span className="text-sm sm:text-base font-medium text-white/90">{episode.guestName}</span>
              <span className="text-white/30">·</span>
              <span className="text-xs text-white/50 flex items-center gap-1">
                <Calendar className="w-3 h-3" />
                {episode.date}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Insights + Questions */}
      <div className="lg:col-span-2 flex flex-col gap-4 py-1">
        <InsightsCompact insights={episode.insights} />
        <QuestionsCompact questions={episode.unansweredQuestions} />
      </div>
    </div>
  );
}

// ─── Main export ───
export function EpisodeShowcase({ episodes, onViewAll }: EpisodeShowcaseProps) {
  if (!episodes.length) return null;

  return (
    <Carousel
      autoPlay
      autoPlayInterval={8000}
      stopOnMouseEnter
      slidesToShow={1}
      opts={{ loop: true }}
    >
      {/* Section header with arrows + View All far right */}
      <div className="flex items-start justify-between gap-4 mb-5 sm:mb-8">
        <div className="min-w-0">
          <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white leading-tight">
            Spotlight
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
            Key takeaways and open questions — some shaped by community votes
          </p>
        </div>
        <div className="flex-shrink-0 flex items-center gap-2">
          <button
            onClick={onViewAll}
            className="hidden sm:flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 hover:text-dld-violet transition-all text-gray-600 dark:text-gray-400 whitespace-nowrap"
          >
            View All
            <ArrowRight className="w-3 h-3" />
          </button>
          <HeaderNav />
        </div>
      </div>

      <CarouselContent>
        {episodes.map((episode) => (
          <CarouselItem key={episode.id}>
            <ShowcaseSlide episode={episode} />
          </CarouselItem>
        ))}
      </CarouselContent>
      <SlideIndicator />
    </Carousel>
  );
}
