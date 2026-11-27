"use client";

import React, { useState, useMemo } from "react";
import NextLink from "next/link";
import {
  Trophy,
  Flame,
  Clock,
  Sparkles,
  Wand2,
  Mic,
  Users,
  Heart,
  ChevronDown,
  ChevronUp,
  Loader2,
  Search,
} from "lucide-react";

// Data hooks
import { useHottestNominees, HottestNomination } from "@/hooks/useHottestNominees";
import { useHottestSigners, HottestSigner } from "@/hooks/useHottestSigners";
import { usePodcasts, SortByType } from "@/hooks/usePodcasts";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastsCount } from "@/hooks/usePodcastsCount";
import { useKolsCount } from "@/hooks/useKolsCount";
import { useProfilesCount } from "@/hooks/useProfilesCount";

// Components
import { TrendIndicator } from "@/prototypes/v3-dwarkesh/components/V3Shared";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";

// Helpers
import {
  generateNominationSnippet,
  getNomineeName,
  getNomineeImage,
  getNominationHref,
  computeVelocity,
  hasRecentEpisode,
} from "./helpers";

// Utils
import { generateDisplayName, formatCompactNumber } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

// Types
import type { Podcast } from "@/interfaces/podcast";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";
import type { ExploreTab, ExploreSortBy } from "./types";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ExploreBrowseProps {
  searchQuery?: string;
  onShare?: (context: ShareContext) => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

type SectionKey = "nominations" | "podcasts" | "speakers" | "fans";

const ITEMS_PER_PAGE: Record<SectionKey, number> = {
  nominations: 3,
  podcasts: 3,
  speakers: 4,
  fans: 6,
};

const SORT_OPTIONS: { id: ExploreSortBy; label: string; icon: React.ElementType }[] = [
  { id: "top", label: "Top", icon: Trophy },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "new", label: "New", icon: Clock },
];

const CONTENT_TABS: { id: ExploreTab; label: string; icon: React.ElementType }[] = [
  { id: "all", label: "All", icon: Sparkles },
  { id: "nominations", label: "Nominations", icon: Wand2 },
  { id: "podcasts", label: "Podcasts", icon: Mic },
  { id: "speakers", label: "Speakers", icon: Users },
  { id: "fans", label: "Fans", icon: Heart },
];

/** Map sort toggle to usePodcasts sortBy parameter */
function getPodcastSortBy(sort: ExploreSortBy): SortByType {
  switch (sort) {
    case "top":
      return "votes_count";
    case "trending":
      return "votes_count_period";
    case "new":
      return "created_at";
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Glass morphism card wrapper used throughout the browse section */
function GlassCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] transition-colors ${className}`}
    >
      {children}
    </div>
  );
}

/** Load More button reused across all tabs */
function LoadMoreButton({
  onClick,
  isLoading,
}: {
  onClick: () => void;
  isLoading: boolean;
}) {
  return (
    <div className="flex justify-center pt-6">
      <button
        type="button"
        onClick={onClick}
        disabled={isLoading}
        className="flex items-center gap-2 px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading...
          </>
        ) : (
          <>
            Load More
            <ChevronDown className="w-4 h-4" />
          </>
        )}
      </button>
    </div>
  );
}

// --- Nomination Card ---

function NominationCard({
  nomination,
  onShare,
}: {
  nomination: HottestNomination;
  onShare?: (context: ShareContext) => void;
}) {
  const name = getNomineeName(nomination);
  const image = getNomineeImage(nomination);
  const href = getNominationHref(nomination);
  const snippet = generateNominationSnippet(nomination);
  const velocity = computeVelocity(nomination);
  const expertiseTag = nomination.nominee?.bio
    ? nomination.nominee.bio.split(/[.,;]/)[0].trim().slice(0, 40)
    : null;

  return (
    <GlassCard className="p-4 flex flex-col gap-3">
      {/* Top: avatar + name + podcast context */}
      <div className="flex items-start gap-3">
        <NextLink href={href} className="flex-shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt={name}
            className="w-12 h-12 rounded-full object-cover"
          />
        </NextLink>
        <div className="min-w-0 flex-1">
          <NextLink href={href} className="hover:underline">
            <p className="font-semibold text-gray-900 dark:text-white truncate">{name}</p>
          </NextLink>
          {expertiseTag && (
            <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 inline-block mt-1 truncate max-w-[200px]">
              {expertiseTag}
            </span>
          )}
          {nomination.podcast && (
            <div className="flex items-center gap-1.5 mt-1.5">
              {nomination.podcast.image_url && (
                <PodcastImage
                  src={imageUrlOr(nomination.podcast.image_url) || "/placeholder-podcast.png"}
                  alt={nomination.podcast.name}
                  width={16}
                  height={16}
                  className="w-4 h-4 rounded flex-shrink-0"
                />
              )}
              <span className="text-xs text-gray-500 dark:text-gray-400 truncate">
                {nomination.podcast.name}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* AI snippet */}
      <p className="text-xs italic text-gray-500 dark:text-gray-400 line-clamp-2">
        {snippet}
      </p>

      {/* Bottom row: badges, votes, actions */}
      <div className="flex items-center justify-between mt-auto pt-1">
        <div className="flex items-center gap-2">
          {/* Cross-podcast demand badge */}
          {(nomination.podcast_count ?? 0) > 1 && (
            <span className="px-2 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet">
              {nomination.podcast_count} podcasts
            </span>
          )}
          {/* Vote count + trend */}
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1">
            <ChevronUp className="w-3.5 h-3.5" />
            {formatCompactNumber(nomination.votes_count || 0)}
          </span>
          <TrendIndicator direction={velocity.direction} delta={velocity.delta} compact />
        </div>

        <div className="flex items-center gap-2">
          <NextLink
            href={href}
            className="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
          >
            View
          </NextLink>
          <NextLink
            href={href}
            className="px-3 py-1 text-xs font-medium rounded-md bg-dld-violet text-white hover:bg-dld-violet/90 transition-colors"
          >
            Vote
          </NextLink>
        </div>
      </div>
    </GlassCard>
  );
}

// --- Podcast Card ---

function PodcastCard({
  podcast,
  topNominees,
}: {
  podcast: Podcast;
  topNominees: string[];
}) {
  const isNew = hasRecentEpisode(podcast);
  const description = podcast.description
    ? podcast.description.slice(0, 60) + (podcast.description.length > 60 ? "..." : "")
    : "";

  return (
    <NextLink href={`/podcasts/${podcast.slug}`} className="group block">
      <GlassCard className="overflow-hidden">
        {/* Podcast artwork */}
        <div className="relative aspect-square overflow-hidden">
          <PodcastImage
            src={podcast.image_url || "/placeholder-podcast.png"}
            alt={podcast.name || "Podcast"}
            width={300}
            height={300}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          />

          {/* New episode badge */}
          {isNew && (
            <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 backdrop-blur-sm">
              New Episode
            </span>
          )}

          {/* Top nominees avatar stack */}
          {topNominees.length > 0 && (
            <div className="absolute bottom-2 right-2 flex -space-x-1.5">
              {topNominees.slice(0, 3).map((url, i) => (
                <div
                  key={i}
                  className="w-6 h-6 rounded-full border-2 border-white dark:border-gray-900 overflow-hidden bg-gray-200 dark:bg-gray-700 shadow-sm"
                  style={{ zIndex: 3 - i }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`Nominee ${i + 1}`}
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Content */}
        <div className="p-3 space-y-1">
          <p className="font-medium text-gray-900 dark:text-white line-clamp-1 text-sm">
            {podcast.name || "Unnamed Podcast"}
          </p>
          {description && (
            <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-1">
              {description}
            </p>
          )}
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {formatCompactNumber(podcast.nominations_count || 0)} nominations
            {" / "}
            {formatCompactNumber(podcast.votes_count || 0)} votes
          </p>
        </div>
      </GlassCard>
    </NextLink>
  );
}

// --- Speaker Card ---

function SpeakerCard({
  nomination,
}: {
  nomination: HottestNomination;
}) {
  const name = getNomineeName(nomination);
  const image = getNomineeImage(nomination);
  const handle = nomination.x_handle?.replace("@", "") || "";
  const href = handle ? `/${handle}` : "/";
  const expertiseTag = nomination.nominee?.bio
    ? nomination.nominee.bio.split(/[.,;]/)[0].trim().slice(0, 40)
    : null;

  return (
    <NextLink href={href} className="group block">
      <GlassCard className="p-4 flex flex-col items-center text-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt={name}
          className="w-16 h-16 rounded-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        <p className="font-medium text-gray-900 dark:text-white text-sm truncate w-full">
          {name}
        </p>
        {expertiseTag && (
          <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 truncate max-w-full">
            {expertiseTag}
          </span>
        )}
        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <span className="flex items-center gap-0.5">
            <ChevronUp className="w-3 h-3" />
            {formatCompactNumber(nomination.votes_count || 0)} votes
          </span>
        </div>
        {(nomination.podcast_count ?? 0) > 1 && (
          <span className="px-2 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet">
            {nomination.podcast_count} podcasts
          </span>
        )}
      </GlassCard>
    </NextLink>
  );
}

// --- Fan Card ---

function FanCard({ signer }: { signer: HottestSigner }) {
  const name =
    signer.display_name ||
    [signer.first_name, signer.last_name].filter(Boolean).join(" ") ||
    signer.email?.split("@")[0] ||
    "Anonymous";
  const handle = signer.signer?.x_handle?.replace("@", "") || "";
  const href = handle ? `/${handle}` : "/";
  const initials = name.slice(0, 2).toUpperCase();

  return (
    <NextLink href={href} className="group block">
      <GlassCard className="p-3 flex flex-col items-center text-center gap-2">
        <HexagonVoterAvatar
          src={signer.signer?.image_url}
          alt={name}
          initials={initials}
          size="lg"
          className="group-hover:scale-105 transition-transform duration-300"
        />
        <p className="font-medium text-gray-900 dark:text-white text-xs truncate w-full">
          {name}
        </p>
        {handle && (
          <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate w-full">
            @{handle}
          </p>
        )}
        <span className="text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-0.5">
          <Heart className="w-3 h-3" />
          {formatCompactNumber(signer.signatures_count || 0)} votes
        </span>
      </GlassCard>
    </NextLink>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function ExploreBrowse({ searchQuery: externalSearchQuery, onShare }: ExploreBrowseProps) {
  // Internal search state (search lives here now, not in hero)
  const [internalSearchQuery, setInternalSearchQuery] = useState("");
  const searchQuery = externalSearchQuery || internalSearchQuery;

  // State
  const [sortBy, setSortBy] = useState<ExploreSortBy>("trending");
  const [activeTab, setActiveTab] = useState<ExploreTab>("nominations");
  const [sectionPages, setSectionPages] = useState<Record<SectionKey, number>>({
    nominations: 1,
    podcasts: 1,
    speakers: 1,
    fans: 1,
  });

  // Reset pagination when sort or search changes
  const [pagesFor, setPagesFor] = useState({ sortBy, searchQuery });
  if (pagesFor.sortBy !== sortBy || pagesFor.searchQuery !== searchQuery) {
    setPagesFor({ sortBy, searchQuery });
    setSectionPages({ nominations: 1, podcasts: 1, speakers: 1, fans: 1 });
  }

  // Compute limits based on pagination
  const nominationsLimit = ITEMS_PER_PAGE.nominations * sectionPages.nominations;
  const podcastsLimit = ITEMS_PER_PAGE.podcasts * sectionPages.podcasts;
  const speakersLimit = ITEMS_PER_PAGE.speakers * sectionPages.speakers;
  const fansLimit = ITEMS_PER_PAGE.fans * sectionPages.fans;

  const loadMore = (section: SectionKey) => {
    setSectionPages((prev) => ({ ...prev, [section]: prev[section] + 1 }));
  };

  // ------ Data hooks ------

  const podcastSortBy = useMemo(() => getPodcastSortBy(sortBy), [sortBy]);

  const { nominations: rawNominations, isLoading: isLoadingNominations } = useHottestNominees({
    limit: nominationsLimit,
    includeNominee: true,
    includePodcast: true,
    sortBy,
  });

  const { nominations: rawSpeakers, isLoading: isLoadingSpeakers } = useHottestNominees({
    limit: speakersLimit,
    includeNominee: true,
    includePodcast: false,
    sortBy,
  });

  const { podcasts: rawPodcasts, isLoading: isLoadingPodcasts, pagination: podcastsPagination } =
    usePodcasts({
      sortBy: podcastSortBy,
      days: sortBy === "trending" || sortBy === "new" ? 7 : undefined,
      limit: podcastsLimit,
    });

  const { signers: rawFans, isLoading: isLoadingFans } = useHottestSigners({
    limit: fansLimit,
    includeSigner: true,
    sortBy,
  });

  // ------ Count hooks for tab badges ------

  const { count: totalNominationsCount } = usePodcastNominationVotesCount({ distinct_voter: false });
  const { count: totalPodcastsCount } = usePodcastsCount();
  const { count: totalSpeakersCount } = useKolsCount();
  const { count: totalFansCount } = useProfilesCount();

  // ------ Client-side search filtering ------

  const filteredNominations = useMemo(() => {
    if (!searchQuery) return rawNominations;
    const q = searchQuery.toLowerCase();
    return rawNominations.filter((n) => {
      const name = getNomineeName(n).toLowerCase();
      const podcast = n.podcast?.name?.toLowerCase() || "";
      return name.includes(q) || podcast.includes(q);
    });
  }, [searchQuery, rawNominations]);

  const filteredPodcasts = useMemo(() => {
    if (!searchQuery) return rawPodcasts;
    const q = searchQuery.toLowerCase();
    return rawPodcasts.filter(
      (p) => p.name?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)
    );
  }, [searchQuery, rawPodcasts]);

  const filteredSpeakers = useMemo(() => {
    if (!searchQuery) return rawSpeakers;
    const q = searchQuery.toLowerCase();
    return rawSpeakers.filter((n) => {
      const name = getNomineeName(n).toLowerCase();
      const handle = n.x_handle?.toLowerCase() || "";
      return name.includes(q) || handle.includes(q);
    });
  }, [searchQuery, rawSpeakers]);

  const filteredFans = useMemo(() => {
    if (!searchQuery) return rawFans;
    const q = searchQuery.toLowerCase();
    return rawFans.filter((s) => {
      const name = (
        s.display_name ||
        [s.first_name, s.last_name].filter(Boolean).join(" ") ||
        ""
      ).toLowerCase();
      const handle = s.signer?.x_handle?.toLowerCase() || "";
      return name.includes(q) || handle.includes(q);
    });
  }, [searchQuery, rawFans]);

  // Tab count helper
  const getTabCount = (tab: ExploreTab): string => {
    switch (tab) {
      case "nominations":
        return formatCompactNumber(totalNominationsCount);
      case "podcasts":
        return formatCompactNumber(totalPodcastsCount);
      case "speakers":
        return formatCompactNumber(totalSpeakersCount);
      case "fans":
        return formatCompactNumber(totalFansCount);
      default:
        return formatCompactNumber(
          totalNominationsCount + totalPodcastsCount + totalSpeakersCount + totalFansCount
        );
    }
  };

  // Build top-nominee avatar URLs per podcast for the Podcast cards
  const podcastTopNominees = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const p of rawPodcasts) {
      if (p.top_nominees && p.top_nominees.length > 0) {
        map[p.id] = p.top_nominees
          .slice(0, 3)
          .map((n) => imageUrlOr(n.nominee?.image_url, "/placeholder-avatar.png"));
      } else {
        map[p.id] = [];
      }
    }
    return map;
  }, [rawPodcasts]);

  // Visibility helpers
  const showNominations = activeTab === "all" || activeTab === "nominations";
  const showPodcasts = activeTab === "all" || activeTab === "podcasts";
  const showSpeakers = activeTab === "all" || activeTab === "speakers";
  const showFans = activeTab === "all" || activeTab === "fans";

  const hasNoResults =
    searchQuery &&
    filteredNominations.length === 0 &&
    filteredPodcasts.length === 0 &&
    filteredSpeakers.length === 0 &&
    filteredFans.length === 0;

  return (
    <V3SectionHeader
      title="Browse"
      subtitle="Explore nominations, podcasts, speakers, and fans"
    >
      <div className="space-y-6">
        {/* Search bar + Sort toggle */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4">
          {/* Search bar */}
          <div className="relative w-full sm:w-auto sm:flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500 pointer-events-none" />
            <input
              type="text"
              value={internalSearchQuery}
              onChange={(e) => setInternalSearchQuery(e.target.value)}
              placeholder="Search nominations, podcasts..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-dld-violet/30 transition-colors"
            />
          </div>

          {/* Sort pills */}
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-gray-100/80 dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 backdrop-blur-sm flex-shrink-0">
            {SORT_OPTIONS.map(({ id, label, icon: Icon }) => {
              const isActive = sortBy === id;
              return (
                <button
                  key={id}
                  onClick={() => setSortBy(id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                    isActive
                      ? "bg-dld-violet/15 text-dld-violet"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Content tabs */}
        <div className="border-b border-gray-200 dark:border-dld-white/10">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide -mb-px">
            {CONTENT_TABS.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              const count = getTabCount(id);
              return (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2 px-4 py-3 text-sm font-medium transition-all whitespace-nowrap border-b-2 ${
                    isActive
                      ? "border-dld-violet text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                  <span
                    className={`text-xs tabular-nums ${
                      isActive ? "text-dld-violet" : "text-gray-400 dark:text-gray-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Results */}
        <div className="space-y-12">
          {/* ------ Nominations ------ */}
          {showNominations && filteredNominations.length > 0 && (
            <section className="space-y-4">
              {activeTab === "all" && (
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Nominations
                </h3>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredNominations.slice(0, nominationsLimit).map((nomination, idx) => (
                  <NominationCard
                    key={`nom-${nomination.top_podcast_id}-${nomination.x_handle}-${idx}`}
                    nomination={nomination}
                    onShare={onShare}
                  />
                ))}
              </div>
              {nominationsLimit < totalNominationsCount && (
                <LoadMoreButton onClick={() => loadMore("nominations")} isLoading={isLoadingNominations} />
              )}
            </section>
          )}

          {/* ------ Podcasts ------ */}
          {showPodcasts && filteredPodcasts.length > 0 && (
            <section className="space-y-4">
              {activeTab === "all" && (
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Podcasts
                </h3>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPodcasts.slice(0, podcastsLimit).map((podcast) => (
                  <PodcastCard
                    key={`pod-${podcast.id}`}
                    podcast={podcast}
                    topNominees={podcastTopNominees[podcast.id] || []}
                  />
                ))}
              </div>
              {podcastsLimit < (podcastsPagination?.total ?? totalPodcastsCount) && (
                <LoadMoreButton onClick={() => loadMore("podcasts")} isLoading={isLoadingPodcasts} />
              )}
            </section>
          )}

          {/* ------ Speakers ------ */}
          {showSpeakers && filteredSpeakers.length > 0 && (
            <section className="space-y-4">
              {activeTab === "all" && (
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Speakers
                </h3>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredSpeakers.slice(0, speakersLimit).map((nomination, idx) => (
                  <SpeakerCard
                    key={`spk-${nomination.x_handle}-${idx}`}
                    nomination={nomination}
                  />
                ))}
              </div>
              {speakersLimit < totalSpeakersCount && (
                <LoadMoreButton onClick={() => loadMore("speakers")} isLoading={isLoadingSpeakers} />
              )}
            </section>
          )}

          {/* ------ Fans ------ */}
          {showFans && filteredFans.length > 0 && (
            <section className="space-y-4">
              {activeTab === "all" && (
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                  Fans
                </h3>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {filteredFans.slice(0, fansLimit).map((signer, idx) => (
                  <FanCard
                    key={`fan-${signer.signer_id || signer.email}-${idx}`}
                    signer={signer}
                  />
                ))}
              </div>
              {fansLimit < totalFansCount && (
                <LoadMoreButton onClick={() => loadMore("fans")} isLoading={isLoadingFans} />
              )}
            </section>
          )}

          {/* ------ No results ------ */}
          {hasNoResults && (
            <div className="flex flex-col items-center justify-center py-16 px-4">
              <div className="w-16 h-16 rounded-xl bg-gray-100 dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 flex items-center justify-center mb-6">
                <Search className="w-8 h-8 text-gray-400 dark:text-gray-500" />
              </div>
              <p className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                No results found
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center max-w-md">
                We couldn&apos;t find anything matching{" "}
                <span className="font-semibold text-dld-violet">&ldquo;{searchQuery}&rdquo;</span>.
                Try a different search term.
              </p>
            </div>
          )}
        </div>
      </div>
    </V3SectionHeader>
  );
}

export default ExploreBrowse;
