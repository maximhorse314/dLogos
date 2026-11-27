"use client";

import React from "react";
import Link from "next/link";
import { TrendingUp, ArrowRight, ChevronUp, Sparkles } from "lucide-react";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import {
  RankBadge,
  TrendIndicator,
} from "@/prototypes/v3-dwarkesh/components/V3Shared";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  getNomineeName,
  getNomineeImage,
  getNominationHref,
  computeVelocity,
  generateNominationSnippet,
} from "./helpers";
import { formatCompactNumber } from "@/utils/utils";
import type { HottestNomination } from "@/hooks/useHottestNominees";

interface ExploreMomentumCardsProps {
  onVote?: (xHandle: string, podcastId: string) => void;
}

// --- Loading Skeleton ---

function MomentumSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex items-center gap-3 mb-6 sm:mb-8">
        <div className="w-5 h-5 rounded bg-gray-200 dark:bg-dld-white/10 animate-pulse" />
        <div className="h-8 w-48 rounded bg-gray-200 dark:bg-dld-white/10 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {/* Featured #1 skeleton */}
        <div className="md:row-span-2 rounded-2xl bg-gray-100 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 animate-pulse p-6 sm:p-8">
          <div className="flex flex-col items-center gap-4 pt-4">
            <div className="w-24 h-24 rounded-full bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-7 w-40 rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-5 w-24 rounded-full bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-4 w-full max-w-xs rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-4 w-3/4 max-w-xs rounded bg-gray-200 dark:bg-dld-white/10" />
            <div className="h-10 w-full rounded-lg bg-gray-200 dark:bg-dld-white/10 mt-4" />
          </div>
        </div>
        {/* #2 skeleton */}
        <div className="rounded-xl bg-gray-100 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 animate-pulse p-4 sm:p-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-dld-white/10 flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-32 rounded bg-gray-200 dark:bg-dld-white/10" />
              <div className="h-4 w-24 rounded bg-gray-200 dark:bg-dld-white/10" />
              <div className="h-3 w-full rounded bg-gray-200 dark:bg-dld-white/10" />
            </div>
          </div>
        </div>
        {/* #3 skeleton */}
        <div className="rounded-xl bg-gray-100 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 animate-pulse p-4 sm:p-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-dld-white/10 flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-5 w-32 rounded bg-gray-200 dark:bg-dld-white/10" />
              <div className="h-4 w-24 rounded bg-gray-200 dark:bg-dld-white/10" />
              <div className="h-3 w-full rounded bg-gray-200 dark:bg-dld-white/10" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Featured #1 Card ---

function FeaturedCard({
  nomination,
  onVote,
}: {
  nomination: HottestNomination;
  onVote?: (xHandle: string, podcastId: string) => void;
}) {
  const name = getNomineeName(nomination);
  const imageUrl = getNomineeImage(nomination);
  const href = getNominationHref(nomination);
  const velocity = computeVelocity(nomination);
  const snippet = generateNominationSnippet(nomination);
  const podcastCount = nomination.podcast_count || 0;
  const podcastImageUrl = imageUrlOr(nomination.podcast?.image_url, "/placeholder-podcast.png");

  const field = nomination.nominee?.bio
    ? nomination.nominee.bio.split(/[.,;]/)[0].trim().slice(0, 40)
    : null;

  return (
    <div className="md:row-span-2 featured-card-border p-[2px] rounded-2xl">
      <div className="relative rounded-[14px] bg-white dark:bg-[#0d0d0d] p-6 sm:p-8 flex flex-col h-full">
        {/* Rank badge - top left */}
        <div className="absolute top-4 left-4 z-10">
          <RankBadge rank={1} />
        </div>

        <div className="flex flex-col items-center text-center pt-4 pb-3">
          {/* Large avatar with gold glow ring */}
          <div className="p-[3px] bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 rounded-full shadow-[0_0_20px_rgba(251,191,36,0.3)]">
            <div className="w-24 h-24 rounded-full overflow-hidden bg-white dark:bg-[#0d0d0d] p-[2px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt={name}
                className="w-full h-full rounded-full object-cover"
              />
            </div>
          </div>

          {/* Name */}
          <h3 className="font-author text-2xl font-bold text-gray-900 dark:text-white mt-4 leading-tight">
            {name}
          </h3>

          {/* Expertise tag */}
          {field && (
            <span className="px-2.5 py-0.5 text-xs rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20 mt-2">
              {field}
            </span>
          )}
        </div>

        {/* Podcast */}
        <div className="flex items-center gap-2 justify-center mb-2">
          <div className="w-5 h-5 rounded overflow-hidden flex-shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={podcastImageUrl}
              alt={nomination.podcast?.name || ""}
              className="w-full h-full object-cover"
            />
          </div>
          <span className="text-sm text-gray-500 dark:text-gray-400 truncate">
            {nomination.podcast?.name || "Unknown podcast"}
          </span>
        </div>

        {/* AI snippet */}
        <p className="text-sm italic text-gray-500 dark:text-gray-400 text-center leading-relaxed mb-3 line-clamp-2">
          <Sparkles className="inline w-3.5 h-3.5 mr-1 -mt-0.5 text-dld-violet/60" />
          {snippet}
        </p>

        {/* Cross-podcast demand badge */}
        {podcastCount > 1 && (
          <div className="flex justify-center mb-3">
            <span className="px-2.5 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet font-medium">
              Nominated for {podcastCount} podcasts
            </span>
          </div>
        )}

        {/* Stats row: votes + velocity */}
        <div className="flex items-center justify-center gap-4 mb-5">
          <span className="text-base font-semibold text-gray-900 dark:text-white">
            {formatCompactNumber(nomination.votes_count || 0)} votes
          </span>
          <div className="flex items-center gap-1.5">
            <TrendIndicator
              direction={velocity.direction}
              delta={velocity.delta}
            />
            <span className="text-emerald-400 font-semibold text-sm">
              {velocity.label}
            </span>
          </div>
        </div>

        {/* CTAs */}
        <div className="mt-auto flex flex-col gap-2">
          <button
            onClick={(e) => {
              e.preventDefault();
              onVote?.(nomination.x_handle ?? "", nomination.top_podcast_id);
            }}
            className="gradient-btn w-full flex items-center justify-center gap-2 py-3 rounded-lg bg-dld-violet text-white text-sm font-semibold transition-all duration-200 hover:brightness-110 active:scale-[0.98]"
          >
            <ChevronUp className="w-4 h-4" />
            Vote
          </button>
          <Link
            href={href}
            className="flex items-center justify-center gap-1 text-sm text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors duration-200"
          >
            View profile <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

// --- Compact #2 / #3 Card ---

function CompactCard({
  nomination,
  rank,
  onVote,
}: {
  nomination: HottestNomination;
  rank: 2 | 3;
  onVote?: (xHandle: string, podcastId: string) => void;
}) {
  const name = getNomineeName(nomination);
  const imageUrl = getNomineeImage(nomination);
  const href = getNominationHref(nomination);
  const velocity = computeVelocity(nomination);
  const snippet = generateNominationSnippet(nomination);
  const podcastCount = nomination.podcast_count || 0;
  const podcastImageUrl = imageUrlOr(nomination.podcast?.image_url, "/placeholder-podcast.png");

  const field = nomination.nominee?.bio
    ? nomination.nominee.bio.split(/[.,;]/)[0].trim().slice(0, 40)
    : null;

  const ringClass =
    rank === 2
      ? "p-[2px] bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 rounded-full"
      : "p-[2px] bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 rounded-full";

  return (
    <div className="group relative rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 sm:p-5 transition-all duration-300 hover:border-gray-300 dark:hover:border-dld-white/20">
      {/* Rank badge - top left */}
      <div className="absolute top-3 left-3 z-10">
        <RankBadge rank={rank} />
      </div>

      <div className="flex items-start gap-4 pt-1 pl-6">
        {/* Avatar with medal ring */}
        <div className={ringClass}>
          <div className="w-16 h-16 rounded-full overflow-hidden bg-white dark:bg-[#0d0d0d] p-[2px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt={name}
              className="w-full h-full rounded-full object-cover"
            />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Name + Expertise */}
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-author text-lg font-bold text-gray-900 dark:text-white leading-tight">
              {name}
            </h3>
            {field && (
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20">
                {field}
              </span>
            )}
          </div>

          {/* Podcast */}
          <div className="flex items-center gap-1.5 mt-1">
            <div className="w-4 h-4 rounded overflow-hidden flex-shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={podcastImageUrl}
                alt={nomination.podcast?.name || ""}
                className="w-full h-full object-cover"
              />
            </div>
            <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {nomination.podcast?.name || "Unknown podcast"}
            </span>
          </div>

          {/* AI snippet */}
          <p className="text-xs italic text-gray-500 dark:text-gray-400 leading-relaxed mt-1.5 line-clamp-2">
            <Sparkles className="inline w-3 h-3 mr-0.5 -mt-0.5 text-dld-violet/60" />
            {snippet}
          </p>

          {/* Cross-podcast badge */}
          {podcastCount > 1 && (
            <span className="inline-block px-2 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet font-medium mt-1.5">
              Nominated for {podcastCount} podcasts
            </span>
          )}

          {/* Stats + Vote row */}
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-gray-900 dark:text-white">
                {formatCompactNumber(nomination.votes_count || 0)} votes
              </span>
              <div className="flex items-center gap-1">
                <TrendIndicator
                  direction={velocity.direction}
                  delta={velocity.delta}
                />
                <span className="text-emerald-400 font-semibold text-xs">
                  {velocity.label}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={(e) => {
                  e.preventDefault();
                  onVote?.(nomination.x_handle ?? "", nomination.top_podcast_id);
                }}
                className="flex items-center gap-1.5 bg-dld-violet text-white px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 hover:brightness-110 active:scale-[0.98]"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                Vote
              </button>
              <Link
                href={href}
                className="flex items-center gap-1 text-sm text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors duration-200"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Main Component ---

export function ExploreMomentumCards({ onVote }: ExploreMomentumCardsProps) {
  const { nominations, isLoading } = useHottestNominees({
    limit: 3,
    sortBy: "trending",
    includeNominee: true,
    includePodcast: true,
  });

  if (isLoading) {
    return <MomentumSkeleton />;
  }

  if (nominations.length === 0) return null;

  const [first, second, third] = nominations;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      {/* Section header */}
      <div className="flex items-center gap-3 mb-6 sm:mb-8">
        <TrendingUp className="w-5 h-5 text-dld-violet" />
        <h2 className="font-author text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
          Hot Right Now
        </h2>
      </div>

      {/* 2-column grid: featured #1 spans both rows, #2 and #3 stack */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {first && <FeaturedCard nomination={first} onVote={onVote} />}
        {second && (
          <CompactCard nomination={second} rank={2} onVote={onVote} />
        )}
        {third && <CompactCard nomination={third} rank={3} onVote={onVote} />}
      </div>
    </div>
  );
}
