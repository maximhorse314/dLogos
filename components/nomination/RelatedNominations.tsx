"use client";

import React from "react";
import Image from "next/image";
import NextLink from "next/link";
import { Loader2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import type { NominationCardData } from "@/lib/nomination/nominationCardData";

export type { NominationCardData };

interface NominationCardProps {
  nomination: NominationCardData;
  onVoteClick?: (nomination: NominationCardData) => void;
  isVoting?: boolean;
  votingNominationId?: string | null;
}

// Individual nomination card component
const NominationCard: React.FC<NominationCardProps> = ({
  nomination,
  onVoteClick,
  isVoting,
  votingNominationId,
}) => {
  const isCurrentlyVoting = isVoting && votingNominationId === nomination.id;
  const firstName = nomination.speakerName.split(" ")[0];

  return (
    <NextLink href={nomination.href} className="block h-full">
      <div className="bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm border border-[#342249]/10 dark:border-dld-white/[0.07] rounded-2xl overflow-hidden h-full flex flex-col group hover:border-dld-violet/25 dark:hover:border-dld-violet/20 hover:-translate-y-1 hover:shadow-[0_12px_28px_rgba(37,22,51,0.10)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all duration-300 cursor-pointer">
        <div className="px-5 pt-6 pb-5 flex flex-col flex-1">
          {/* Images with arrow */}
          <div className="flex items-center justify-center gap-4 mb-5">
            {/* Speaker image with gold ring */}
            <div className="rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md shadow-black/5 dark:shadow-dld-gold2/10 group-hover:shadow-lg group-hover:shadow-dld-gold2/25 transition-shadow duration-300">
              <div className="w-14 h-14 rounded-full bg-white dark:bg-gray-950 p-[2px]">
                <Image
                  src={nomination.speakerImage}
                  alt={nomination.speakerName}
                  width={56}
                  height={56}
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
            </div>

            <BlinkerArrow size="md" direction="right" duration={4000} />

            {/* Podcast image with purple gradient border */}
            <div
              className="rounded-xl p-[2px] shadow-md shadow-black/5 dark:shadow-dld-violet/10 group-hover:shadow-lg group-hover:shadow-dld-violet/25 transition-shadow duration-300"
              style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              <div className="w-14 h-14 rounded-[10px] p-[2px] bg-white dark:bg-[#0e0b16]">
                <Image
                  src={nomination.podcastImage}
                  alt={nomination.podcastName}
                  width={56}
                  height={56}
                  className="w-full h-full object-cover rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* Speaker name */}
          <h3 className="text-center text-[15px] font-semibold text-gray-900 dark:text-white leading-tight truncate">
            {nomination.speakerName}
          </h3>

          {/* Podcast name with purple gradient */}
          <p className="text-center text-[11px] text-gray-400 dark:text-gray-500 mt-1 truncate">
            on{" "}
            <span
              className="font-semibold bg-clip-text text-transparent"
              style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              {nomination.podcastName}
            </span>
          </p>

          {/* Vote count — big and prominent */}
          <div className="flex items-baseline justify-center gap-1.5 mt-4 mb-5">
            <span className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums tracking-tight">
              {nomination.votes.toLocaleString()}
            </span>
            <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide">
              {nomination.votes === 1 ? "vote" : "votes"}
            </span>
          </div>

          {/* CTA */}
          <button
            onClick={(e) => {
              if (onVoteClick) {
                e.preventDefault();
                onVoteClick(nomination);
              }
            }}
            disabled={isCurrentlyVoting}
            className="mt-auto w-full py-2.5 rounded-lg text-sm font-semibold font-author text-center transition-all duration-300 relative overflow-hidden bg-dld-violet/[0.08] text-dld-violet group-hover:bg-dld-violet group-hover:text-white group-hover:shadow-lg active:scale-[0.98] disabled:opacity-50"
          >
            {isCurrentlyVoting ? (
              <span className="flex items-center justify-center gap-1.5">
                <Loader2 className="w-4 h-4 animate-spin" />
                Voting...
              </span>
            ) : (
              `Vote for ${firstName}`
            )}
          </button>
        </div>
      </div>
    </NextLink>
  );
};

interface RelatedNominationsSectionProps {
  title: string;
  nominations: NominationCardData[];
  onVoteClick?: (nomination: NominationCardData) => void;
  isVoting?: boolean;
  votingNominationId?: string | null;
}

// Single carousel section
const RelatedNominationsSection: React.FC<RelatedNominationsSectionProps> = ({
  title,
  nominations,
  onVoteClick,
  isVoting,
  votingNominationId,
}) => {
  // Nothing to show for this speaker/podcast — don't render an empty
  // heading over a blank carousel (this is the common case: most nominees
  // only have one nomination, so "Where else should X appear?" has no data).
  if (nominations.length === 0) return null;

  // Only show navigation arrows if there are more than 3 items (since lg shows 3 at a time)
  const showNavigation = nominations.length > 3;

  // Determine if this is "More voices on" (podcast - purple) or "Where else should" (speaker - gold)
  const isMoreVoicesSection = title.toLowerCase().includes("more voices on");
  
  // Parse the title to highlight the podcast or speaker name - be flexible with string splitting
  let titleStart = "";
  let highlightedName = "";
  let titleEnd = "";

  if (isMoreVoicesSection) {
    // Split on "more voices on " (case insensitive) and take everything after it as the podcast name
    const lowerTitle = title.toLowerCase();
    const splitPoint = lowerTitle.indexOf("more voices on ");
    if (splitPoint !== -1) {
      const prefix = "More voices on ";
      titleStart = prefix;
      highlightedName = title.substring(splitPoint + prefix.length).trim();
      titleEnd = "";
    }
  } else if (title.toLowerCase().includes("where else should")) {
    // Split to get the speaker name between "where else should " and " appear"
    const lowerTitle = title.toLowerCase();
    const startPoint = lowerTitle.indexOf("where else should ");
    const endPoint = lowerTitle.indexOf(" appear");
    
    if (startPoint !== -1) {
      const prefix = "Where else should ";
      titleStart = prefix;
      
      if (endPoint !== -1 && endPoint > startPoint + prefix.length) {
        highlightedName = title.substring(startPoint + prefix.length, endPoint).trim();
        titleEnd = title.substring(endPoint);
      } else {
        // No "appear" found, take everything after "where else should "
        highlightedName = title.substring(startPoint + prefix.length).trim();
        titleEnd = "";
      }
    }
  }

  return (
    <V3SectionHeader
      title={title}
      collapsible={false}
      titleNode={(isStuck) => (
        titleStart ? (
          <h2 className={`font-author font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15] ${isStuck ? "text-lg sm:text-xl" : "text-[22px] sm:text-[28px]"}`}>
            {titleStart}
            <span
              className={
                isMoreVoicesSection
                  ? "bg-gradient-to-r from-purple-500 via-purple-600 to-purple-700 bg-clip-text text-transparent"
                  : "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
              }
            >
              {highlightedName}
            </span>
            {titleEnd}
          </h2>
        ) : (
          <h2 className={`font-author font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15] ${isStuck ? "text-lg sm:text-xl" : "text-[22px] sm:text-[28px]"}`}>
            {title}
          </h2>
        )
      )}
    >
      {/* Carousel with original nav arrow positioning preserved */}
      <div className="relative">
        <Carousel
          opts={{ loop: true, align: "start" }}
          slidesToShow={1}
          slidesToScroll={1}
          responsive={{
            md: { slidesToShow: 2, slidesToScroll: 1 },
            lg: { slidesToShow: 3, slidesToScroll: 1 },
          }}
          className="w-full"
        >
          <CarouselContent className="-ml-4">
            {nominations.map((nomination) => (
              <CarouselItem key={nomination.id} className="pl-4">
                <NominationCard
                  nomination={nomination}
                  onVoteClick={onVoteClick}
                  isVoting={isVoting}
                  votingNominationId={votingNominationId}
                />
              </CarouselItem>
            ))}
          </CarouselContent>

          {/* Navigation arrows — keep original absolute positioning */}
          {showNavigation && (
            <div className="absolute -top-12 right-0 flex items-center gap-2">
              <CarouselPrevious
                className="static translate-x-0 translate-y-0 h-9 w-9 rounded-lg border border-gray-300 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              />
              <CarouselNext
                className="static translate-x-0 translate-y-0 h-9 w-9 rounded-lg border border-gray-300 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              />
            </div>
          )}
        </Carousel>
      </div>
    </V3SectionHeader>
  );
};

interface RelatedNominationsProps {
  podcastName: string;
  speakerName: string;
  moreVoicesOnPodcast: NominationCardData[];
  whereElseShouldAppear: NominationCardData[];
  onVoteClick?: (nomination: NominationCardData) => void;
  isVoting?: boolean;
  votingNominationId?: string | null;
}

export const RelatedNominations = React.forwardRef<HTMLElement, RelatedNominationsProps>(
  function RelatedNominations(
    {
      podcastName,
      speakerName,
      moreVoicesOnPodcast,
      whereElseShouldAppear,
      onVoteClick,
      isVoting,
      votingNominationId,
    },
    ref
  ) {
    if (moreVoicesOnPodcast.length === 0 && whereElseShouldAppear.length === 0) return null;

    return (
      <section
        id="related"
        ref={ref}
        className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 space-y-12 scroll-mt-24"
      >
        {/* More voices on PODCAST */}
        <RelatedNominationsSection
          title={`More voices on ${podcastName}`}
          nominations={moreVoicesOnPodcast}
          onVoteClick={onVoteClick}
          isVoting={isVoting}
          votingNominationId={votingNominationId}
        />

        {/* Where else should SPEAKER appear? */}
        <RelatedNominationsSection
          title={`Where else should ${speakerName} appear?`}
          nominations={whereElseShouldAppear}
          onVoteClick={onVoteClick}
          isVoting={isVoting}
          votingNominationId={votingNominationId}
        />
      </section>
    );
  }
);

export default RelatedNominations;

