"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GlassCard, GoldRingAvatar } from "@/components/v3/V3Primitives";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { Text } from "@/components/ui/atoms/typography/Text";
import { useHottestNominees, HottestNomination } from "@/hooks/useHottestNominees";
import { generateDisplayName } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";

// ─── Types ──────────────────────────────────────────────────────────────────

interface TrendingSpeaker {
  x_handle: string;
  podcastCount: number;
  nomination: HottestNomination;
}

// ─── TrendingGuestsScroller ──────────────────────────────────────────────────

export function TrendingGuestsScroller() {
  const { nominations, isLoading } = useHottestNominees({
    sortBy: "trending",
    days: 30,
    limit: 20,
    includeNominee: true,
    includePodcast: false,
  });

  // Group by speaker x_handle, count unique podcast appearances, sort desc, take top 12
  const trendingSpeakers = React.useMemo<TrendingSpeaker[]>(() => {
    if (!nominations.length) return [];

    const byHandle = new Map<string, { count: number; nomination: HottestNomination }>();

    // handle-URL surface — X-less guests need slug URLs (docs/tech-debt.md)
    for (const nom of nominations.filter((n) => !!n.x_handle)) {
      const handle = nom.x_handle as string;
      if (!byHandle.has(handle)) {
        byHandle.set(handle, { count: 1, nomination: nom });
      } else {
        byHandle.get(handle)!.count += 1;
      }
    }

    return Array.from(byHandle.entries())
      .map(([x_handle, { count, nomination }]) => ({
        x_handle,
        podcastCount: count,
        nomination,
      }))
      .sort((a, b) => b.podcastCount - a.podcastCount)
      .slice(0, 12);
  }, [nominations]);

  if (!isLoading && trendingSpeakers.length === 0) return null;

  return (
    <section className="w-full mb-10">
      {/* Header */}
      <div className="flex items-end justify-between mb-5 sm:mb-8">
        <div>
          <h2 className="font-author font-bold text-3xl sm:text-4xl text-gray-900 dark:text-white leading-tight">
            Trending guests
          </h2>
          <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
            The speakers audiences want to hear from
          </p>
        </div>
        <Link href="/speakers" className="flex items-center gap-1 text-sm font-medium text-dld-violet hover:text-dld-violet/80 transition-colors whitespace-nowrap">
          View more <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Carousel */}
      <Carousel
        opts={{ align: "start", dragFree: true }}
        className="w-full"
        slidesToShow={2}
        responsive={{
          sm: { slidesToShow: 3, slidesToScroll: 1 },
          md: { slidesToShow: 4, slidesToScroll: 1 },
          lg: { slidesToShow: 5, slidesToScroll: 1 },
          xl: { slidesToShow: 6, slidesToScroll: 1 },
        }}
      >
        <CarouselContent>
          {isLoading
            ? Array.from({ length: 8 }).map((_, i) => (
                <CarouselItem key={i}>
                  <GlassCard hover={false} className="p-4 flex flex-col items-center gap-2 animate-pulse">
                    <div className="w-12 h-12 rounded-full bg-gray-200 dark:bg-white/10" />
                    <div className="h-3 w-20 rounded bg-gray-200 dark:bg-white/10" />
                    <div className="h-2.5 w-14 rounded bg-gray-200 dark:bg-white/10" />
                    <div className="h-2.5 w-10 rounded bg-gray-200 dark:bg-white/10" />
                  </GlassCard>
                </CarouselItem>
              ))
            : trendingSpeakers.map((speaker) => {
                const nominee = speaker.nomination.nominee;
                const displayName = generateDisplayName(
                  nominee
                    ? {
                        first_name: nominee.first_name ?? undefined,
                        last_name: nominee.last_name ?? undefined,
                        x_handle: nominee.x_handle ?? speaker.x_handle,
                      }
                    : { x_handle: speaker.x_handle }
                );
                const imageUrl = nominee?.image_url ?? null;
                const handle = nominee?.x_handle ?? speaker.x_handle;

                const speakerHandle = handle.replace(/^@/, "");

                return (
                  <CarouselItem
                    key={speaker.x_handle}
                  >
                    <Link href={profileUrl(speakerHandle)}>
                      <GlassCard className="p-4 flex flex-col items-center gap-2 text-center cursor-pointer">
                        <GoldRingAvatar
                          name={displayName}
                          imageUrl={imageUrl}
                          size="lg"
                        />
                        <Text
                          variant="bodyS"
                          className="font-bold text-gray-900 dark:text-white leading-tight line-clamp-1 w-full"
                        >
                          {displayName}
                        </Text>
                        <span className="font-mono text-[11px] text-gray-500 dark:text-gray-400 line-clamp-1 w-full">
                          @{speakerHandle}
                        </span>
                        <span className="font-mono text-xs text-dld-violet font-semibold">
                          {speaker.podcastCount}{" "}
                          {speaker.podcastCount === 1 ? "podcast" : "podcasts"}
                        </span>
                      </GlassCard>
                    </Link>
                  </CarouselItem>
                );
              })}
        </CarouselContent>
        <CarouselPrevious className="hidden md:flex" />
        <CarouselNext className="hidden md:flex" />
      </Carousel>
    </section>
  );
}
