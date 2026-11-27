"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GlassCard, PodcastGradientBorder } from "@/components/v3/V3Primitives";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { Text } from "@/components/ui/atoms/typography/Text";
import { usePodcasts } from "@/hooks/usePodcasts";
import { PodcastImage } from "@/components/ui/PodcastImage";
import type { Podcast } from "@/interfaces/podcast";

// ─── TrendingPodcastsScroller ────────────────────────────────────────────────

interface TrendingPodcastsScrollerProps {
  fallbackPodcasts?: Podcast[];
}

export function TrendingPodcastsScroller({ fallbackPodcasts }: TrendingPodcastsScrollerProps = {}) {
  const { podcasts, isLoading } = usePodcasts({
    sortBy: "votes_count_period",
    days: 30,
    limit: 12,
    fallbackPodcasts,
  });

  if (!isLoading && podcasts.length === 0) return null;

  return (
    <section className="w-full mb-10">
      {/* Header */}
      <div className="flex items-end justify-between mb-5 sm:mb-8">
        <div>
          <h2 className="font-author font-bold text-3xl sm:text-4xl text-gray-900 dark:text-white leading-tight">
            Trending podcasts
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
            The shows with the most active fan demand
          </p>
        </div>
        <Link href="/podcasts" className="flex items-center gap-1 text-sm font-medium text-dld-violet hover:text-dld-violet/80 transition-colors whitespace-nowrap">
          View more <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Carousel */}
      <Carousel
        opts={{ align: "start", dragFree: true }}
        className="w-full"
        slidesToShow={1}
        responsive={{
          sm: { slidesToShow: 2, slidesToScroll: 1 },
          md: { slidesToShow: 3, slidesToScroll: 1 },
          lg: { slidesToShow: 4, slidesToScroll: 1 },
          xl: { slidesToShow: 5, slidesToScroll: 1 },
        }}
      >
        <CarouselContent>
          {isLoading
            ? Array.from({ length: 6 }).map((_, i) => (
                <CarouselItem key={i}>
                  <GlassCard hover={false} className="p-5 flex flex-col gap-3 animate-pulse">
                    {/* Top row skeleton */}
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-gray-200 dark:bg-white/10 flex-shrink-0" />
                      <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                        <div className="h-3 w-24 rounded bg-gray-200 dark:bg-white/10" />
                        <div className="h-2.5 w-16 rounded bg-gray-200 dark:bg-white/10" />
                      </div>
                    </div>
                    {/* Bottom row skeleton */}
                    <div className="flex items-center gap-3 pt-1 border-t border-gray-100 dark:border-white/[0.06]">
                      <div className="h-2.5 w-14 rounded bg-gray-200 dark:bg-white/10" />
                      <div className="h-2.5 w-10 rounded bg-gray-200 dark:bg-white/10" />
                    </div>
                  </GlassCard>
                </CarouselItem>
              ))
            : podcasts.map((podcast) => (
                <CarouselItem key={podcast.id}>
                  <Link href={`/podcasts/${podcast.slug}`}>
                  <GlassCard className="p-5 flex flex-col gap-3 cursor-pointer">
                    {/* Top row: artwork + name + host */}
                    <div className="flex items-center gap-3">
                      <PodcastGradientBorder>
                        <PodcastImage
                          src={podcast.image_url ?? ""}
                          alt={podcast.name}
                          width={40}
                          height={40}
                          className="w-10 h-10 rounded-lg object-cover"
                        />
                      </PodcastGradientBorder>
                      <div className="flex flex-col min-w-0 flex-1">
                        <Text
                          variant="bodyS"
                          className="font-bold text-gray-900 dark:text-white line-clamp-2 leading-snug"
                        >
                          {podcast.name}
                        </Text>
                        {podcast.host && (
                          <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400 line-clamp-1 mt-0.5">
                            {podcast.host}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Bottom row: nominations + votes */}
                    <div className="flex items-center gap-3 pt-2 border-t border-gray-100 dark:border-white/[0.06]">
                      <span className="font-mono text-xs font-semibold text-dld-violet">
                        {podcast.nominations_count ?? 0}{" "}
                        {(podcast.nominations_count ?? 0) === 1 ? "nomination" : "nominations"}
                      </span>
                      <span className="font-mono text-xs text-gray-400">
                        {podcast.votes_count ?? 0}{" "}
                        {(podcast.votes_count ?? 0) === 1 ? "vote" : "votes"}
                      </span>
                    </div>
                  </GlassCard>
                  </Link>
                </CarouselItem>
              ))}
        </CarouselContent>
        <CarouselPrevious className="hidden md:flex" />
        <CarouselNext className="hidden md:flex" />
      </Carousel>
    </section>
  );
}
