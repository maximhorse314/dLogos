"use client";

import React from "react";
import Link from "next/link";
import { usePodcasts } from "@/hooks/usePodcasts";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatCompactNumber } from "@/utils/utils";
import { hasRecentEpisode } from "./helpers";

interface ExplorePodcastGridProps {
  onShare?: (context: ShareContext) => void;
}

function SkeletonCard() {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] overflow-hidden animate-pulse">
      <div className="aspect-square bg-gray-200 dark:bg-dld-white/5" />
      <div className="p-4 space-y-2">
        <div className="h-4 w-3/4 bg-gray-200 dark:bg-dld-white/5 rounded" />
        <div className="h-3 w-full bg-gray-200 dark:bg-dld-white/5 rounded" />
        <div className="h-3 w-1/2 bg-gray-200 dark:bg-dld-white/5 rounded" />
      </div>
    </div>
  );
}

function AvatarStack({
  nominees,
}: {
  nominees: Array<{ image_url?: string; x_handle?: string }>;
}) {
  const visible = nominees.slice(0, 3);
  return (
    <div className="flex -space-x-2">
      {visible.map((nom, i) => {
        const src = imageUrlOr(nom.image_url, "/placeholder-avatar.png");
        return (
          <div
            key={nom.x_handle || i}
            className="w-7 h-7 rounded-full border-2 border-white dark:border-[#090909] overflow-hidden bg-gray-200 dark:bg-gray-800"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              className="w-full h-full object-cover"
            />
          </div>
        );
      })}
    </div>
  );
}

export function ExplorePodcastGrid({ onShare }: ExplorePodcastGridProps) {
  const { podcasts, isLoading } = usePodcasts({
    sortBy: "votes_count_period",
    limit: 4,
    days: 7,
  });

  return (
    <V3SectionHeader
      title="Trending Podcasts"
      subtitle="Where fans are most active right now"
    >
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {podcasts.map((podcast) => {
              const isNew = hasRecentEpisode(podcast);
              const description = podcast.description
                ? podcast.description.length > 60
                  ? podcast.description.slice(0, 60) + "..."
                  : podcast.description
                : "";

              return (
                <Link
                  key={podcast.id}
                  href={`/podcasts/${podcast.slug}`}
                  className="group rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200 overflow-hidden"
                >
                  {/* Artwork */}
                  <div className="relative aspect-square overflow-hidden">
                    <PodcastImage
                      src={podcast.image_url || "/images/podcast-placeholder.png"}
                      alt={podcast.name}
                      width={400}
                      height={400}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    {/* New Episode badge */}
                    {isNew && (
                      <div className="absolute top-3 left-3">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 backdrop-blur-sm">
                          <span className="relative flex h-1.5 w-1.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                          </span>
                          New Episode
                        </span>
                      </div>
                    )}

                    {/* Top nominee avatar stack */}
                    {podcast.top_nominees && podcast.top_nominees.length > 0 && (
                      <div className="absolute bottom-3 right-3">
                        <AvatarStack
                          nominees={podcast.top_nominees.map((n) => ({
                            image_url: n.nominee?.image_url || n.image_url,
                            x_handle: n.x_handle,
                          }))}
                        />
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="p-4">
                    <h3 className="font-medium text-gray-900 dark:text-white line-clamp-2 leading-snug group-hover:text-dld-violet transition-colors">
                      {podcast.name}
                    </h3>
                    {description && (
                      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 line-clamp-2">
                        {description}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-gray-500">
                      {formatCompactNumber(podcast.votes_count || 0)} votes
                      {" · "}
                      {podcast.nominations_count || 0} nominees
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* View all link */}
          <div className="mt-6 text-center">
            <Link
              href="/podcasts"
              className="text-sm text-dld-violet hover:text-dld-violet/80 transition-colors"
            >
              View all podcasts &rarr;
            </Link>
          </div>
        </>
      )}
    </V3SectionHeader>
  );
}
