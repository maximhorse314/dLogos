"use client";

import React, { useState, useCallback, useMemo, memo, useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import Link from "next/link";
import { Button } from "@/components/ui/atoms/button/Button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Loader2,
  Plus,
  TrendingUp,
  Clock,
  Award,
  Search,
  X,
  LayoutGrid,
  List,
  MoreVertical,
  Star,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { FavoriteButton } from "@/components/FavoriteButton";
import { useKOLFavorite } from "@/hooks/useKOLFavorite";
import { useAuthState } from "@/hooks/useAuthState";
import { generateDisplayName, generatePodGuestUrl, getAvatarImageUrl, getInitials } from "@/utils/utils";
import { useQuickVote } from "@/hooks/useQuickVote";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { useNominationFieldCounts } from "@/hooks/useNominationFieldCounts";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { cn } from "@/utils/utils";
import type { Podcast, PodcastNomination, PodcastNominationVote } from "@/interfaces/podcast";
import type { SortOption } from "./PodcastPageV2";
import { NominationStatusBadge } from "./NominationStatusBadge";
import { getSpeakerProfilePath } from "@/utils/url-helpers";

type ViewMode = "grid" | "leaderboard";

const SORT_OPTIONS: { value: SortOption; label: string; icon: React.ReactNode }[] = [
  { value: "votes", label: "Top", icon: <Award className="w-4 h-4" /> },
  { value: "recent", label: "New", icon: <Clock className="w-4 h-4" /> },
  { value: "trending", label: "Trending", icon: <TrendingUp className="w-4 h-4" /> },
];

interface FieldLeaderboardsV2Props {
  nominations: PodcastNomination[];
  selectedField: string | null;
  onFieldChange: (field: string | null) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  onVote: (nomination: PodcastNomination) => void;
  onSuggestGuest: () => void;
  podcast: Podcast;
  podcastId: string;
  podcastSlug: string;
  isLoading?: boolean;
  isLoadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  mutateNominations: () => void;
  topicEngagements?: Map<string, boolean>;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  onRequireAuth?: () => void;
  isAdmin?: boolean;
}

// Button state type
type ButtonState = "vote" | "shape" | "rally";

// ============================================
// MEMOIZED COMPONENTS FOR LEADERBOARD
// ============================================

// Memoized VoteButton component
const VoteButton = memo(({
  nomination,
  podcast,
  podcastId,
  onVoteSuccess,
  hasEngagedWithTopics = false,
  onShapeClick,
  onRallyClick,
  onRequireAuth,
  className = "",
}: {
  nomination: PodcastNomination;
  podcast: Podcast;
  podcastId: string;
  onVoteSuccess: (nomination: PodcastNomination) => void;
  hasEngagedWithTopics?: boolean;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  onRequireAuth?: () => void;
  className?: string;
}) => {
  const { userSignedIn } = useAuthState();

  // Read-only (d12): tells this button whether to show Vote vs Shape/Rally.
  // Casting goes through useEngageQuickVote below, never this hook's write
  // methods — they no longer exist (see docs/tech-debt.md).
  const { hasVoted, isLoading } = useQuickVote({
    podcastId,
    xHandle: nomination.x_handle || "",
  });

  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: () => onVoteSuccess(nomination),
  });

  const buttonState: ButtonState = useMemo(() => {
    if (!hasVoted) return "vote";
    if (!hasEngagedWithTopics) return "shape";
    return "rally";
  }, [hasVoted, hasEngagedWithTopics]);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Check authentication for all actions
    if (!userSignedIn) {
      onRequireAuth?.();
      return;
    }

    switch (buttonState) {
      case "vote":
        quickVoteEngage.trigger({
          speaker: {
            id: nomination.nominee?.id,
            slug: nomination.nominee?.slug,
            x_handle: nomination.x_handle || undefined,
            first_name: nomination.nominee?.first_name,
            last_name: nomination.nominee?.last_name,
            image_url: nomination.nominee?.image_url,
          } as never,
          podcast,
        });
        break;
      case "shape":
        onShapeClick?.(nomination);
        break;
      case "rally":
        onRallyClick?.(nomination);
        break;
    }
  };

  return (
    <>
      <Button
        onClick={handleClick}
        disabled={isLoading}
        variant={buttonState === "vote" ? "primary" : "secondary"}
        size="sm"
        className={cn("min-w-[72px]", className)}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : buttonState === "vote" ? (
          "Vote"
        ) : buttonState === "shape" ? (
          "Shape"
        ) : (
          "Rally"
        )}
      </Button>
      {quickVoteEngage.modal}
    </>
  );
});
VoteButton.displayName = "VoteButton";

// Memoized FavoriteButtonWrapper component
const FavoriteButtonWrapper = memo(({
  nomineeHandle,
  nomineeData,
}: {
  nomineeHandle: string;
  nomineeData?: any;
}) => {
  const { userSignedIn } = useAuthState();
  const { isFavorited, isLoading, toggleFavorite } = useKOLFavorite(nomineeHandle);

  const handleFavoriteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!userSignedIn) {
      return;
    }

    toggleFavorite(undefined, nomineeData);
  };

  // Only show if user is signed in
  if (!userSignedIn) {
    return null;
  }

  return (
    <TooltipProvider delayDuration={0}>
      <FavoriteButton
        handleClick={handleFavoriteClick}
        isLoading={isLoading}
        isFavorited={isFavorited}
      />
    </TooltipProvider>
  );
});
FavoriteButtonWrapper.displayName = "FavoriteButtonWrapper";

// ============================================
// CARD COMPONENTS
// ============================================

// Single nomination card component - vertical layout matching main podcast page
function NominationCard({
  nomination,
  podcast,
  rank,
  podcastSlug,
  podcastId,
  onVoteSuccess,
  hasEngagedWithTopics = false,
  onShapeClick,
  onRallyClick,
  onRequireAuth,
  isAdmin,
  mutateNominations,
}: {
  nomination: PodcastNomination;
  podcast: Podcast;
  rank: number;
  podcastSlug: string;
  podcastId: string;
  onVoteSuccess: (nomination: PodcastNomination) => void;
  hasEngagedWithTopics?: boolean;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  onRequireAuth?: () => void;
  isAdmin?: boolean;
  mutateNominations?: () => void;
}) {
  const { userSignedIn } = useAuthState();
  const displayName = generateDisplayName(nomination.nominee) || nomination.x_handle || "Anonymous";
  const avatarUrl = getAvatarImageUrl(nomination.nominee?.image_url || nomination.image_url);
  const initials = getInitials(displayName);
  // Ensure x_handle has @ prefix for URL generation (generatePodGuestUrl requires it)
  const xHandleForUrl = nomination.x_handle?.startsWith("@")
    ? nomination.x_handle
    : `@${nomination.x_handle || ""}`;
  const guestUrl = generatePodGuestUrl(podcastSlug, xHandleForUrl);
  const formattedXHandle = `@${nomination.x_handle?.replace("@", "") || ""}`;
  const speakerProfileUrl = getSpeakerProfilePath(nomination.nominee || { x_handle: nomination.x_handle });

  // Read-only (d12): tells this card whether to show Vote vs Shape/Rally.
  // Casting goes through useEngageQuickVote below, never this hook's write
  // methods — they no longer exist (see docs/tech-debt.md).
  const { hasVoted, isLoading: isVoting } = useQuickVote({
    podcastId,
    xHandle: nomination.x_handle || "",
  });

  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: () => {
      onVoteSuccess(nomination);
    },
  });

  // Determine button state
  const buttonState: ButtonState = useMemo(() => {
    if (!hasVoted) return "vote";
    if (!hasEngagedWithTopics) return "shape";
    return "rally";
  }, [hasVoted, hasEngagedWithTopics]);

  const handleVote = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!userSignedIn) {
      onRequireAuth?.();
      return;
    }

    quickVoteEngage.trigger({
      speaker: {
        id: nomination.nominee?.id,
        slug: nomination.nominee?.slug,
        x_handle: nomination.x_handle || undefined,
        first_name: nomination.nominee?.first_name,
        last_name: nomination.nominee?.last_name,
        image_url: nomination.nominee?.image_url,
      } as never,
      podcast,
    });
  };

  const handleButtonClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!userSignedIn) {
      onRequireAuth?.();
      return;
    }

    switch (buttonState) {
      case "vote":
        handleVote(e);
        break;
      case "shape":
        onShapeClick?.(nomination);
        break;
      case "rally":
        onRallyClick?.(nomination);
        break;
    }
  };

  const handleCardClick = () => {
    if (guestUrl) {
      window.location.href = guestUrl;
    }
  };

  return (
    <div
      onClick={handleCardClick}
      className="group relative bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 rounded-xl p-5 hover:shadow-lg hover:border-gray-200 dark:hover:border-gray-700 transition-all duration-300 hover:-translate-y-1 cursor-pointer"
    >
      {/* Top row: Rank and actions */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-gray-400 dark:text-gray-500">
          #{rank}
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => e.stopPropagation()}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => e.stopPropagation()}
            className="p-1.5 rounded-lg text-gray-400 hover:text-amber-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <Star className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Centered avatar with gold ring */}
      <div className="flex flex-col items-center text-center space-y-2">
        <Link
          href={guestUrl || "#"}
          onClick={(e) => e.stopPropagation()}
          className="block"
        >
          <Avatar
            src={avatarUrl ?? undefined}
            alt={displayName}
            fallback={initials}
            size="xl"
            isSpeaker
            clickable
          />
        </Link>

        {/* Name, handle, and status */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-center gap-1.5">
            {speakerProfileUrl ? (
              <Link
                href={speakerProfileUrl}
                onClick={(e) => e.stopPropagation()}
                className="font-semibold text-gray-900 transition hover:text-amber-700 dark:text-gray-100 dark:hover:text-amber-300 text-sm truncate"
              >
                {displayName}
              </Link>
            ) : (
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 text-sm truncate">
                {displayName}
              </h3>
            )}
            {(nomination.status !== "accepted" || isAdmin) && (
              <span onClick={(e) => e.stopPropagation()}>
                <NominationStatusBadge
                  podcastId={podcastId}
                  xHandle={nomination.x_handle || ""}
                  status={nomination.status || "accepted"}
                  statusUrl={nomination.status_url}
                  statusNote={nomination.status_note}
                  isAdmin={isAdmin}
                  onStatusChange={mutateNominations}
                  size="sm"
                />
              </span>
            )}
          </div>
          {speakerProfileUrl ? (
            <Link
              href={speakerProfileUrl}
              onClick={(e) => e.stopPropagation()}
              className="text-xs text-gray-500 transition hover:text-amber-700 dark:text-gray-400 dark:hover:text-amber-300"
            >
              {formattedXHandle}
            </Link>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {formattedXHandle}
            </p>
          )}
        </div>

        {/* Vote count with voter avatars */}
        <div className="flex items-center justify-center gap-2 py-2">
          <span className="text-xl font-bold text-gray-900 dark:text-gray-100">
            {(nomination.votes_count || 0).toLocaleString()}
          </span>
          {nomination.votes && nomination.votes.length > 0 && (
            <div className="flex items-center -space-x-1.5">
              {nomination.votes.slice(0, 3).map((vote: PodcastNominationVote) => (
                <HexagonVoterAvatar
                  key={vote.id}
                  src={getAvatarImageUrl(vote.voter?.image_url)}
                  alt={generateDisplayName(vote.voter)}
                  initials={getInitials(generateDisplayName(vote.voter))}
                  size="xs"
                />
              ))}
              {nomination.votes_count && nomination.votes_count > 3 && (
                <span className="pl-2 text-xs text-gray-400 dark:text-gray-500">
                  +{nomination.votes_count - 3}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Vote/Shape/Rally button */}
        <div className="w-full mt-2">
          <Button
            onClick={handleButtonClick}
            disabled={isVoting}
            variant={buttonState === "vote" ? "primary" : "secondary"}
            size="lg"
            className="w-full"
          >
            {isVoting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : buttonState === "vote" ? (
              "Vote"
            ) : buttonState === "shape" ? (
              "Shape"
            ) : (
              "Rally"
            )}
          </Button>
        </div>
      </div>
      {quickVoteEngage.modal}
    </div>
  );
}

// Leaderboard row component for table view - uses memoized components
function LeaderboardRow({
  nomination,
  podcast,
  rank,
  podcastSlug,
  podcastId,
  onVoteSuccess,
  hasEngagedWithTopics = false,
  onShapeClick,
  onRallyClick,
  onRequireAuth,
  isAdmin,
  mutateNominations,
}: {
  nomination: PodcastNomination;
  podcast: Podcast;
  rank: number;
  podcastSlug: string;
  podcastId: string;
  onVoteSuccess: (nomination: PodcastNomination) => void;
  hasEngagedWithTopics?: boolean;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  onRequireAuth?: () => void;
  isAdmin?: boolean;
  mutateNominations?: () => void;
}) {
  const displayName = generateDisplayName(nomination.nominee) || nomination.x_handle || "Anonymous";
  const avatarUrl = getAvatarImageUrl(nomination.nominee?.image_url || nomination.image_url);
  const initials = getInitials(displayName);
  const xHandleForUrl = nomination.x_handle?.startsWith("@")
    ? nomination.x_handle
    : `@${nomination.x_handle || ""}`;
  const guestUrl = generatePodGuestUrl(podcastSlug, xHandleForUrl);
  const speakerProfileUrl = getSpeakerProfilePath(nomination.nominee || { x_handle: nomination.x_handle });
  // Get field from votes (where it's stored)
  const field = nomination.votes?.[0]?.field;

  return (
    <>
      {/* Rank column */}
      <TableCell className="text-center">
        {rank <= 3 ? (
          <div
            className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm mx-auto",
              rank === 1 && "bg-yellow-500",
              rank === 2 && "bg-gray-400",
              rank === 3 && "bg-amber-600"
            )}
          >
            {rank}
          </div>
        ) : (
          <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
            #{rank}
          </span>
        )}
      </TableCell>

      {/* Nominee info column */}
      <TableCell>
        <div className="flex items-center gap-4 group">
          <Link href={guestUrl || "#"}>
            <Avatar
              src={avatarUrl ?? undefined}
              alt={displayName}
              fallback={initials}
              size="lg"
              isSpeaker
              clickable
            />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {speakerProfileUrl ? (
                <Link href={speakerProfileUrl} className="font-semibold text-gray-900 dark:text-white hover:text-amber-700 dark:hover:text-amber-300 transition-colors truncate">
                  {displayName}
                </Link>
              ) : (
                <span className="font-semibold text-gray-900 dark:text-white truncate">
                  {displayName}
                </span>
              )}
              {(nomination.status !== "accepted" || isAdmin) && (
                <span onClick={(e) => e.preventDefault()}>
                  <NominationStatusBadge
                    podcastId={podcastId}
                    xHandle={nomination.x_handle || ""}
                    status={nomination.status || "accepted"}
                    statusUrl={nomination.status_url}
                    statusNote={nomination.status_note}
                    isAdmin={isAdmin}
                    onStatusChange={mutateNominations}
                    size="sm"
                  />
                </span>
              )}
            </div>
            {speakerProfileUrl ? (
              <Link href={speakerProfileUrl} className="text-sm text-gray-500 dark:text-gray-400 truncate hover:text-amber-700 dark:hover:text-amber-300">
                @{nomination.x_handle?.replace("@", "")}
              </Link>
            ) : (
              <div className="text-sm text-gray-500 dark:text-gray-400 truncate">
                @{nomination.x_handle?.replace("@", "")}
              </div>
            )}
          </div>
        </div>
      </TableCell>

      {/* Field badge column */}
      <TableCell>
        {field && (
          <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300">
            {field}
          </span>
        )}
      </TableCell>

      {/* Votes column */}
      <TableCell className="text-center min-h-[48px]">
        <div className="flex flex-col items-center">
          <div className="text-2xl font-bold text-gray-900 dark:text-white">
            {nomination.votes_count || 0}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {nomination.votes_count === 1 ? "vote" : "votes"}
          </div>
        </div>
      </TableCell>

      {/* Recent Voters column */}
      <TableCell className="hidden md:table-cell">
        {nomination.votes && nomination.votes.length > 0 ? (
          <div className="flex items-center -space-x-2 min-w-[100px] min-h-[40px]">
            {nomination.votes.slice(0, 3).map((vote: PodcastNominationVote, index: number) => (
              <div key={vote.id} style={{ zIndex: 3 - index }}>
                <HexagonVoterAvatar
                  src={getAvatarImageUrl(vote.voter?.image_url)}
                  alt={generateDisplayName(vote.voter)}
                  initials={getInitials(generateDisplayName(vote.voter))}
                  size="md"
                />
              </div>
            ))}
            {nomination.votes_count && nomination.votes_count > 3 && (
              <HexagonVoterAvatar
                src={null}
                alt="More voters"
                initials={`+${nomination.votes_count - 3}`}
                size="md"
              />
            )}
          </div>
        ) : (
          <span className="text-xs text-gray-500 dark:text-gray-400">No votes yet</span>
        )}
      </TableCell>

      {/* Actions column */}
      <TableCell>
        <div className="flex items-center justify-center gap-2">
          <VoteButton
            nomination={nomination}
            podcast={podcast}
            podcastId={podcastId}
            onVoteSuccess={onVoteSuccess}
            hasEngagedWithTopics={hasEngagedWithTopics}
            onShapeClick={onShapeClick}
            onRallyClick={onRallyClick}
            onRequireAuth={onRequireAuth}
            className="w-20"
          />
        </div>
      </TableCell>
    </>
  );
}

const ROW_HEIGHT = 72;
const MAX_VISIBLE_ROWS = 8;

function VirtualizedLeaderboard({
  nominations,
  podcast,
  podcastId,
  podcastSlug,
  topicEngagements,
  handleVoteSuccess,
  onShapeClick,
  onRallyClick,
  onRequireAuth,
  isAdmin,
  mutateNominations,
}: {
  nominations: any[];
  podcast: Podcast;
  podcastId: string;
  podcastSlug: string;
  topicEngagements?: Map<string, boolean>;
  handleVoteSuccess: (nomination: any) => void;
  onShapeClick?: (nomination: any) => void;
  onRallyClick?: (nomination: any) => void;
  onRequireAuth?: () => void;
  isAdmin?: boolean;
  mutateNominations?: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: nominations.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,
  });

  const scrollHeight = Math.min(nominations.length, MAX_VISIBLE_ROWS) * ROW_HEIGHT;

  return (
    <div className="overflow-x-auto bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
      <Table className="w-full">
        <TableHeader>
          <TableRow className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-800">
            <TableHead className="w-[8%] text-center font-semibold text-gray-600 dark:text-gray-400">Rank</TableHead>
            <TableHead className="w-[32%] font-semibold text-gray-600 dark:text-gray-400">Nominee</TableHead>
            <TableHead className="w-[10%] font-semibold text-gray-600 dark:text-gray-400">Field</TableHead>
            <TableHead className="w-[12%] text-center font-semibold text-gray-600 dark:text-gray-400">Votes</TableHead>
            <TableHead className="w-[22%] font-semibold text-gray-600 dark:text-gray-400 hidden md:table-cell">Recent Voters</TableHead>
            <TableHead className="w-[16%] text-center font-semibold text-gray-600 dark:text-gray-400">Action</TableHead>
          </TableRow>
        </TableHeader>
      </Table>
      <div
        ref={scrollRef}
        style={{ maxHeight: `${scrollHeight}px`, overflow: "auto" }}
      >
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
          <Table className="w-full">
            <TableBody>
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const nomination = nominations[virtualRow.index];
                const engagementKey = `${podcastId}:${nomination.x_handle}`;
                const hasEngaged = topicEngagements?.get(engagementKey) || false;
                return (
                  <TableRow
                    key={nomination.x_handle || nomination.nominee?.id}
                    data-index={virtualRow.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                  >
                    <LeaderboardRow
                      nomination={nomination}
                      podcast={podcast}
                      rank={virtualRow.index + 1}
                      podcastSlug={podcastSlug}
                      podcastId={podcastId}
                      onVoteSuccess={handleVoteSuccess}
                      hasEngagedWithTopics={hasEngaged}
                      onShapeClick={onShapeClick}
                      onRallyClick={onRallyClick}
                      onRequireAuth={onRequireAuth}
                      isAdmin={isAdmin}
                      mutateNominations={mutateNominations}
                    />
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}

export function FieldLeaderboardsV2({
  nominations,
  selectedField,
  onFieldChange,
  sortBy,
  onSortChange,
  onVote,
  onSuggestGuest,
  podcast,
  podcastId,
  podcastSlug,
  isLoading = false,
  isLoadingMore = false,
  hasMore = false,
  onLoadMore,
  mutateNominations,
  topicEngagements,
  onShapeClick,
  onRallyClick,
  onRequireAuth,
  isAdmin,
}: FieldLeaderboardsV2Props) {
  // Section toggle state
  const [isSectionOpen, setIsSectionOpen] = useState(true);

  // Search and view state
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("leaderboard");

  // Fetch field counts from database
  const { fieldCounts: dbFieldCounts, total: totalNominations } = useNominationFieldCounts({
    podcastId,
  });

  // Build dynamic field list from API response
  const availableFields = useMemo(() => {
    const dynamicFields = Object.entries(dbFieldCounts)
      .filter(([, count]) => count > 0)
      .sort(([aField, aCount], [bField, bCount]) => {
        if (bCount !== aCount) return bCount - aCount;
        return aField.localeCompare(bField);
      })
      .map(([field]) => field);

    return [null, ...dynamicFields] as Array<string | null>;
  }, [dbFieldCounts]);

  // If selected field no longer exists, fall back to "All"
  useEffect(() => {
    if (selectedField && !availableFields.includes(selectedField)) {
      onFieldChange(null);
    }
  }, [selectedField, availableFields, onFieldChange]);

  // Filter nominations by search query
  const searchFilteredNominations = useMemo(() => {
    if (!searchQuery.trim()) return nominations;
    const query = searchQuery.toLowerCase().trim();
    return nominations.filter((nomination) => {
      const displayName = generateDisplayName(nomination.nominee).toLowerCase();
      const handle = (nomination.x_handle || "").toLowerCase();
      return displayName.includes(query) || handle.includes(query);
    });
  }, [nominations, searchQuery]);

  const handleVoteSuccess = useCallback(
    (nomination: PodcastNomination) => {
      mutateNominations();
      onVote(nomination);
    },
    [mutateNominations, onVote]
  );

  return (
    <section id="leaderboard-section" className="space-y-6">
      {/* Section header */}
      <button
        onClick={() => setIsSectionOpen(!isSectionOpen)}
        className="flex items-center gap-3 group text-left"
      >
        <ChevronRight className={`w-5 h-5 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 ${isSectionOpen ? "rotate-90" : ""}`} />
        <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors">
          Guest Nominations
        </h2>
      </button>

      {/* Field filter pills */}
      {isSectionOpen && (<>
      <div className="flex flex-wrap gap-2">
        {availableFields.map((field) => {
          const isSelected = selectedField === field;
          const count = field === null ? totalNominations : dbFieldCounts[field] || 0;
          return (
            <button
              key={String(field)}
              onClick={() => onFieldChange(field)}
              className={cn(
                "px-4 py-2 rounded-full text-sm font-medium transition-all",
                isSelected
                  ? "bg-gray-900 text-white dark:bg-white dark:text-gray-900"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
              )}
            >
              {field || "All"}
              {count > 0 && (
                <span
                  className={cn(
                    "ml-2 px-1.5 py-0.5 text-xs rounded-full",
                    isSelected
                      ? "bg-gray-700 text-white dark:bg-gray-200 dark:text-gray-900"
                      : "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-400"
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search, Sort, and View options */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Search input */}
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            placeholder="Search nominees..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 pr-10 bg-white dark:bg-gray-900"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sort options */}
        <div className="flex items-center gap-1">
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.value}
              onClick={() => onSortChange(option.value)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-all",
                sortBy === option.value
                  ? "border border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
              )}
            >
              {option.icon}
              {option.label}
            </button>
          ))}
        </div>

        {/* Spacer to push view toggle right */}
        <div className="flex-1 hidden sm:block" />

        {/* View toggle */}
        <div className="flex items-center gap-1 border border-gray-200 dark:border-gray-700 rounded-lg p-1">
          <button
            onClick={() => setViewMode("leaderboard")}
            className={cn(
              "p-2 rounded transition-all",
              viewMode === "leaderboard"
                ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
            )}
            title="Leaderboard view"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode("grid")}
            className={cn(
              "p-2 rounded transition-all",
              viewMode === "grid"
                ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
            )}
            title="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Nominations display */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
        </div>
      ) : searchFilteredNominations.length === 0 ? (
        <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl p-8 text-center space-y-6">
          <div className="mx-auto w-16 h-16 bg-gradient-to-br from-purple-100 to-blue-100 dark:from-purple-950 dark:to-blue-950 rounded-full flex items-center justify-center">
            <Award className="w-8 h-8 text-purple-600 dark:text-purple-400" />
          </div>
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
            {searchQuery
              ? `No results for "${searchQuery}"`
              : selectedField
              ? `No suggestions in ${selectedField} yet`
              : "No nominations yet"}
          </h3>
          <p className="text-gray-600 dark:text-gray-300 max-w-md mx-auto">
            {searchQuery
              ? "Try a different search term"
              : "Be the first to nominate guests for the podcast!"}
          </p>
          {!searchQuery && (
            <Button onClick={onSuggestGuest} variant="primary" size="lg" className="gap-2">
              <Plus className="w-4 h-4" />
              Nominate a Guest
            </Button>
          )}
        </div>
      ) : viewMode === "leaderboard" ? (
        /* Leaderboard table view — virtualized */
        <VirtualizedLeaderboard
          nominations={searchFilteredNominations}
          podcast={podcast}
          podcastId={podcastId}
          podcastSlug={podcastSlug}
          topicEngagements={topicEngagements}
          handleVoteSuccess={handleVoteSuccess}
          onShapeClick={onShapeClick}
          onRallyClick={onRallyClick}
          onRequireAuth={onRequireAuth}
          isAdmin={isAdmin}
          mutateNominations={mutateNominations}
        />
      ) : (
        /* Grid view */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {searchFilteredNominations.map((nomination, index) => {
            const engagementKey = `${podcastId}:${nomination.x_handle}`;
            const hasEngaged = topicEngagements?.get(engagementKey) || false;
            return (
              <NominationCard
                key={nomination.x_handle || nomination.nominee?.id}
                nomination={nomination}
                podcast={podcast}
                rank={index + 1}
                podcastSlug={podcastSlug}
                podcastId={podcastId}
                onVoteSuccess={handleVoteSuccess}
                hasEngagedWithTopics={hasEngaged}
                onShapeClick={onShapeClick}
                onRallyClick={onRallyClick}
                onRequireAuth={onRequireAuth}
                isAdmin={isAdmin}
                mutateNominations={mutateNominations}
              />
            );
          })}
        </div>
      )}

      {/* Load More Button */}
      {hasMore && searchFilteredNominations.length > 0 && !searchQuery && (
        <div className="flex justify-center mt-8">
          <Button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            variant="secondary"
            size="lg"
            className="min-w-[200px]"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Loading...
              </>
            ) : (
              "Load More"
            )}
          </Button>
        </div>
      )}

      {/* Nominate Guest CTA - shown when all nominations are loaded */}
      {!hasMore && searchFilteredNominations.length > 0 && !searchQuery && !isLoading && (
        <div className="mt-10 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-8 text-center">
          <div className="flex flex-col items-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-purple-900/80 flex items-center justify-center">
              <Award className="w-7 h-7 text-purple-400" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">
              Don&apos;t see your favorite guest?
            </h3>
            <p className="text-gray-600 dark:text-gray-400 max-w-md">
              Nominate someone you&apos;d love to hear on the podcast!
            </p>
            <Button
              onClick={onSuggestGuest}
              variant="secondary"
              size="lg"
              className="gap-2"
            >
              <Plus className="w-5 h-5" />
              Nominate guest
            </Button>
          </div>
          <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              <span className="text-yellow-500">💡</span> Pro tip: Include why this person would be a great guest and your nomination may be featured!
            </p>
          </div>
        </div>
      )}
      </>)}
    </section>
  );
}

export default FieldLeaderboardsV2;
