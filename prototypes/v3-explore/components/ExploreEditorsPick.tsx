"use client";

import React from "react";
import Link from "next/link";
import { Sparkles, ChevronUp, Share2, ArrowRight } from "lucide-react";
import { useHottestNominees } from "@/hooks/useHottestNominees";
import { TrendIndicator } from "@/prototypes/v3-dwarkesh/components/V3Shared";
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";
import {
  getNomineeName,
  getNomineeImage,
  getNominationHref,
  computeVelocity,
  generateEditorPickRationale,
} from "./helpers";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatCompactNumber } from "@/utils/utils";

interface ExploreEditorsPickProps {
  onShare?: (context: ShareContext) => void;
}

function Skeleton() {
  return (
    <div className="relative rounded-2xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 overflow-hidden animate-pulse">
      <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-gray-200 dark:bg-dld-white/5" />
      <div className="flex flex-col md:flex-row gap-6 p-6 sm:p-8 pl-8 sm:pl-10">
        <div className="flex-shrink-0 flex justify-center md:justify-start">
          <div className="w-24 h-24 rounded-full bg-gray-200 dark:bg-dld-white/5" />
        </div>
        <div className="flex-1 space-y-4">
          <div className="h-5 w-28 bg-gray-200 dark:bg-dld-white/5 rounded-full" />
          <div className="h-8 w-48 bg-gray-200 dark:bg-dld-white/5 rounded" />
          <div className="flex gap-2">
            <div className="h-5 w-16 bg-gray-200 dark:bg-dld-white/5 rounded-full" />
            <div className="h-5 w-20 bg-gray-200 dark:bg-dld-white/5 rounded-full" />
          </div>
          <div className="h-5 w-full bg-gray-200 dark:bg-dld-white/5 rounded" />
          <div className="h-5 w-3/4 bg-gray-200 dark:bg-dld-white/5 rounded" />
        </div>
      </div>
    </div>
  );
}

export function ExploreEditorsPick({ onShare }: ExploreEditorsPickProps) {
  const { nominations, isLoading } = useHottestNominees({
    limit: 1,
    sortBy: "top",
    includeNominee: true,
    includePodcast: true,
  });

  if (isLoading) {
    return (
      <V3SectionHeader title="Editor's Pick" subtitle="The nomination we can't stop talking about">
        <Skeleton />
      </V3SectionHeader>
    );
  }

  const nomination = nominations[0];
  if (!nomination) return null;

  const name = getNomineeName(nomination);
  const imageUrl = getNomineeImage(nomination);
  const href = getNominationHref(nomination);
  const velocity = computeVelocity(nomination);
  const rationale = generateEditorPickRationale(nomination);
  const voteCount = nomination.votes_count || 0;
  const podcastCount = nomination.podcast_count || 0;

  // Extract expertise tags from nominee bio
  const expertiseTags: string[] = nomination.nominee?.bio
    ? nomination.nominee.bio
        .split(/[.,;|/]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 2 && s.length < 40)
        .slice(0, 3)
    : [];

  const podcastName = nomination.podcast?.name;
  const podcastImage = nomination.podcast?.image_url
    ? imageUrlOr(nomination.podcast.image_url)
    : null;

  return (
    <V3SectionHeader title="Editor's Pick" subtitle="The nomination we can't stop talking about">
      <div className="relative rounded-2xl overflow-hidden bg-gradient-to-r from-dld-violet/[0.04] via-transparent to-transparent dark:from-dld-violet/[0.06]">
        {/* Animated gradient left border */}
        <div className="absolute left-0 top-0 bottom-0 w-1.5 animate-border-glow" style={{ background: "linear-gradient(180deg, #826BFF, #D4A853, #826BFF)" }} />

        {/* Card body */}
        <div className="rounded-2xl border border-gray-200 dark:border-dld-white/10 ml-1.5 bg-white/80 dark:bg-dld-white/[0.02] backdrop-blur-sm">
          <div className="flex flex-col md:flex-row gap-6 p-6 sm:p-8">
            {/* Left: Large avatar with gold ring */}
            <div className="flex-shrink-0 flex flex-col items-center md:items-start gap-3">
              <Link href={href} className="block group">
                <div className="w-24 h-24 rounded-full p-[3px] bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 shadow-[0_0_20px_rgba(251,191,36,0.25)] flex-shrink-0">
                  <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageUrl}
                      alt={name}
                      className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                </div>
              </Link>
            </div>

            {/* Right: Editorial content */}
            <div className="flex-1 min-w-0">
              {/* Editor's Pick badge */}
              <div className="mb-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gradient-to-r from-dld-gold1/20 to-dld-gold3/20 text-dld-gold2 border border-dld-gold2/30">
                  <Sparkles className="w-3.5 h-3.5" />
                  Editor&apos;s Pick
                </span>
              </div>

              {/* Name + Stats row */}
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <Link href={href} className="group">
                  <h3 className="font-author text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white group-hover:text-dld-violet transition-colors">
                    {name}
                  </h3>
                </Link>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1 text-dld-gold2">
                    <ChevronUp className="w-4 h-4" />
                    <span className="text-base font-bold">{formatCompactNumber(voteCount)}</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">votes</span>
                  </div>
                  <TrendIndicator direction={velocity.direction} delta={velocity.delta} />
                </div>
              </div>

              {/* Expertise tags */}
              {expertiseTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {expertiseTags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 text-xs rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Podcast context */}
              {podcastName && (
                <div className="flex items-center gap-2 mt-3">
                  {podcastImage && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={podcastImage}
                      alt={podcastName}
                      className="w-5 h-5 rounded object-cover"
                    />
                  )}
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    on{" "}
                    <span className="text-gray-700 dark:text-gray-300 font-medium">
                      {podcastName}
                    </span>
                  </span>
                </div>
              )}

              {/* Editorial rationale — styled as a quote */}
              <blockquote className="mt-4 text-base text-gray-600 dark:text-gray-300 leading-relaxed max-w-2xl border-l-0 pl-0 italic">
                &ldquo;{rationale}&rdquo;
              </blockquote>

              {/* Bottom row: badges + actions */}
              <div className="flex items-center gap-3 mt-5 flex-wrap">
                {/* Cross-podcast demand badge */}
                {podcastCount > 1 && (
                  <span className="px-2.5 py-0.5 text-[11px] rounded-full bg-dld-violet/10 text-dld-violet font-medium">
                    Nominated for {podcastCount} podcasts
                  </span>
                )}

                <div className="flex-1" />

                {/* Vote CTA */}
                <Link
                  href={href}
                  className="gradient-btn inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-white text-sm font-medium transition-all active:scale-[0.98]"
                >
                  <ChevronUp className="w-4 h-4" />
                  Vote
                </Link>

                {/* View */}
                <Link
                  href={href}
                  className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-600 dark:text-gray-400 text-sm font-medium transition-all hover:bg-gray-50 dark:hover:bg-dld-white/[0.08] hover:text-gray-900 dark:hover:text-white"
                >
                  View <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                {/* Share */}
                {onShare && (
                  <button
                    onClick={() =>
                      onShare({
                        type: "nominee",
                        name,
                        xHandle: nomination.x_handle ?? "",
                        field: expertiseTags[0] || "",
                        voteCount,
                        rank: 1,
                      })
                    }
                    className="p-2 rounded-lg text-gray-400 dark:text-gray-600 hover:text-dld-violet hover:bg-dld-violet/10 transition-colors"
                    title="Share"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </V3SectionHeader>
  );
}
