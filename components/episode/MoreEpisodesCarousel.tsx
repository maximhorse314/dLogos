"use client";

import React from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { episodePublicFetch } from "@/hooks/episodeApi";
import { episodeKeys } from "@/lib/queryKeys";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatMs } from "@/lib/episodes/time";
import { EpisodeSaveButton } from "@/components/episode/EpisodeSaveButton";
import type { RssEpisode } from "@/interfaces/podcast";

interface MoreEpisodesCarouselProps {
  podcastId: string;
  podcastSlug: string;
  podcastName: string;
  currentEpisodeId: string;
  /** Podcast artwork fallback for episodes without their own image. */
  podcastImage?: string | null;
}

type EpisodesResponse = { episodes: RssEpisode[]; pagination: { has_more: boolean } };

/**
 * "More from this show" — quick in-show navigation at the bottom of the
 * episode page. Only DB-synced episodes (they have slugs) are shown, so every
 * tile links to a real episode page.
 */
export function MoreEpisodesCarousel({
  podcastId,
  podcastSlug,
  podcastName,
  currentEpisodeId,
  podcastImage,
}: MoreEpisodesCarouselProps) {
  const { data } = useQuery({
    queryKey: episodeKeys.podcastEpisodes(podcastId),
    queryFn: () =>
      episodePublicFetch<EpisodesResponse>(
        `/api/v2/podcasts/${podcastId}/episodes-rss?page=1&limit=12`
      ),
    staleTime: 5 * 60_000,
  });

  const others = (data?.episodes ?? []).filter(
    (ep) => ep.slug && ep.id && ep.id !== currentEpisodeId
  );
  if (others.length === 0) return null;

  return (
    <section id="more-episodes" className="scroll-mt-28">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">
          More from {podcastName}
        </h2>
        <NextLink
          href={`/podcasts/${podcastSlug}#episodes`}
          className="text-xs font-medium text-dld-violet hover:underline"
        >
          View all →
        </NextLink>
      </div>
      <Carousel slidesToShow={3} slidesToScroll={3} className="w-full">
        <CarouselContent className="-ml-3">
          {others.map((ep) => (
            <CarouselItem key={ep.guid} className="pl-3">
              <NextLink href={`/podcasts/${podcastSlug}/episodes/${ep.slug}`}>
                <div className="group relative rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/40 transition-colors h-full">
                  <div className="relative aspect-square bg-gradient-to-br from-dld-violet/20 to-dld-violet/5">
                    {(ep.image_url || podcastImage) && (
                      <Image
                        src={imageUrlOr(ep.image_url || podcastImage || "")}
                        alt=""
                        fill
                        sizes="(min-width: 1024px) 240px, 45vw"
                        className="object-cover"
                      />
                    )}
                    {ep.id && (
                      <div className="absolute top-2 right-2 z-10">
                        <EpisodeSaveButton
                          episodeId={ep.id}
                          kind="favorite"
                          surface="episode_card"
                        />
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-semibold text-gray-900 dark:text-white line-clamp-2 group-hover:text-dld-violet transition-colors">
                      {ep.title}
                    </p>
                    {typeof ep.duration === "number" && (
                      <p className="mt-1 text-[11px] text-gray-500">
                        {formatMs(ep.duration * 1000)}
                      </p>
                    )}
                  </div>
                </div>
              </NextLink>
            </CarouselItem>
          ))}
        </CarouselContent>
        {/* Keep arrows inside the carousel — the default -left/right-12 bleeds
            into the sticky right rail on the episode page. */}
        <CarouselPrevious className="hidden sm:flex left-2" />
        <CarouselNext className="hidden sm:flex right-2" />
      </Carousel>
    </section>
  );
}
