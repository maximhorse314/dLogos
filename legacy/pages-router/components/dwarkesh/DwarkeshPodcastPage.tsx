"use client";

import React, { useState, useCallback, useEffect, useMemo } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import useSWR from "swr";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Star } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastSignaturesCount } from "@/hooks/usePodcastSignaturesCount";
import { useNominationFieldCounts } from "@/hooks/useNominationFieldCounts";
import { useTopicEngagement } from "@/hooks/useTopicEngagement";
import { useTopics } from "@/hooks/useTopics";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { DwarkeshShareModal } from "./DwarkeshShareModal";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import type { Podcast, PodcastNomination } from "@/interfaces/podcast";

// Fetcher for SWR
const fetcher = (url: string) => fetch(url).then((res) => res.json());

// Import Dwarkesh-specific components (to be created)
import { DwarkeshHero } from "./DwarkeshHero";
import { DwarkeshCommunityHighlights } from "./DwarkeshCommunityHighlights";
import { DwarkeshFieldLeaderboards } from "./DwarkeshFieldLeaderboards";
import { DwarkeshGuestSuggestionModal } from "./DwarkeshGuestSuggestionModal";
import { DwarkeshPostVoteShareModal } from "./DwarkeshPostVoteShareModal";
import { LatestEpisodes } from "./LatestEpisodes";
import { ShapeDiscussionSection } from "@/components/nomination";
import { isTaxonomySatisfied } from "@/constants/taxonomy";
import { AtomicTopics } from "@/components/AtomicTopics";
import { generateDisplayName } from "@/utils/utils";
import { useIsAdmin } from "@/hooks/useIsAdmin";

// Field type definition
export type DwarkeshField = "Bio" | "History" | "Econ" | "Math" | "Physics" | "AI" | "Other";

export const DWARKESH_FIELDS: DwarkeshField[] = ["Bio", "History", "Econ", "Math", "Physics", "AI", "Other"];

// Sort options
export type DwarkeshSortOption = "votes" | "trending" | "recent";

// Pagination constant
const ITEMS_PER_PAGE = 12;

interface DwarkeshPodcastPageProps {
  podcast: Podcast;
  initialUrl?: string;
}

export function DwarkeshPodcastPage({ podcast, initialUrl }: DwarkeshPodcastPageProps) {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();

  // Fetch host profile for image
  const { data: hostProfileData } = useSWR(
    "/api/v2/profiles/search?x_handle=@dwarkesh_sp",
    fetcher,
    { revalidateOnFocus: false }
  );
  const hostImageUrl = hostProfileData?.data?.[0]?.image_url;

  // Modal states
  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showPodcastShareModal, setShowPodcastShareModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"suggest" | "vote" | "favorite" | null>(null);

  // Favorite state
  const { isFavorited, isLoading: favoriteLoading, toggleFavorite } = usePodcastFavorite(podcast.id);

  // Share modal data
  const [shareNomination, setShareNomination] = useState<PodcastNomination | null>(null);

  // Shape/Rally flow state
  const [atomicTopicsOpen, setAtomicTopicsOpen] = useState(false);
  const [selectedNominationForTopics, setSelectedNominationForTopics] = useState<PodcastNomination | null>(null);

  // Filter/sort state
  const [selectedField, setSelectedField] = useState<DwarkeshField | null>(null);
  const [sortBy, setSortBy] = useState<DwarkeshSortOption>("votes");

  // Pagination state
  const [page, setPage] = useState(1);
  const [allNominations, setAllNominations] = useState<PodcastNomination[]>([]);

  // Fetch nominations with pagination
  const {
    nominations: fetchedNominations,
    isLoading: nominationsLoading,
    error: nominationsError,
    mutate: mutateNominations,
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
          // Deduplicate before appending
          const existingKeys = new Set(
            prev.map((n) => `${n.podcast_id}:${n.x_handle}`)
          );
          const newItems = fetchedNominations.filter(
            (n: PodcastNomination) =>
              !existingKeys.has(`${n.podcast_id}:${n.x_handle}`)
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

  // Get top 3 nominations for hero section
  const top3Nominations = nominations.slice(0, 3);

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

      captureEvent("dwarkesh:guest_suggested", {
        podcast_id: podcast.id,
        nomination_x_handle: nomination.x_handle,
      });
    },
    [mutateNominations, podcast.id]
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
  const pageTitle = `Help Dwarkesh Find His Next Great Guest | ${podcast.name}`;
  const pageDescription = "Suggest and vote for guests you want to see on the Dwarkesh Podcast. Join the community in shaping conversations that matter.";
  const pageUrl = initialUrl || `${baseUrl}/podcasts/${podcast.slug}`;
  const pageImage = podcast.seo_image_url || podcast.image_url;

  return (
    <TooltipProvider delayDuration={0}>
      <Head>
        <title>{pageTitle}</title>
        <meta name="title" content={pageTitle} />
        <meta name="description" content={pageDescription} />
        <link rel="canonical" href={pageUrl} />

        {/* Open Graph */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content={pageUrl} />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
        {pageImage && <meta property="og:image" content={pageImage} />}

        {/* Twitter */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content={pageUrl} />
        <meta name="twitter:title" content={pageTitle} />
        <meta name="twitter:description" content={pageDescription} />
        {pageImage && <meta name="twitter:image" content={pageImage} />}
      </Head>

      <div className="min-h-screen">
        {/* Navigation Row */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12">
          <div className="flex items-center justify-between">
            {/* Back button */}
            <button
              onClick={handleBackClick}
              className="flex items-center gap-2 text-gray-400 dark:text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            {/* Favorite + Share buttons */}
            <div className="flex items-center gap-2">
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
            </div>
          </div>
        </div>

        {/* Hero Section */}
        <DwarkeshHero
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
          isLoading={nominationsLoading}
          hostImageUrl={hostImageUrl}
          topicEngagements={topicEngagements}
          onShapeClick={handleShapeClick}
          onRallyClick={handleRallyClick}
          isAdmin={isAdmin}
        />

        {/* Main Content */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          {/* Community Highlights */}
          <DwarkeshCommunityHighlights
            podcastId={podcast.id}
            podcastSlug={podcast.slug}
            podcastName={podcast.name}
          />

          {/* Field Leaderboards */}
          <DwarkeshFieldLeaderboards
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

          {/* Aggregated Topics - Using ShapeDiscussionSection in podcast-wide mode */}
          <ShapeDiscussionSection
            podcastId={podcast.id}
            podcastSlug={podcast.slug}
            podcastName={podcast.name}
            // No speakerXHandle = podcast-wide aggregation mode
            title="What should Dwarkesh cover next?"
            subtitle="Upvote the topics and questions you want explored on the pod"
            compact
            showSpeakerNames
            defaultSort="most_upvoted"
            onAuthRequired={() => setShowAuthDialog(true)}
            isAdmin={isAdmin}
            podcastImageUrl={podcast.image_url}
            // Unused props required by interface (empty values are fine)
            questions={[]}
            topics={[]}
            newQuestion=""
            onNewQuestionChange={() => {}}
            onAskQuestion={() => {}}
            taxonomyLikelySatisfied={isTaxonomySatisfied(podcast.categories, podcast.tags)}
          />

          {/* Latest Episodes from RSS */}
          <LatestEpisodes
            podcastId={podcast.id}
            feedUrl={podcast.feed_url}
          />
        </div>

        {/* Guest Suggestion Modal */}
        <DwarkeshGuestSuggestionModal
          isOpen={showSuggestionModal}
          onClose={() => setShowSuggestionModal(false)}
          onSuccess={handleSuggestionSuccess}
          podcast={podcast}
        />

        {/* Post-Vote Share Modal */}
        {shareNomination && (
          <DwarkeshPostVoteShareModal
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
          description="Join the community to suggest and vote for guests you want to see on the Dwarkesh Podcast."
        />

        {/* Podcast Share Modal */}
        <DwarkeshShareModal
          isOpen={showPodcastShareModal}
          onClose={() => setShowPodcastShareModal(false)}
          podcast={podcast}
          shareUrl={pageUrl}
        />
      </div>
    </TooltipProvider>
  );
}

export default DwarkeshPodcastPage;
