"use client";

import React, { useState, useCallback, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import useSWR from "swr";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowLeft, Star, Users } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastSignaturesCount } from "@/hooks/usePodcastSignaturesCount";
import { useNominationFieldCounts } from "@/hooks/useNominationFieldCounts";
import { useTopicEngagement } from "@/hooks/useTopicEngagement";
import { useTopics } from "@/hooks/useTopics";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { PodcastShareModalV2 } from "./PodcastShareModalV2";
import { captureEvent } from "@/utils/analytics";
import { stripHtml } from "@/utils/stripHtml";
import type { Podcast, PodcastNomination, PodcastEmbeddedMedia, PodcastPageSection, PodcastPageConfig } from "@/interfaces/podcast";
import { AddVoterFromTweetDialog } from "@/components/podcast/AddVoterFromTweetDialog";
import { AdminEditButton } from "@/components/admin/AdminEditButton";
import { PodcastEmbeddedMediaGrid } from "@/components/podcast/PodcastEmbeddedMediaGrid";
import { DeepDiveSection } from "@/components/podcast/DeepDiveSection";
import { RecentVotes } from "@/components/RecentVotes";
import { Card, CardContent } from "@/components/ui/card";

// Fetcher for SWR
const fetcher = (url: string) => fetch(url).then((res) => res.json());

// Import V2 podcast components
import { PodcastHeroV2 } from "./PodcastHeroV2";
import { CommunityHighlightsV2 } from "./CommunityHighlightsV2";
import { FieldLeaderboardsV2 } from "./FieldLeaderboardsV2";
import { GuestSuggestionModalV2 } from "./GuestSuggestionModalV2";
import { PostVoteShareModalV2 } from "./PostVoteShareModalV2";
import { ClaimPodcastCTA } from "./ClaimPodcastCTA";
import { LatestEpisodes } from "@/components/dwarkesh/LatestEpisodes";
import { ShapeDiscussionSection } from "@/components/nomination";
import { isTaxonomySatisfied } from "@/constants/taxonomy";
import { AtomicTopics } from "@/components/AtomicTopics";
import { generateDisplayName, isWhitelistedEmail } from "@/utils/utils";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import SEOHead from "@/components/SEOHead";

// Sort options
export type SortOption = "votes" | "trending" | "recent";

// Pagination constant
const ITEMS_PER_PAGE = 12;

const DEFAULT_SECTIONS: PodcastPageSection[] = [
  { id: "latest_episodes",      visible: true, order: 1 },
  { id: "community_highlights", visible: true, order: 2 },
  { id: "topics_questions",     visible: true, order: 3 },
  { id: "guest_suggestions",    visible: true, order: 4 },
  { id: "dive_deeper",          visible: true, order: 5 },
];

interface PodcastPageV2Props {
  podcast: Podcast;
  initialUrl?: string;
  shareImageUrl?: string;
  initialPodcastMedia?: PodcastEmbeddedMedia[];
  initialPodcastLinks?: PodcastEmbeddedMedia[];
  initialTopNominees?: import("@/lib/load-podcast-detail").TopNominee[];
  initialTotalVoteCount?: number;
  initialTopTopics?: import("@/lib/load-podcast-detail").TopTopic[];
  onSeedPage?: () => void;
  onSeedSuccess?: (data: import("@/components/admin/SeedPageModal/SeedPageModal").SeedPageSuccessData) => void;
  onPageConfigChange?: (config: PodcastPageConfig | null) => void;
  onPodcastUpdate?: (partial: Partial<Podcast>) => void;
}



export function PodcastPageV2({
  podcast,
  initialUrl,
  shareImageUrl,
  initialPodcastMedia = [],
  initialPodcastLinks = [],
  onSeedPage,
  onSeedSuccess,
  onPageConfigChange,
  onPodcastUpdate,
}: PodcastPageV2Props) {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const hostHandle = podcast.hosts?.[0]?.x_handle?.replace(/^@/, "") ?? null;
  const canAddVoterFromTweet = !!(userSignedIn && userInfo?.email && isWhitelistedEmail(userInfo.email));

  // Fetch host profile for image
  const hostSearchUrl = hostHandle
    ? `/api/v2/profiles/search?x_handle=@${hostHandle}&skipAutoCreate=true&limit=1`
    : null;
  const { data: hostProfileData } = useSWR(
    hostSearchUrl,
    fetcher,
    { revalidateOnFocus: false }
  );
  const hostProfile = hostProfileData?.data?.[0];
  const hostImageUrl = hostProfile?.image_url;
  const hostDisplayName = hostProfile
    ? [hostProfile.first_name, hostProfile.last_name].filter(Boolean).join(" ") ||
      hostProfile.x_handle?.replace(/^@/, "")
    : undefined;

  // Page layout config — derived from podcast prop (kept fresh via usePodcast in parent)
  const pageConfig = podcast.page_config ?? null;

  const orderedSections = (pageConfig?.sections ?? DEFAULT_SECTIONS)
    .filter(s => s.visible)
    .sort((a, b) => a.order - b.order);

  // Modal states
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPodcastShareModal, setShowPodcastShareModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [showAddVoterFromTweetDialog, setShowAddVoterFromTweetDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"suggest" | "vote" | "favorite" | null>(null);

  // Favorite state
  const { isFavorited, isLoading: favoriteLoading, toggleFavorite } = usePodcastFavorite(podcast.id);

  // Share modal data
  const [shareNomination, setShareNomination] = useState<PodcastNomination | null>(null);

  // Shape/Rally flow state
  const [atomicTopicsOpen, setAtomicTopicsOpen] = useState(false);
  const [selectedNominationForTopics, setSelectedNominationForTopics] = useState<PodcastNomination | null>(null);

  // Filter/sort state
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>("votes");

  // Pagination state
  const [page, setPage] = useState(1);
  const [allNominations, setAllNominations] = useState<PodcastNomination[]>([]);

  // Fetch top 3 nominations for hero (always sorted by votes, independent of leaderboard filters)
  const {
    nominations: heroNominations,
    isLoading: heroNominationsLoading,
    mutate: mutateHeroNominations,
  } = usePodcastNominations({
    podcastId: podcast.id,
    groupByVoter: false,
    limitVotes: 4,
    pageNominations: 1,
    limitNominations: 3,
    includePodcast: false,
    includeNominee: true,
    sortBy: "votes",
  });

  // Fetch nominations with pagination for leaderboard
  const {
    nominations: fetchedNominations,
    isLoading: nominationsLoading,
    mutate: mutateLeaderboardNominations,
  } = usePodcastNominations({
    podcastId: podcast.id,
    groupByVoter: false,
    limitVotes: 4,
    pageNominations: page,
    limitNominations: ITEMS_PER_PAGE,
    includePodcast: false,
    includeNominee: true,
    includeVotesPodcast: false,
    includeVotesNominee: false,
    // Map our sort options to the hook's supported values
    // trending uses "votes" since the hook will use votes_count_period via the days parameter
    sortBy: sortBy === "recent" ? "created_at" : "votes",
    days: sortBy === "trending" ? 7 : undefined,
    // Server-side field filtering
    field: selectedField || undefined,
  });

  // Mutate both hero and leaderboard nominations
  const mutateNominations = useCallback(() => {
    mutateHeroNominations();
    mutateLeaderboardNominations();
  }, [mutateHeroNominations, mutateLeaderboardNominations]);

  // Accumulate nominations across pages
  // When page is 1 (initial load or after filter change), replace all data
  // When page > 1 (load more), append new data
  // Only update when not loading to avoid clearing during filter transitions
  useEffect(() => {
    if (!nominationsLoading && fetchedNominations) {
      if (page === 1) {
        // Replace all nominations when on page 1 (handles filter changes)
        setAllNominations(fetchedNominations);
      } else if (fetchedNominations.length > 0) {
        setAllNominations((prev) => {
          // Deduplicate before appending. Key by profile id (slug fallback) —
          // x_handle is null for X-less nominees and would collapse them.
          const keyOf = (n: PodcastNomination) =>
            `${n.podcast_id}:${n.nominee_profile_id ?? n.slug ?? n.x_handle}`;
          const existingKeys = new Set(prev.map(keyOf));
          const newItems = fetchedNominations.filter(
            (n: PodcastNomination) => !existingKeys.has(keyOf(n))
          );
          return [...prev, ...newItems];
        });
      }
    }
  }, [fetchedNominations, page, nominationsLoading]);

  // Reset pagination on sort or field change
  // Don't clear allNominations here - the accumulation effect will replace it
  // when page is 1 and new data arrives. This prevents a flash of empty state.
  useEffect(() => {
    setPage(1);
  }, [sortBy, selectedField]);

  // Pagination helpers
  const hasMoreNominations = fetchedNominations?.length === ITEMS_PER_PAGE;
  const handleLoadMore = useCallback(() => {
    setPage((prev) => prev + 1);
  }, []);

  // Use accumulated nominations
  const nominations = allNominations;

  // Build nomination keys for topic engagement hook
  const nominationKeys = useMemo(() => {
    if (!podcast.id || !nominations?.length) return [];
    return nominations.map(n => ({
      podcastId: podcast.id,
      speakerXHandle: n.x_handle || ""
    })).filter(n => n.speakerXHandle);
  }, [podcast.id, nominations]);

  // Fetch topic engagements for all nominations
  const { engagements: topicEngagements, setEngaged } = useTopicEngagement({
    nominations: nominationKeys,
    enabled: userSignedIn && !!podcast.id && nominationKeys.length > 0
  });

  // Fetch signature counts
  const { count: totalSignaturesCount } = usePodcastSignaturesCount({
    podcastId: podcast.id,
  });

  // Fetch nomination field counts (includes total unique nominees)
  const { total: totalNominees } = useNominationFieldCounts({
    podcastId: podcast.id,
  });
  // Fetch topic/question counts for hero stats (podcast-wide)
  const { pagination: topicsPagination } = useTopics({
    podcastId: podcast.id,
    type: "statement",
    limit: 1, // We only need the total_count
    enabled: !!podcast.id,
  });
  const { pagination: questionsPagination } = useTopics({
    podcastId: podcast.id,
    type: "question",
    limit: 1, // We only need the total_count
    enabled: !!podcast.id,
  });

  // Note: Aggregated topics/questions are now fetched directly by ShapeDiscussionSection

  // Use dedicated hero nominations (independent of leaderboard sort/filter)
  const top3Nominations = heroNominations;
  const blufSummary = useMemo(() => {
    const topNames = top3Nominations
      .slice(0, 3)
      .map((nomination: PodcastNomination) => generateDisplayName(nomination.nominee))
      .filter((name: string | null | undefined): name is string => Boolean(name));

    const opening = `${podcast.name} already has ${(totalNominees || 0).toLocaleString()} nominated guests and ${(totalSignaturesCount || 0).toLocaleString()} fan votes on dLogos.`;
    const momentum = topNames.length > 0
      ? `Listener demand is currently clustered around ${topNames.join(", ")}.`
      : "Listener demand is still open, so early nominations can still define the leaderboard.";
    const context = `Fans have also proposed ${(topicsPagination?.total_count || 0).toLocaleString()} topics and ${(questionsPagination?.total_count || 0).toLocaleString()} questions for future episodes.`;

    return { opening, momentum, context };
  }, [
    podcast.name,
    top3Nominations,
    totalNominees,
    totalSignaturesCount,
    topicsPagination?.total_count,
    questionsPagination?.total_count,
  ]);

  // Check if user is admin (for featured tab visibility)
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = !!(userSignedIn && adminControls);

  // Server-side filtering is now handled by the usePodcastNominations hook
  // No client-side filtering needed
  const filteredNominations = nominations;

  // Handle suggest guest button click
  const handleSuggestGuest = useCallback(() => {
    if (!userSignedIn) {
      setPendingAction("suggest");
      setShowAuthDialog(true);
      return;
    }
    setShowSuggestionModal(true);
  }, [userSignedIn]);

  // Handle vote on a nomination
  const handleVote = useCallback(
    async (nomination: PodcastNomination) => {
      if (!userSignedIn) {
        setPendingAction("vote");
        setShowAuthDialog(true);
        return;
      }

      // The actual vote will be handled by the leaderboard component
      // After successful vote, show share modal
      setShareNomination(nomination);
      setShowShareModal(true);
    },
    [userSignedIn]
  );

  // Handle auth dialog completion
  const handleAuthComplete = useCallback(
    (result?: any) => {
      setShowAuthDialog(false);
      if (result) {
        if (pendingAction === "suggest") {
          setShowSuggestionModal(true);
        } else if (pendingAction === "favorite") {
          // Trigger favorite after auth
          toggleFavorite(podcast.name);
        }
      }
      setPendingAction(null);
    },
    [pendingAction, toggleFavorite, podcast.name]
  );

  // Handle suggestion submission success
  const handleSuggestionSuccess = useCallback(
    (nomination: PodcastNomination) => {
      setShowSuggestionModal(false);
      setShareNomination(nomination);
      setShowShareModal(true);
      mutateNominations();

      captureEvent("podcast:guest_suggested", {
        podcast_id: podcast.id,
        podcast_slug: podcast.slug,
        nomination_x_handle: nomination.x_handle,
      });
    },
    [mutateNominations, podcast.id, podcast.slug]
  );

  // Handle "Shape" button click - opens AtomicTopics modal
  const handleShapeClick = useCallback((nomination: PodcastNomination) => {
    setSelectedNominationForTopics(nomination);
    setAtomicTopicsOpen(true);
  }, []);

  // Handle "Rally" button click - opens Share modal
  const handleRallyClick = useCallback((nomination: PodcastNomination) => {
    setShareNomination(nomination);
    setShowShareModal(true);
  }, []);

  // Handle engagement change (user created/upvoted topic)
  const handleEngagementChange = useCallback(() => {
    if (selectedNominationForTopics && podcast.id) {
      setEngaged(podcast.id, selectedNominationForTopics.x_handle || "");
    }
  }, [selectedNominationForTopics, podcast.id, setEngaged]);

  // Handle favorite button click
  const handleFavoriteClick = useCallback(() => {
    if (!userSignedIn) {
      setPendingAction("favorite");
      setShowAuthDialog(true);
      return;
    }
    toggleFavorite(podcast.name);
  }, [userSignedIn, toggleFavorite, podcast.name]);

  // Handle back button click
  const handleBackClick = useCallback(() => {
    // Check if there's history to go back to (more than just the current page)
    if (typeof window !== "undefined" && window.history.length > 2) {
      router.back();
    } else {
      // Default to podcasts list
      router.push("/podcasts/");
    }
  }, [router]);

  // SEO
  const baseUrl = initialUrl
    ? new URL(initialUrl).origin
    : typeof window !== "undefined"
    ? window.location.origin
    : "https://dlogos.xyz";
  const heroTitle = podcast.hero_title || `Help ${podcast.name} Find Their Next Great Guest`;
  const pageTitle = `${heroTitle} | dLogos`;
  const pageDescription =
    podcast.hero_description ||
    stripHtml(podcast.description) ||
    `Suggest and vote for guests you want to see on ${podcast.name}. Join the community in shaping conversations that matter.`;
  const pageUrl = initialUrl || `${baseUrl}/podcasts/${podcast.slug}`;
  const pageImage = shareImageUrl || podcast.seo_image_url || podcast.image_url;
  const pageKeywords = [
    podcast.name,
    `${podcast.name} podcast`,
    `${podcast.name} guests`,
    `vote for ${podcast.name} guests`,
    "podcast guest nominations",
    "audience-driven podcasting",
    "podcast listener demand",
  ].join(", ");

  return (
    <TooltipProvider delayDuration={0}>
      <SEOHead
        title={pageTitle}
        description={pageDescription}
        url={pageUrl}
        canonical={pageUrl}
        image={pageImage}
        keywords={pageKeywords}
      />
      {/* JSON-LD now emitted from pages/podcasts/[slug]/index.tsx via buildPodcastSeriesWithNomineesJsonLd */}

      <div className="min-h-screen">
        {/* Navigation Row */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12">
          <section className="sr-only" aria-hidden="false">
            <p>{blufSummary.opening}</p>
            <p>{blufSummary.momentum}</p>
            <p>{blufSummary.context}</p>
          </section>

          <div className="flex items-center justify-between">
            {/* Back button */}
            <button
              onClick={handleBackClick}
              className="flex items-center gap-2 text-gray-400 dark:text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            {/* Actions */}
            <div className="flex items-center gap-2">
              {canAddVoterFromTweet && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      className="px-3 py-2 flex items-center justify-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
                      onClick={() => setShowAddVoterFromTweetDialog(true)}
                      aria-label="Add voter from tweet"
                    >
                      <Users className="w-4 h-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" sideOffset={5}>
                    <p>Add voter from tweet</p>
                  </TooltipContent>
                </Tooltip>
              )}

              {/* Claim Podcast */}
              <ClaimPodcastCTA podcastName={podcast.name} />

              {/* Favorite Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="px-3 py-2 flex items-center justify-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
                    onClick={handleFavoriteClick}
                    disabled={favoriteLoading}
                  >
                    <Star
                      className={`w-4 h-4 transition-all duration-200 ${
                        isFavorited
                          ? "fill-yellow-400 text-yellow-400 scale-110"
                          : "hover:text-yellow-400"
                      }`}
                    />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={5}>
                  <p>{isFavorited ? "Remove from favorites" : "Add to favorites"}</p>
                </TooltipContent>
              </Tooltip>

              {/* Share Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="px-3 py-2 flex items-center justify-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
                    onClick={() => setShowPodcastShareModal(true)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                      <polyline points="16 6 12 2 8 6" />
                      <line x1="12" y1="2" x2="12" y2="15" />
                    </svg>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={5}>
                  <p>Share this page</p>
                </TooltipContent>
              </Tooltip>

              {isAdmin && (
                <AdminEditButton
                  context="podcast"
                  podcast={{
                    id: podcast.id,
                    name: podcast.name,
                    slug: podcast.slug,
                    image_url: podcast.image_url,
                    feed_url: podcast.feed_url,
                    description: podcast.description,
                    host: podcast.host,
                    host_x_handle: podcast.hosts?.[0]?.x_handle ?? null,
                    categories: podcast.categories,
                    social_links: podcast.social_links,
                  }}
                  onSuccess={() => {
                    mutateNominations();
                  }}
                  pageConfig={pageConfig}
                  onLayoutSaved={(config) => { onPageConfigChange?.(config); }}
                  onSeedPage={onSeedPage}
                  seedPageLabel="Switch to V3"
                  onSeedSuccess={onSeedSuccess}
                  variant="ghost"
                  size="sm"
                  iconOnly
                  className="px-3 py-2"
                />
              )}
            </div>
          </div>
        </div>

        {/* Hero Section */}
        <PodcastHeroV2
          podcast={podcast}
          topNominations={top3Nominations}
          totalNominees={totalNominees || 0}
          totalVotes={totalSignaturesCount || 0}
          totalTopics={topicsPagination?.total_count || 0}
          totalQuestions={questionsPagination?.total_count || 0}
          onSuggestGuest={handleSuggestGuest}
          onVote={handleVote}
          onRequireAuth={() => {
            setPendingAction("vote");
            setShowAuthDialog(true);
          }}
          mutateNominations={mutateNominations}
          isLoading={heroNominationsLoading}
          hostImageUrl={hostImageUrl}
          hostDisplayName={hostDisplayName}
          topicEngagements={topicEngagements}
          onShapeClick={handleShapeClick}
          onRallyClick={handleRallyClick}
          isAdmin={isAdmin}
          heroConfig={pageConfig?.hero}
          onImageUpdate={(imageUrl) => {
            onPodcastUpdate?.({ image_url: imageUrl });
          }}
        />

        {/* Main Content */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-36">
          {orderedSections.map(section => {
            switch (section.id) {
              case "community_highlights":
                return (
                  <CommunityHighlightsV2
                    key="community_highlights"
                    podcastId={podcast.id}
                    podcastSlug={podcast.slug}
                    podcastName={podcast.name}
                  />
                );
              case "guest_suggestions":
                return (
                  <FieldLeaderboardsV2
                    key="guest_suggestions"
                    nominations={filteredNominations}
                    selectedField={selectedField}
                    onFieldChange={setSelectedField}
                    sortBy={sortBy}
                    onSortChange={setSortBy}
                    onVote={handleVote}
                    onSuggestGuest={handleSuggestGuest}
                    podcast={podcast}
                    podcastId={podcast.id}
                    podcastSlug={podcast.slug}
                    isLoading={nominationsLoading && page === 1}
                    isLoadingMore={nominationsLoading && page > 1}
                    hasMore={hasMoreNominations}
                    onLoadMore={handleLoadMore}
                    mutateNominations={mutateNominations}
                    topicEngagements={topicEngagements}
                    onShapeClick={handleShapeClick}
                    onRallyClick={handleRallyClick}
                    onRequireAuth={() => {
                      setPendingAction("vote");
                      setShowAuthDialog(true);
                    }}
                    isAdmin={isAdmin}
                  />
                );
              case "topics_questions":
                return (
                  <ShapeDiscussionSection
                    key="topics_questions"
                    podcastId={podcast.id}
                    podcastSlug={podcast.slug}
                    podcastName={podcast.name}
                    title="Topics and Questions"
                    subtitle={`What should ${podcast.name} cover next?`}
                    compact
                    showSpeakerNames
                    defaultSort="most_upvoted"
                    onAuthRequired={() => setShowAuthDialog(true)}
                    isAdmin={isAdmin}
                    questions={[]}
                    topics={[]}
                    newQuestion=""
                    onNewQuestionChange={() => {}}
                    onAskQuestion={() => {}}
                    taxonomyLikelySatisfied={isTaxonomySatisfied(podcast.categories, podcast.tags)}
                  />
                );
              case "latest_episodes":
                return (
                  <LatestEpisodes
                    key="latest_episodes"
                    podcastId={podcast.id}
                    feedUrl={podcast.feed_url}
                  />
                );
              case "dive_deeper":
                return initialPodcastLinks.length > 0 ? (
                  <section key="dive_deeper">
                    <Card>
                      <CardContent className="p-6">
                        <DeepDiveSection links={initialPodcastLinks} />
                      </CardContent>
                    </Card>
                  </section>
                ) : null;
              default:
                return null;
            }
          })}

          <div className="pt-2">
            <RecentVotes />
          </div>
        </div>

        {/* Guest Suggestion Modal */}
        <GuestSuggestionModalV2
          isOpen={showSuggestionModal}
          onClose={() => setShowSuggestionModal(false)}
          onSuccess={handleSuggestionSuccess}
          podcast={podcast}
        />

        {/* Post-Vote Share Modal */}
        {shareNomination && (
          <PostVoteShareModalV2
            isOpen={showShareModal}
            onClose={() => {
              setShowShareModal(false);
              setShareNomination(null);
            }}
            nomination={shareNomination}
            podcast={podcast}
          />
        )}

        {/* AtomicTopics Modal - Opens when user clicks "Shape" */}
        {selectedNominationForTopics && (
          <AtomicTopics
            open={atomicTopicsOpen}
            onOpenChange={setAtomicTopicsOpen}
            podcastId={podcast.id}
            podcastSlug={podcast.slug}
            speakerXHandle={selectedNominationForTopics.x_handle || ""}
            // Profile id too: with only a handle, an X-less guest sends NO
            // speaker filter, so the modal lists the whole podcast's topics and
            // submissions save un-attributed (both identities null makes the sync
            // trigger treat the topic as podcast-level).
            speakerProfileId={selectedNominationForTopics.nominee_profile_id || undefined}
            onEngagementChange={handleEngagementChange}
            hasVotedForGuest={true}
            guestName={generateDisplayName(selectedNominationForTopics.nominee)}
          />
        )}

        {/* Auth Dialog */}
        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={handleAuthComplete}
          allowEditEmail={true}
          title={
            pendingAction === "suggest"
              ? "Sign in to suggest a guest"
              : pendingAction === "favorite"
              ? "Sign in to favorite"
              : "Sign in to vote"
          }
          description={`Join the community to suggest and vote for guests you want to see on ${podcast.name}.`}
        />

        {canAddVoterFromTweet && (
          <AddVoterFromTweetDialog
            open={showAddVoterFromTweetDialog}
            onOpenChange={setShowAddVoterFromTweetDialog}
            podcast={podcast}
          />
        )}

        {/* Podcast Share Modal */}
        <PodcastShareModalV2
          isOpen={showPodcastShareModal}
          onClose={() => setShowPodcastShareModal(false)}
          podcast={podcast}
          shareUrl={pageUrl}
        />

      </div>
    </TooltipProvider>
  );
}

export default PodcastPageV2;
