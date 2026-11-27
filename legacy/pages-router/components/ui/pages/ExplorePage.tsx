"use client";

import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/router";

// UI Components
import Text from "@/components/ui/atoms/typography/Text";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/atoms/button/Button";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";

// Icons
import {
  Search,
  Sparkles,
  ChevronDown,
  Users,
  Wand2,
  Mic,
  Heart,
  Hash,
  Radio,
  Loader2,
} from "lucide-react";

// Nomination Card Components
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { SpeakerCardFan } from "@/components/ui/organisms/cards/speaker-card/variants/SpeakerCardFan";

// Hooks
import { profileUrl } from "@/lib/seo/profileUrl";
import { useHottestNominees, HottestNomination } from "@/hooks/useHottestNominees";
import { useHottestSigners, HottestSigner } from "@/hooks/useHottestSigners";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastsCount } from "@/hooks/usePodcastsCount";
import { useKolsCount } from "@/hooks/useKolsCount";
import { useProfilesCount } from "@/hooks/useProfilesCount";
import { usePodcasts } from "@/hooks/usePodcasts";

// Components
import NextLink from "next/link";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { RecentVotes } from "@/components/RecentVotes";
import { NewsletterSubscription } from "@/components/ui/organisms/newsletter";
import { toast, Toaster } from "sonner";

// Utils
import { generateDisplayName, extractNameFromXHandle, formatCompactNumber } from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";

// Context
import { useSidebar } from "@/contexts/SidebarContext";

// Types
import type { Podcast } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";
import type { BaseSpeakerCardProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";

import Image from "next/image";
// ============================================
// CONSTANTS
// ============================================
type ContentTab = "all" | "nominations" | "speakers" | "podcasts" | "fans";
type SectionKey = "nominations" | "podcasts" | "speakers" | "fans";

// Items per page for sections
const ITEMS_PER_PAGE = {
  collapsed: { nominations: 6, podcasts: 5, speakers: 4, fans: 5 },
  expanded: { nominations: 12, podcasts: 15, speakers: 12, fans: 15 },
};

// Simplified categories - fewer options, more impact
const categories = ["All", "Technology", "Politics", "Business", "Science", "Entertainment"];

// Get podcast sortBy based on time filter
const getPodcastSortBy = (timeFilter: "top" | "trending" | "new") => {
  switch (timeFilter) {
    case "top":
      return "votes_count" as const;
    case "trending":
      return "votes_count_period" as const;
    case "new":
      return "created_at" as const;
  }
};

// Helper to convert NomineeProfile (null fields) to UserIdentity format (undefined fields)
const nomineeToUserIdentity = (nominee: HottestNomination["nominee"]): UserIdentity | undefined => {
  if (!nominee) return undefined;
  return {
    id: nominee.id,
    x_handle: nominee.x_handle ?? undefined,
    first_name: nominee.first_name ?? undefined,
    last_name: nominee.last_name ?? undefined,
    image_url: nominee.image_url ?? undefined,
    bio: nominee.bio ?? undefined,
  };
};

// ============================================
// UNIVERSAL CARD COMPONENTS
// ============================================

// Map nomination data directly to SpeakerCard props
const mapNominationToCardProps = (nomination: HottestNomination): BaseSpeakerCardProps => {
  const nomineeIdentity = nomineeToUserIdentity(nomination.nominee);
  const nomineeName = nomineeIdentity
    ? generateDisplayName(nomineeIdentity)
    : extractNameFromXHandle(nomination.x_handle);

  return {
    title: nomineeName,
    subtitle: nomination.podcast?.name ? `on ${nomination.podcast.name}` : undefined,
    primaryImage: {
      src: getProxiedImageUrl(
        nomination.nominee?.image_url,
        { fallback: "/placeholder-avatar.png" }
      ),
      alt: nomineeName,
      size: "size-[102px]",
    },
    secondaryTitle: nomination.podcast?.name || "Unknown Podcast",
    secondaryImage: {
      src: getProxiedImageUrl(
        nomination.podcast?.image_url,
        { fallback: "/placeholder-podcast.png" }
      ),
      alt: nomination.podcast?.name || "Podcast",
      size: "size-[102px]",
    },
    metric: {
      value: nomination.votes_count || nomination.signatures_count || 0,
      label: "VOTES",
      icon: "check",
    },
    // The outer wrapper (NextLink or button) owns navigation; this action
    // only renders when the wrapper isn't intercepting clicks. Default to a
    // guest-page deep link; otherwise omit so the card stays clickable
    // through its wrapping <button>.
    action: nomination.podcast?.slug && nomination.x_handle
      ? {
          label: "View",
          url: `/podcasts/${nomination.podcast.slug}/guests/${nomination.x_handle.replace("@", "")}`,
          variant: "primary" as const,
          target: "_blank" as const,
        }
      : undefined,
  };
};

// Mock nominee sets for podcasts
const mockNomineeSets = [
  ["/faces/sam_altman.jpg", "/faces/vitalik.jpg", "/faces/gates.jpg"],
  ["/faces/jordan_peterson.jpg", "/faces/obama.jpg", "/faces/tyler.jpg"],
  ["/faces/aoc.jpg", "/faces/bernie.png", "/faces/greta.jpg"],
  ["/faces/mark_cuban.jpg", "/faces/satya_nadella.jpg", "/faces/bill.jpg"],
  ["/faces/beyonce.jpg", "/faces/drake.PNG", "/faces/lebron.jpeg"],
  ["/faces/sam_altman.jpg", "/faces/jordan_peterson.jpg", "/faces/aoc.jpg"],
  ["/faces/vitalik.jpg", "/faces/obama.jpg", "/faces/greta.jpg"],
  ["/faces/gates.jpg", "/faces/tyler.jpg", "/faces/bernie.png"],
  ["/faces/mark_cuban.jpg", "/faces/beyonce.jpg", "/faces/sam_altman.jpg"],
  ["/faces/satya_nadella.jpg", "/faces/lebron.jpeg", "/faces/drake.PNG"],
];

// Podcast Card - Clean, Apple-inspired design
const PodcastSearchCard: React.FC<{
  podcast: Podcast;
  index: number;
}> = ({ podcast, index }) => {
  // Use real top nominees if available, otherwise fall back to mock
  const topNominees = podcast.top_nominees && podcast.top_nominees.length > 0
    ? podcast.top_nominees.slice(0, 3).map(n => n.nominee?.image_url || mockNomineeSets[index % mockNomineeSets.length][0])
    : mockNomineeSets[index % mockNomineeSets.length] || mockNomineeSets[0];

  return (
    <NextLink href={`/podcasts/${podcast.slug}`} target="_blank" rel="noopener noreferrer" className="group block">
      {/* Podcast Art - Larger, rounded corners */}
      <div className="relative aspect-square rounded-2xl overflow-hidden mb-3 bg-gray-100 dark:bg-gray-800/50">
        <PodcastImage
          src={podcast.image_url || "/placeholder-podcast.png"}
          alt={podcast.name || "Podcast"}
          width={200}
          height={200}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />

        {/* Nominees avatars - bottom right */}
        {topNominees.length > 0 && (
          <div className="absolute bottom-2 right-2 flex -space-x-1.5">
            {topNominees.slice(0, 3).map((nominee, i) => (
              <div
                key={i}
                className="w-6 h-6 rounded-full border-2 border-white dark:border-gray-900 overflow-hidden bg-gray-200 dark:bg-gray-700 shadow-sm"
                style={{ zIndex: 3 - i }}
              >
                <Image src={typeof nominee === "string" ? nominee : ""} alt={`Nominee ${i + 1}`} width={24} height={24} sizes="24px" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Content - Clean typography */}
      <div className="space-y-1">
        <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium line-clamp-2 leading-snug">
          {podcast.name || "Unnamed Podcast"}
        </Text>

        <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
          {formatCompactNumber(podcast.votes_count || 0)} votes · {podcast.nominations_count || 0} nominees
        </Text>
      </div>
    </NextLink>
  );
};


// Fan Card - Clean design with hexagon avatar
const FanCard: React.FC<{
  fan: UserIdentity;
  onClick?: () => void;
}> = ({ fan, onClick }) => {
  const fanName = generateDisplayName(fan);
  const fanHandle = fan.x_handle || fan.username || "";

  return (
    <div
      className="group cursor-pointer text-center"
      onClick={onClick}
    >
      {/* Hexagon Avatar */}
      <div className="flex justify-center mb-4">
        <Avatar
          src={getProxiedImageUrl(fan.image_url, { fallback: "/placeholder-avatar.png" })}
          alt={fanName}
          size="xl"
          variant="hexagon"
          className="group-hover:scale-105 transition-transform duration-300"
        />
      </div>

      {/* Content - Clean typography */}
      <div className="space-y-1">
        <Text variant="bodyL" className="text-gray-900 dark:text-white font-semibold line-clamp-1">
          {fanName}
        </Text>
        {fanHandle && (
          <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
            {fanHandle.startsWith("@") ? fanHandle : `@${fanHandle}`}
          </Text>
        )}

        {/* Minimal stats */}
        <div className="flex items-center justify-center gap-1 pt-2 text-gray-500 dark:text-gray-400">
          <Heart className="w-3.5 h-3.5" />
          <span className="text-sm font-medium">{formatCompactNumber(fan.votes_count || 0)} votes</span>
        </div>
      </div>
    </div>
  );
};

// ============================================
// PAGE PROPS INTERFACE
// ============================================
export interface ExplorePageProps {
  trendingPodcasts?: Podcast[];
  emergingPodcasts?: Podcast[];
}

// ============================================
// MAIN COMPONENT
// ============================================
export default function ExplorePage({ trendingPodcasts = [], emergingPodcasts = [] }: ExplorePageProps) {
  const router = useRouter();
  const engage = useNominateFlow();
  const { isCollapsed } = useSidebar();

  // Open the engage modal seeded with a hottest-nominee row. Used as the
  // click target when the nomination has no guest page to deep-link into.
  const openCampaignForNomination = (nomination: HottestNomination) => {
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: nomination.x_handle
        ? ({
            x_handle: nomination.x_handle.replace(/^@/, ""),
            first_name: nomination.nominee?.first_name ?? undefined,
            last_name: nomination.nominee?.last_name ?? undefined,
            image_url: nomination.nominee?.image_url ?? undefined,
          } as any)
        : null,
      initialPodcast: nomination.podcast?.id
        ? ({
            id: nomination.podcast.id,
            name: nomination.podcast.name,
            slug: nomination.podcast.slug,
            image_url: nomination.podcast.image_url,
          } as any)
        : null,
    });
  };

  // State - Simplified
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<ContentTab>("all");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("Most Voted");
  const [timeFilter, setTimeFilter] = useState<"top" | "trending" | "new">("trending");

  // State for pagination (page number per section)
  const [sectionPages, setSectionPages] = useState<Record<SectionKey, number>>({
    nominations: 1,
    podcasts: 1,
    speakers: 1,
    fans: 1,
  });

  // Get podcast sort based on current time filter
  const podcastSortBy = useMemo(() => getPodcastSortBy(timeFilter), [timeFilter]);

  // Reset pagination when time filter changes
  useEffect(() => {
    setSectionPages({ nominations: 1, podcasts: 1, speakers: 1, fans: 1 });
  }, [timeFilter]);

  // Calculate limits for each section based on pagination
  const nominationsLimit = ITEMS_PER_PAGE.collapsed.nominations * sectionPages.nominations;
  const speakersLimit = ITEMS_PER_PAGE.collapsed.speakers * sectionPages.speakers;
  const fansLimit = ITEMS_PER_PAGE.collapsed.fans * sectionPages.fans;
  const podcastsLimit = ITEMS_PER_PAGE.collapsed.podcasts * sectionPages.podcasts;

  // Load more items for a section
  const loadMore = (section: SectionKey) => {
    setSectionPages(prev => ({
      ...prev,
      [section]: prev[section] + 1,
    }));
  };

  // Fetch nominations using the new hook with time filter
  const { nominations: trendingNominations, isLoading: isLoadingNominations } = useHottestNominees({
    limit: nominationsLimit,
    includeNominee: true,
    includePodcast: true,
    sortBy: timeFilter,
  });

  // Fetch speakers (unique nominees across all podcasts) with time filter
  const { nominations: trendingSpeakerNominations, isLoading: isLoadingSpeakers } = useHottestNominees({
    limit: speakersLimit,
    includeNominee: true,
    includePodcast: false,
    sortBy: timeFilter,
  });

  // Fetch fans (unique signers across all podcasts) with time filter
  const { signers: trendingFans, isLoading: isLoadingFans } = useHottestSigners({
    limit: fansLimit,
    includeSigner: true,
    sortBy: timeFilter,
  });

  // Fetch podcasts with client-side hook (responds to time filter)
  const { podcasts: fetchedPodcasts, isLoading: isLoadingPodcasts, pagination: podcastsPagination } = usePodcasts({
    sortBy: podcastSortBy,
    days: timeFilter === "trending" || timeFilter === "new" ? 7 : undefined,
    limit: podcastsLimit,
    fallbackPodcasts: [...trendingPodcasts, ...emergingPodcasts],
  });

  // Get total count of unique nominations (distinct podcast + x_handle combinations)
  const { count: totalNominationsCount, isLoading: isLoadingNominationsCount } = usePodcastNominationVotesCount({
    distinct_voter: false,
  });

  // Get total counts for tabs
  const { count: totalPodcastsCount } = usePodcastsCount();
  const { count: totalSpeakersCount } = useKolsCount();
  const { count: totalFansCount } = useProfilesCount();


  // Helper to get section heading based on time filter
  const getSectionHeading = (baseSection: string) => {
    const prefixes = {
      top: "Top",
      trending: "Trending",
      new: "New",
    };
    return `${prefixes[timeFilter]} ${baseSection}`;
  };

  // Tab configuration
  const tabs: { id: ContentTab; label: string; icon: React.ReactNode }[] = [
    { id: "all", label: "All", icon: <Sparkles className="w-4 h-4" /> },
    { id: "nominations", label: "Nominations", icon: <Wand2 className="w-4 h-4" /> },
    { id: "podcasts", label: "Podcasts", icon: <Mic className="w-4 h-4" /> },
    { id: "speakers", label: "Speakers", icon: <Users className="w-4 h-4" /> },
    { id: "fans", label: "Dialogue Stewards", icon: <Heart className="w-4 h-4" /> },
  ];

  // Filter speakers based on search query - transform nominations to UserIdentity[]
  const filteredSpeakers: UserIdentity[] = useMemo(() => {
    if (!trendingSpeakerNominations.length) return [];

    // Map HottestNomination to UserIdentity format using nominee data
    const speakers: UserIdentity[] = trendingSpeakerNominations
      .filter((n: HottestNomination) => n.nominee)
      .map((n: HottestNomination) => {
        const identity = nomineeToUserIdentity(n.nominee);
        return {
          ...identity,
          votes_count: n.votes_count || n.signatures_count || 0,
        } as UserIdentity;
      });

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return speakers.filter((s: UserIdentity) => {
        const speakerName = generateDisplayName(s).toLowerCase();
        return speakerName.includes(query) || s.x_handle?.toLowerCase().includes(query);
      });
    }
    return speakers;
  }, [searchQuery, trendingSpeakerNominations]);

  // Filter nominations directly using HottestNomination type
  const filteredNominations: HottestNomination[] = useMemo(() => {
    if (!trendingNominations.length) return [];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return trendingNominations.filter((n: HottestNomination) => {
        const nomineeIdentity = nomineeToUserIdentity(n.nominee);
        const nomineeName = (nomineeIdentity
          ? generateDisplayName(nomineeIdentity)
          : extractNameFromXHandle(n.x_handle)).toLowerCase();
        const podcastName = n.podcast?.name?.toLowerCase() || "";

        return nomineeName.includes(query) || podcastName.includes(query);
      });
    }
    return trendingNominations;
  }, [searchQuery, trendingNominations]);

  // Use fetched podcasts (from client-side hook with time filter)
  const filteredPodcasts = useMemo(() => {
    if (!searchQuery) return fetchedPodcasts;
    const query = searchQuery.toLowerCase();
    return fetchedPodcasts.filter(
      (p) => p.name?.toLowerCase().includes(query) || p.description?.toLowerCase().includes(query)
    );
  }, [searchQuery, fetchedPodcasts]);

  // Filter fans based on search query - transform signers to UserIdentity[]
  const filteredFans: UserIdentity[] = useMemo(() => {
    if (!trendingFans.length) return [];

    // Map HottestSigner to UserIdentity format
    const fans: UserIdentity[] = trendingFans.map((s: HottestSigner) => ({
      id: s.signer_id || s.email,
      first_name: s.first_name,
      last_name: s.last_name,
      image_url: s.signer?.image_url || null,
      x_handle: s.signer?.x_handle || null,
      votes_count: s.signatures_count || 0,
    } as UserIdentity));

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return fans.filter((f: UserIdentity) => {
        const fanName = generateDisplayName(f).toLowerCase();
        return fanName.includes(query) || f.x_handle?.toLowerCase().includes(query);
      });
    }
    return fans;
  }, [searchQuery, trendingFans]);

  // Get count for each tab (formatted with K, M, B suffixes)
  const getTabCount = (tab: ContentTab): string => {
    switch (tab) {
      case "nominations": return formatCompactNumber(totalNominationsCount);
      case "speakers": return formatCompactNumber(totalSpeakersCount);
      case "podcasts": return formatCompactNumber(totalPodcastsCount);
      case "fans": return formatCompactNumber(totalFansCount);
      default: return formatCompactNumber(totalNominationsCount + totalSpeakersCount + totalPodcastsCount + totalFansCount);
    }
  };

  // Reset filters - Simplified
  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedCategory("All");
  };

  const hasActiveFilters = selectedCategory !== "All";

  return (
    <div className="min-h-screen">
      <Toaster position="top-center" />
      <Grid width="contained" className="py-8 gap-6">
        {/* Main Content */}
        <main className="col-span-2 md:col-span-12 space-y-16">
          {/* Welcome Header */}
          <div className="space-y-6 mt-8">
            <div>
              <Text variant="h2" className="text-gray-900 dark:text-white mb-2">
                Explore the world of dialogos
              </Text>

            </div>
          </div>

          {/* Featured Dialogues Section - Using RecentVotes */}
          <section className="space-y-6">
            <div>
              <Text variant="h4" className="text-gray-900 dark:text-white">
                Recent Nominations
              </Text>
              <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287] mt-1">
                The conversations fans are championing right now
              </Text>
            </div>
            <RecentVotes isHeaderHidden />
          </section>

          {/* Search and Filter Section */}
          <section className="space-y-6">
            <div>
              <Text variant="h4" className="text-gray-900 dark:text-white">
                Browse
              </Text>
              <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287] mt-1">
                Search the people, podcasts, and conversations shaping the world
              </Text>
            </div>

            {/* Search Bar */}
            <div className="flex gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-500 dark:text-[#7e7287] w-4 h-4" />
                <Input
                  placeholder="Search podcasts, speakers..."
                  value={searchQuery}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
                  className="w-full h-10 pl-11 pr-4 rounded-lg border border-gray-300 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-[#635a6e] focus:outline-none focus:ring-0 hover:border-gray-400 dark:hover:border-[#635a6e] text-sm transition-colors"
                />
              </div>

              {/* Sort Dropdown */}
              <div className="relative">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="appearance-none h-10 pl-4 pr-10 rounded-lg border border-gray-300 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] text-gray-900 dark:text-white focus:outline-none hover:border-gray-400 dark:hover:border-[#635a6e] cursor-pointer text-sm font-medium transition-colors"
                >
                  <option>Most Voted</option>
                  <option>Most Recent</option>
                  <option>Trending</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 dark:text-[#7e7287] w-4 h-4 pointer-events-none" />
              </div>
            </div>

            {/* Category Pills + Time Filter */}
            <div className="flex items-center justify-between gap-4">
              {/* Category Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-hide">
                {categories.map((category) => (
                  <button
                    key={category}
                    onClick={() => setSelectedCategory(category)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-all whitespace-nowrap ${
                      selectedCategory === category
                        ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                        : "bg-gray-100 dark:bg-gray-800/50 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-800"
                    }`}
                  >
                    {category}
                  </button>
                ))}
                {hasActiveFilters && (
                  <button
                    onClick={handleResetFilters}
                    className="px-4 py-2 rounded-full text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Time Filter */}
              <div className="flex items-center gap-1 shrink-0 bg-gray-100 dark:bg-gray-800/50 rounded-lg p-1">
                {(["top", "trending", "new"] as const).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => setTimeFilter(filter)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all capitalize ${
                      timeFilter === filter
                        ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                        : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Content Type Tabs */}
          <div className="border-b border-gray-200 dark:border-gray-800">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide -mb-px">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                const count = getTabCount(tab.id);

                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-5 py-3 text-sm font-medium transition-all whitespace-nowrap border-b-2 ${
                      isActive
                        ? "border-purple-600 dark:border-purple-400 text-gray-900 dark:text-white"
                        : "border-transparent text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-gray-300"
                    }`}
                  >
                    {tab.label}
                    <span className={`text-xs tabular-nums ${
                      isActive
                        ? "text-gray-900 dark:text-white"
                        : "text-gray-400 dark:text-gray-500"
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Results - Content Sections */}
          <div className="space-y-16 pt-8">
            {/* Nominations Section */}
            {(activeTab === "all" || activeTab === "nominations") && filteredNominations.length > 0 && (
              <section className="space-y-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  {getSectionHeading("Nominations")}
                </Text>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${isCollapsed ? "lg:grid-cols-3" : "lg:grid-cols-2 xl:grid-cols-3"} gap-6`}>
                  {filteredNominations.slice(0, nominationsLimit).map((nomination: HottestNomination, index: number) => {
                    const guestUrl = nomination.podcast?.slug && nomination.x_handle
                      ? `/podcasts/${nomination.podcast.slug}/guests/${nomination.x_handle.replace("@", "")}`
                      : null;
                    const cardEl = (
                      <SpeakerCard
                        {...mapNominationToCardProps(nomination)}
                        variant="standard"
                        className="w-full h-[400px] cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-white/5"
                      />
                    );
                    const key = `nomination-${nomination.top_podcast_id}-${nomination.x_handle}-${index}`;
                    return guestUrl ? (
                      <NextLink key={key} href={guestUrl}>
                        {cardEl}
                      </NextLink>
                    ) : (
                      <button
                        key={key}
                        type="button"
                        onClick={() => openCampaignForNomination(nomination)}
                        className="text-left"
                      >
                        {cardEl}
                      </button>
                    );
                  })}
                </div>

                {/* Load More button */}
                {nominationsLimit < totalNominationsCount && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => loadMore("nominations")}
                      disabled={isLoadingNominations}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {isLoadingNominations ? (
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
                )}
              </section>
            )}

            {/* Podcasts Section */}
            {(activeTab === "all" || activeTab === "podcasts") && filteredPodcasts.length > 0 && (
              <section className="space-y-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  {getSectionHeading("Podcasts")}
                </Text>

                <div className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 ${isCollapsed ? "lg:grid-cols-5" : "lg:grid-cols-4"} gap-4`}>
                  {filteredPodcasts.slice(0, podcastsLimit).map((podcast, index) => (
                    <PodcastSearchCard
                      key={`podcast-${podcast.id}`}
                      podcast={podcast}
                      index={index}
                    />
                  ))}
                </div>

                {/* Load More button */}
                {podcastsLimit < (podcastsPagination?.total ?? totalPodcastsCount) && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => loadMore("podcasts")}
                      disabled={isLoadingPodcasts}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {isLoadingPodcasts ? (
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
                )}
              </section>
            )}

            {/* Speakers Section */}
            {(activeTab === "all" || activeTab === "speakers") && filteredSpeakers.length > 0 && (
              <section className="space-y-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  {getSectionHeading("Speakers")}
                </Text>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${isCollapsed ? "lg:grid-cols-4" : "lg:grid-cols-4"} gap-6`}>
                  {filteredSpeakers.slice(0, speakersLimit).map((speaker: UserIdentity, index: number) => {
                    const speakerName = generateDisplayName(speaker);
                    const speakerImage = speaker.image_url || "/placeholder-avatar.png";
                    const speakerHandle = speaker.x_handle?.replace("@", "") || "";

                    return (
                      <NextLink
                        key={`speaker-${speaker.x_handle}-${index}`}
                        href={speakerHandle ? profileUrl(speakerHandle) : "/"}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <SpeakerCardFan
                          title={speakerName}
                          primaryImage={{
                            src: speakerImage,
                            alt: speakerName,
                          }}
                          metric={{
                            value: speaker.votes_count || 0,
                            label: "VOTES",
                          }}
                          className="w-full h-[320px]"
                        />
                      </NextLink>
                    );
                  })}
                </div>

                {/* Load More button */}
                {speakersLimit < totalSpeakersCount && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => loadMore("speakers")}
                      disabled={isLoadingSpeakers}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {isLoadingSpeakers ? (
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
                )}
              </section>
            )}

            {/* Dialogue Stewards (Fans) Section */}
            {(activeTab === "all" || activeTab === "fans") && filteredFans.length > 0 && (
              <section className="space-y-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  {getSectionHeading("Dialogue Stewards")}
                </Text>

                <div className={`grid grid-cols-2 sm:grid-cols-3 ${isCollapsed ? "lg:grid-cols-4 xl:grid-cols-5" : "lg:grid-cols-3 xl:grid-cols-4"} gap-4`}>
                  {filteredFans.slice(0, fansLimit).map((fan: UserIdentity, index: number) => {
                    const fanHandle = fan.x_handle || fan.username || "";
                    const cleanHandle = fanHandle.replace("@", "");
                    return (
                      <NextLink
                        key={`fan-${fanHandle}-${index}`}
                        href={cleanHandle ? profileUrl(cleanHandle) : "/"}
                      >
                        <FanCard
                          fan={fan}
                        />
                      </NextLink>
                    );
                  })}
                </div>

                {/* Load More button */}
                {fansLimit < totalFansCount && (
                  <div className="flex justify-center pt-4">
                    <button
                      type="button"
                      onClick={() => loadMore("fans")}
                      disabled={isLoadingFans}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {isLoadingFans ? (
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
                )}
              </section>
            )}

            {/* No Results */}
            {searchQuery &&
              filteredSpeakers.length === 0 &&
              filteredPodcasts.length === 0 &&
              filteredFans.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 px-4">
                <div className="w-16 h-16 bg-gray-100 dark:bg-[#251d3a] rounded-2xl flex items-center justify-center mb-6">
                  <Search className="w-8 h-8 text-gray-400 dark:text-[#635a6e]" />
                </div>

                <Text variant="h5" className="text-gray-900 dark:text-white mb-2 text-center">
                  No results found
                </Text>

                <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287] text-center max-w-md mb-6">
                  We couldn&apos;t find anything matching{" "}
                  <span className="font-semibold text-purple-600 dark:text-purple-400">
                    &quot;{searchQuery}&quot;
                  </span>
                </Text>

                <Button
                  variant="secondary"
                  onClick={handleResetFilters}
                >
                  Clear search
                </Button>
              </div>
            )}
          </div>

          {/* Newsletter Subscription Section */}
          <NewsletterSubscription className="mt-16" />

          {/* Looking for More Section */}
          <section className="mt-16 mb-8 space-y-6">
            <div>
              <Text variant="h4" className="text-gray-900 dark:text-white">
                Looking for more?
              </Text>
              <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287] mt-1">
                Dive deeper into the dialogue
              </Text>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { name: "Speakers", icon: Users, href: "/speakers", description: "Discover thought leaders" },
                { name: "Podcasts", icon: Mic, href: "/podcasts", description: "Shape your next episode" },
                { name: "Topics", icon: Hash, href: "/topics", description: "Browse by subject", comingSoon: true },
                { name: "Episodes", icon: Radio, href: "/episodes", description: "Latest conversations", comingSoon: true },
              ].map((item) => {
                const Icon = item.icon;
                const cardContent = (
                  <div className="flex flex-col items-center text-center space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-gray-800 group-hover:bg-purple-100 dark:group-hover:bg-purple-900/30 flex items-center justify-center transition-colors duration-200">
                      <Icon className="w-7 h-7 text-gray-500 dark:text-gray-400 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors duration-200" />
                    </div>
                    <div>
                      <Text variant="bodyL" className="text-gray-900 dark:text-white font-semibold">
                        {item.name}
                      </Text>
                      <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 mt-0.5">
                        {item.description}
                      </Text>
                    </div>
                  </div>
                );

                if (item.comingSoon) {
                  return (
                    <div
                      key={item.name}
                      onClick={() => toast.info("Coming soon!")}
                      className="group p-6 rounded-2xl bg-gray-50 dark:bg-gray-900/50 hover:bg-gray-100 dark:hover:bg-gray-800/50 border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-200 cursor-pointer"
                    >
                      {cardContent}
                    </div>
                  );
                }

                return (
                  <NextLink
                    key={item.name}
                    href={item.href}
                    className="group p-6 rounded-2xl bg-gray-50 dark:bg-gray-900/50 hover:bg-gray-100 dark:hover:bg-gray-800/50 border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-200"
                  >
                    {cardContent}
                  </NextLink>
                );
              })}
            </div>
          </section>
        </main>
      </Grid>
      {engage.modal}
    </div>
  );
}
