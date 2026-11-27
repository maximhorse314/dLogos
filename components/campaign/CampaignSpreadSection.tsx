"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  Search,
  ChevronUp,
  Loader2,
  Plus,
  X,
  Share2,
  Info,
} from "lucide-react";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import type {
  CampaignPodcastNomination,
  CampaignSpeaker,
  VoterInfo,
} from "@/interfaces/campaign";
import { ShareCampaignNomination } from "./ShareCampaignNomination";
import ShareNomination from "@/components/podcast/ShareNomination";
import { CampaignItemTooltip } from "./CampaignItemTooltip";
import { PostVoteSelectionModal } from "./PostVoteSelectionModal";
import { generateProfileUrl } from "@/utils/utils";
import { getAnonymousId } from "@/utils/anonymousId";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Settings } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
// Relative time formatter
function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSeconds < 60) return "just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// Voter avatars with stacked circles
interface VoterAvatarsProps {
  voters?: VoterInfo[];
  onShowAll?: () => void;
}

function VoterAvatars({ voters, onShowAll }: VoterAvatarsProps) {
  if (!voters || voters.length === 0) return null;

  const displayVoters = voters.slice(0, 3);
  const remaining = voters.length - 3;

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onShowAll?.();
      }}
      className="flex items-center gap-1 mt-1 hover:opacity-80 transition-opacity"
    >
      <div className="flex -space-x-2">
        {displayVoters.map((voter, idx) => (
          <div
            key={idx}
            className="w-5 h-5 rounded-full bg-gray-200 dark:bg-gray-700 border-2 border-white dark:border-gray-900 flex items-center justify-center text-[9px] font-medium text-gray-500 dark:text-gray-400"
            title={voter.name}
          >
            {voter.name?.[0]?.toUpperCase() || "?"}
          </div>
        ))}
      </div>
      {remaining > 0 ? (
        <span className="text-xs text-gray-500 dark:text-gray-400">
          +{remaining} other{remaining > 1 ? "s" : ""}
        </span>
      ) : (
        <span className="text-xs text-gray-500 dark:text-gray-400">
          {voters.length} vote{voters.length > 1 ? "s" : ""}
        </span>
      )}
    </button>
  );
}

// Voters modal
interface VotersModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  voters: VoterInfo[];
}

function VotersModal({ isOpen, onClose, title, voters }: VotersModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      {/* Modal */}
      <div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-sm w-full mx-4 max-h-[70vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-white">
            {title}
          </h3>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        {/* Voter list */}
        <div className="flex-1 overflow-y-auto p-4">
          {voters.length > 0 ? (
            <div className="space-y-3">
              {voters.map((voter, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-sm font-medium text-gray-500 dark:text-gray-400">
                    {voter.name?.[0]?.toUpperCase() || "?"}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                      {voter.name}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {formatRelativeTime(voter.voted_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-500 text-center py-4">
              No votes yet
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// Campaign Hero Card - Full-bleed background with voting
interface CampaignHeroCardProps {
  type: "speaker" | "podcast";
  id: string;
  name: string;
  imageUrl?: string;
  handle?: string;
  voteCount: number;
  hasVoted: boolean;
  isVoting: boolean;
  voters?: VoterInfo[];
  onVote: () => void;
  onShare: () => void;
  onClick: () => void;
}

function CampaignHeroCard({
  type,
  id,
  name,
  imageUrl,
  handle,
  voteCount,
  hasVoted,
  isVoting,
  voters,
  onVote,
  onShare,
  onClick,
}: CampaignHeroCardProps) {
  const displayVoters = voters?.slice(0, 3) || [];
  const placeholderImage = type === "speaker"
    ? "/placeholder-avatar.png"
    : "/placeholder-podcast.png";

  return (
    <div
      className="relative aspect-[3/4] min-h-[280px] rounded-2xl overflow-hidden cursor-pointer group transition-transform duration-300 hover:scale-[1.02]"
      onClick={onClick}
    >
      {/* Background Image */}
      <div className="absolute inset-0">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={name}
            fill
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className={`w-full h-full flex items-center justify-center ${
            type === "speaker"
              ? "bg-gradient-to-br from-purple-500 to-purple-700"
              : "bg-gradient-to-br from-gray-600 to-gray-800"
          }`}>
            <span className="text-5xl text-white/80">
              {type === "speaker" ? name?.[0]?.toUpperCase() || "?" : "🎙"}
            </span>
          </div>
        )}
        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/70" />
      </div>

      {/* Content */}
      <div className="relative z-10 h-full flex flex-col justify-between p-4">
        {/* Top - Name and handle */}
        <div>
          <h4 className="text-white font-semibold text-lg leading-tight line-clamp-2 drop-shadow-md">
            {name}
          </h4>
          {handle && (
            <p className="text-white/70 text-sm mt-0.5 drop-shadow-sm">
              {handle}
            </p>
          )}
        </div>

        {/* Bottom - Voters and actions */}
        <div className="flex items-end justify-between">
          {/* Voter avatars */}
          {displayVoters.length > 0 && (
            <div className="flex items-center gap-1.5">
              <div className="flex -space-x-1.5">
                {displayVoters.map((voter, idx) => (
                  <div
                    key={idx}
                    className="w-6 h-6 rounded-full bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center text-[10px] font-medium text-white"
                    title={voter.name}
                  >
                    {voter.name?.[0]?.toUpperCase() || "?"}
                  </div>
                ))}
              </div>
              {voters && voters.length > 3 && (
                <span className="text-xs text-white/70">
                  +{voters.length - 3}
                </span>
              )}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            {/* Share button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onShare();
              }}
              className="p-2 rounded-full bg-white/20 backdrop-blur-sm text-white hover:bg-white/30 transition-colors"
              title="Share"
            >
              <Share2 className="w-4 h-4" />
            </button>

            {/* Vote button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onVote();
              }}
              disabled={isVoting}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                hasVoted
                  ? "bg-purple-600 text-white hover:bg-purple-700"
                  : "bg-white/20 backdrop-blur-sm text-white border border-white/30 hover:bg-white/30"
              }`}
              title={hasVoted ? "Remove vote" : "Vote"}
            >
              {isVoting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
              <span>{voteCount}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CampaignSpreadSectionProps {
  campaignSlug: string;
  campaignTitle: string;
  signatureId?: string;
  onSignClick?: () => void;
  className?: string;
  inviteCode?: string;
}

// Profile search result type (from reserved_profiles)
interface ProfileSearchResult {
  id: string;
  first_name?: string;
  last_name?: string;
  x_handle: string;
  bio?: string;
  image_url?: string;
}

// Podcast search result type
interface PodcastSearchResult {
  id: string;
  name: string;
  slug?: string;
  image_url?: string;
  description?: string;
}

export function CampaignSpreadSection({
  campaignSlug,
  campaignTitle,
  signatureId,
  onSignClick,
  className = "",
  inviteCode,
}: CampaignSpreadSectionProps) {
  // Share modal state
  const [shareModal, setShareModal] = useState<{
    type: "speaker" | "podcast";
    name: string;
    imageUrl?: string;
    handle?: string;
    voteCount: number;
  } | null>(null);

  // Nomination share modal state (for completion view with both speaker + podcast)
  const [nominationShareModal, setNominationShareModal] = useState<{
    isOpen: boolean;
    speakerName: string;
    speakerImage: string;
    speakerHandle?: string;
    podcastName: string;
    podcastImage: string;
    voteCount: number;
  } | null>(null);

  // Post-vote selection modal state
  const [postVoteModal, setPostVoteModal] = useState<{
    isOpen: boolean;
    voteType: "speaker" | "podcast";
    votedItem: CampaignSpeaker | CampaignPodcastNomination | null;
    completedSelection: CampaignSpeaker | CampaignPodcastNomination | null;
    isSelecting: boolean;
    selectedItemId: string | null;
  }>({
    isOpen: false,
    voteType: "speaker",
    votedItem: null,
    completedSelection: null,
    isSelecting: false,
    selectedItemId: null,
  });

  // Speaker state
  const [speakers, setSpeakers] = useState<CampaignSpeaker[]>([]);
  const [isLoadingSpeakers, setIsLoadingSpeakers] = useState(true);
  const [speakerSearch, setSpeakerSearch] = useState("");
  const [speakerResults, setSpeakerResults] = useState<ProfileSearchResult[]>([]);
  const [isSearchingSpeakers, setIsSearchingSpeakers] = useState(false);
  const [nominatingSpeakerId, setNominatingSpeakerId] = useState<string | null>(null);
  const speakerSearchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const speakerSearchContainerRef = useRef<HTMLDivElement>(null);

  // Podcast state
  const [nominations, setNominations] = useState<CampaignPodcastNomination[]>([]);
  const [isLoadingNominations, setIsLoadingNominations] = useState(true);
  const [podcastSearch, setPodcastSearch] = useState("");
  const [podcastResults, setPodcastResults] = useState<PodcastSearchResult[]>([]);
  const [isSearchingPodcasts, setIsSearchingPodcasts] = useState(false);
  const [nominatingPodcastId, setNominatingPodcastId] = useState<string | null>(null);
  const podcastSearchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const podcastSearchContainerRef = useRef<HTMLDivElement>(null);

  // Search pagination state
  const [hasMoreSpeakers, setHasMoreSpeakers] = useState(false);
  const [hasMorePodcasts, setHasMorePodcasts] = useState(false);
  const [speakerSearchPage, setSpeakerSearchPage] = useState(1);
  const [podcastSearchPage, setPodcastSearchPage] = useState(1);
  const [loadingMoreSpeakers, setLoadingMoreSpeakers] = useState(false);
  const [loadingMorePodcasts, setLoadingMorePodcasts] = useState(false);

  // Voting state
  const [votingSpeakerId, setVotingSpeakerId] = useState<string | null>(null);
  const [votingPodcastId, setVotingPodcastId] = useState<string | null>(null);

  // Voters modal state
  const [votersModal, setVotersModal] = useState<{
    isOpen: boolean;
    title: string;
    voters: VoterInfo[];
  }>({
    isOpen: false,
    title: "",
    voters: [],
  });

  // Tooltip state
  const [hoveredItem, setHoveredItem] = useState<{
    id: string;
    type: "speaker" | "podcast";
  } | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const isItemHoveredRef = useRef(false);
  const isTooltipHoveredRef = useRef(false);
  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Check if device supports touch (disable tooltips on mobile)
  const isTouchDevice = typeof window !== "undefined" && "ontouchstart" in window;

  // Admin check
  const { isAdmin } = useIsAdmin();

  // Tooltip handlers
  const handleItemMouseEnter = useCallback(
    (id: string, type: "speaker" | "podcast", event: React.MouseEvent) => {
      if (isTouchDevice) return;

      isItemHoveredRef.current = true;

      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current);
      }

      const rect = event.currentTarget.getBoundingClientRect();
      setTooltipPosition({
        x: rect.left + rect.width / 2,
        y: rect.top,
      });

      hoverTimeoutRef.current = setTimeout(() => {
        if (isItemHoveredRef.current) {
          setHoveredItem({ id, type });
        }
      }, 300);
    },
    [isTouchDevice]
  );

  const handleItemMouseLeave = useCallback(() => {
    isItemHoveredRef.current = false;

    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }

    hoverTimeoutRef.current = setTimeout(() => {
      if (!isItemHoveredRef.current && !isTooltipHoveredRef.current) {
        setHoveredItem(null);
      }
    }, 150);
  }, []);

  const handleTooltipMouseEnter = useCallback(() => {
    isTooltipHoveredRef.current = true;
  }, []);

  const handleTooltipMouseLeave = useCallback(() => {
    isTooltipHoveredRef.current = false;

    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }

    hoverTimeoutRef.current = setTimeout(() => {
      if (!isItemHoveredRef.current && !isTooltipHoveredRef.current) {
        setHoveredItem(null);
      }
    }, 150);
  }, []);

  // Navigation handlers
  const handleSpeakerClick = useCallback((speaker: CampaignSpeaker) => {
    const profileUrl = generateProfileUrl({ x_handle: speaker.x_handle });
    if (profileUrl) {
      window.open(profileUrl, "_blank", "noopener,noreferrer");
    }
  }, []);

  const handlePodcastClick = useCallback((nomination: CampaignPodcastNomination) => {
    if (nomination.podcast_slug) {
      window.open(`/podcasts/${nomination.podcast_slug}`, "_blank", "noopener,noreferrer");
    }
  }, []);

  // Click outside to close search results
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        speakerSearchContainerRef.current &&
        !speakerSearchContainerRef.current.contains(event.target as Node)
      ) {
        setSpeakerResults([]);
        setSpeakerSearchPage(1);
        setHasMoreSpeakers(false);
      }
      if (
        podcastSearchContainerRef.current &&
        !podcastSearchContainerRef.current.contains(event.target as Node)
      ) {
        setPodcastResults([]);
        setPodcastSearchPage(1);
        setHasMorePodcasts(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Load speakers
  useEffect(() => {
    const loadSpeakers = async () => {
      setIsLoadingSpeakers(true);
      try {
        const params = new URLSearchParams();
        if (signatureId) {
          params.append("signature_id", signatureId);
        } else {
          // Pass anonymous_id to track has_voted for anonymous users
          params.append("anonymous_id", getAnonymousId());
        }
        const url = `/api/v2/campaigns/${campaignSlug}/speakers${params.toString() ? `?${params.toString()}` : ""}`;
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            setSpeakers(data.data.speakers || []);
          }
        }
      } catch (error) {
        console.error("Failed to load speakers:", error);
      } finally {
        setIsLoadingSpeakers(false);
      }
    };

    loadSpeakers();
  }, [campaignSlug, signatureId]);

  // Load nominations
  useEffect(() => {
    const loadNominations = async () => {
      setIsLoadingNominations(true);
      try {
        const params = new URLSearchParams();
        if (signatureId) {
          params.append("signature_id", signatureId);
        } else {
          // Pass anonymous_id to track has_voted for anonymous users
          params.append("anonymous_id", getAnonymousId());
        }
        const url = `/api/v2/campaigns/${campaignSlug}/podcasts${params.toString() ? `?${params.toString()}` : ""}`;
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          if (data.success) {
            setNominations(data.data.nominations || []);
          }
        }
      } catch (error) {
        console.error("Failed to load nominations:", error);
      } finally {
        setIsLoadingNominations(false);
      }
    };

    loadNominations();
  }, [campaignSlug, signatureId]);

  // Search speakers (profiles)
  const searchSpeakers = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSpeakerResults([]);
      setHasMoreSpeakers(false);
      return;
    }

    setIsSearchingSpeakers(true);
    setSpeakerSearchPage(1);
    try {
      const params = new URLSearchParams();
      if (query.startsWith("@")) {
        params.append("x_handle", query);
      } else {
        params.append("name", query);
      }
      params.append("limit", "6");

      const response = await fetch(
        `/api/v2/profiles/search?${params.toString()}`
      );
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          const results = data.data || [];
          setSpeakerResults(results);
          setHasMoreSpeakers(results.length === 6);
        }
      }
    } catch (error) {
      console.error("Failed to search speakers:", error);
    } finally {
      setIsSearchingSpeakers(false);
    }
  }, []);

  // Debounced speaker search
  useEffect(() => {
    if (speakerSearchTimeoutRef.current) {
      clearTimeout(speakerSearchTimeoutRef.current);
    }

    speakerSearchTimeoutRef.current = setTimeout(() => {
      searchSpeakers(speakerSearch);
    }, 300);

    return () => {
      if (speakerSearchTimeoutRef.current) {
        clearTimeout(speakerSearchTimeoutRef.current);
      }
    };
  }, [speakerSearch, searchSpeakers]);

  // Search podcasts
  const searchPodcasts = useCallback(async (query: string) => {
    if (query.length < 2) {
      setPodcastResults([]);
      setHasMorePodcasts(false);
      return;
    }

    setIsSearchingPodcasts(true);
    setPodcastSearchPage(1);
    try {
      const response = await fetch(
        `/api/v2/podcasts?search=${encodeURIComponent(query)}&limit=6`
      );
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          const results = data.data.podcasts || [];
          setPodcastResults(results);
          setHasMorePodcasts(results.length === 6);
        }
      }
    } catch (error) {
      console.error("Failed to search podcasts:", error);
    } finally {
      setIsSearchingPodcasts(false);
    }
  }, []);

  // Debounced podcast search
  useEffect(() => {
    if (podcastSearchTimeoutRef.current) {
      clearTimeout(podcastSearchTimeoutRef.current);
    }

    podcastSearchTimeoutRef.current = setTimeout(() => {
      searchPodcasts(podcastSearch);
    }, 300);

    return () => {
      if (podcastSearchTimeoutRef.current) {
        clearTimeout(podcastSearchTimeoutRef.current);
      }
    };
  }, [podcastSearch, searchPodcasts]);

  // Load more speakers in search
  const loadMoreSpeakers = useCallback(async () => {
    if (loadingMoreSpeakers || !speakerSearch.trim()) return;

    const nextPage = speakerSearchPage + 1;
    setLoadingMoreSpeakers(true);

    try {
      const params = new URLSearchParams();
      const query = speakerSearch.trim();
      if (query.startsWith("@")) {
        params.append("x_handle", query);
      } else {
        params.append("name", query);
      }
      params.append("page", String(nextPage));
      params.append("limit", "6");

      const response = await fetch(`/api/v2/profiles/search?${params.toString()}`);
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          const newResults = data.data || [];
          setSpeakerResults((prev) => [...prev, ...newResults]);
          setSpeakerSearchPage(nextPage);
          setHasMoreSpeakers(newResults.length === 6);
        }
      }
    } catch (error) {
      console.error("Error loading more speakers:", error);
    } finally {
      setLoadingMoreSpeakers(false);
    }
  }, [loadingMoreSpeakers, speakerSearch, speakerSearchPage]);

  // Load more podcasts in search
  const loadMorePodcasts = useCallback(async () => {
    if (loadingMorePodcasts || !podcastSearch.trim()) return;

    const nextPage = podcastSearchPage + 1;
    setLoadingMorePodcasts(true);

    try {
      const response = await fetch(
        `/api/v2/podcasts?search=${encodeURIComponent(podcastSearch.trim())}&page=${nextPage}&limit=6`
      );
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          const newResults = data.data.podcasts || [];
          setPodcastResults((prev) => [...prev, ...newResults]);
          setPodcastSearchPage(nextPage);
          setHasMorePodcasts(newResults.length === 6);
        }
      }
    } catch (error) {
      console.error("Error loading more podcasts:", error);
    } finally {
      setLoadingMorePodcasts(false);
    }
  }, [loadingMorePodcasts, podcastSearch, podcastSearchPage]);

  // Nominate speaker
  const handleNominateSpeaker = async (profile: ProfileSearchResult) => {
    // Build request body with either signature_id or anonymous_id
    const requestBody: Record<string, string> = {
      x_handle: profile.x_handle,
    };

    if (signatureId) {
      requestBody.signature_id = signatureId;
    } else {
      requestBody.anonymous_id = getAnonymousId();
    }

    setNominatingSpeakerId(profile.id);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/speakers/nominate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: "Failed to nominate",
          description: data.message || data.error || "Please try again",
          variant: "destructive",
        });
        return;
      }

      if (data.success) {
        const newSpeaker: CampaignSpeaker = {
          id: data.data.id,
          campaign_id: campaignSlug,
          display_name: data.data.display_name || profile.x_handle,
          x_handle: data.data.x_handle || profile.x_handle,
          image_url: data.data.image_url || profile.image_url,
          bio: data.data.bio || profile.bio,
          is_featured: false,
          vote_count: 1,
          created_at: new Date().toISOString(),
          has_voted: true,
        };

        setSpeakers((prev) => [newSpeaker, ...prev]);
        setSpeakerSearch("");
        setSpeakerResults([]);

        toast({
          title: "Speaker nominated",
          description: `${newSpeaker.display_name} has been added`,
        });

        captureEvent("campaign_v1:speaker_nominated", {
          campaign_slug: campaignSlug,
          x_handle: profile.x_handle,
        });
      }
    } catch (error) {
      console.error("Failed to nominate speaker:", error);
      toast({
        title: "Failed to nominate",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setNominatingSpeakerId(null);
    }
  };

  // Nominate podcast
  const handleNominatePodcast = async (podcast: PodcastSearchResult) => {
    // Build request body with either signature_id or anonymous_id
    const requestBody: Record<string, string> = {
      podcast_id: podcast.id,
    };

    if (signatureId) {
      requestBody.signature_id = signatureId;
    } else {
      requestBody.anonymous_id = getAnonymousId();
    }

    setNominatingPodcastId(podcast.id);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/podcasts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: "Failed to nominate",
          description: data.message || data.error || "Please try again",
          variant: "destructive",
        });
        return;
      }

      if (data.success) {
        const existingIndex = nominations.findIndex(
          (n) => n.podcast_id === podcast.id
        );
        if (existingIndex >= 0) {
          setNominations((prev) =>
            prev.map((n, i) =>
              i === existingIndex
                ? { ...n, vote_count: n.vote_count + 1, has_voted: true }
                : n
            )
          );
        } else {
          setNominations((prev) => [
            {
              id: data.data.id,
              campaign_id: campaignSlug,
              podcast_id: podcast.id,
              podcast_name: podcast.name,
              podcast_image_url: podcast.image_url,
              podcast_slug: podcast.slug,
              vote_count: 1,
              nominated_at: new Date().toISOString(),
              has_voted: true,
            },
            ...prev,
          ]);
        }

        setPodcastSearch("");
        setPodcastResults([]);

        toast({
          title: "Podcast nominated",
          description: `${podcast.name} has been added`,
        });

        captureEvent("campaign_v1:podcast_nominated", {
          campaign_slug: campaignSlug,
          podcast_id: podcast.id,
        });
      }
    } catch (error) {
      console.error("Failed to nominate podcast:", error);
      toast({
        title: "Failed to nominate",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setNominatingPodcastId(null);
    }
  };

  // Vote/unvote for speaker
  const handleVoteSpeaker = async (speakerId: string) => {
    const speaker = speakers.find((s) => s.id === speakerId);
    if (!speaker) return;

    const isUnvoting = speaker.has_voted;

    // Build request body with either signature_id or anonymous_id
    const requestBody: Record<string, string> = {};

    if (signatureId) {
      requestBody.signature_id = signatureId;
    } else {
      requestBody.anonymous_id = getAnonymousId();
    }

    setVotingSpeakerId(speakerId);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/speakers/${speakerId}/vote`,
        {
          method: isUnvoting ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: isUnvoting ? "Unvote failed" : "Vote failed",
          description: data.message || data.error || "Please try again",
          variant: "destructive",
        });
        return;
      }

      if (isUnvoting) {
        const newCount = speaker.vote_count - 1;
        if (newCount <= 0) {
          // Remove speaker from list when vote count becomes 0
          setSpeakers((prev) => prev.filter((s) => s.id !== speakerId));
        } else {
          // Decrement count and set has_voted to false
          setSpeakers((prev) =>
            prev.map((s) =>
              s.id === speakerId
                ? { ...s, vote_count: newCount, has_voted: false }
                : s
            )
          );
        }

        captureEvent("campaign_v1:speaker_unvoted", {
          campaign_slug: campaignSlug,
          speaker_id: speakerId,
        });
      } else {
        // Vote: increment count and set has_voted to true
        setSpeakers((prev) =>
          prev.map((s) =>
            s.id === speakerId
              ? { ...s, vote_count: s.vote_count + 1, has_voted: true }
              : s
          )
        );

        // Open post-vote selection modal only when voting (not unvoting)
        setPostVoteModal({
          isOpen: true,
          voteType: "speaker",
          votedItem: {
            ...speaker,
            vote_count: speaker.vote_count + 1,
            has_voted: true,
          },
          completedSelection: null,
          isSelecting: false,
          selectedItemId: null,
        });

        captureEvent("campaign_v1:speaker_upvoted", {
          campaign_slug: campaignSlug,
          speaker_id: speakerId,
        });
      }
    } catch (error) {
      console.error("Failed to vote:", error);
      toast({
        title: isUnvoting ? "Unvote failed" : "Vote failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setVotingSpeakerId(null);
    }
  };

  // Vote/unvote for podcast
  const handleVotePodcast = async (nominationId: string) => {
    const nomination = nominations.find((n) => n.id === nominationId);
    if (!nomination) return;

    const isUnvoting = nomination.has_voted;

    // Build request body with either signature_id or anonymous_id
    const requestBody: Record<string, string> = {};

    if (signatureId) {
      requestBody.signature_id = signatureId;
    } else {
      requestBody.anonymous_id = getAnonymousId();
    }

    setVotingPodcastId(nominationId);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/podcasts/${nominationId}/vote`,
        {
          method: isUnvoting ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: isUnvoting ? "Unvote failed" : "Vote failed",
          description: data.message || data.error || "Please try again",
          variant: "destructive",
        });
        return;
      }

      if (isUnvoting) {
        const newCount = nomination.vote_count - 1;
        if (newCount <= 0) {
          // Remove nomination from list when vote count becomes 0
          setNominations((prev) => prev.filter((n) => n.id !== nominationId));
        } else {
          // Decrement count and set has_voted to false
          setNominations((prev) =>
            prev.map((n) =>
              n.id === nominationId
                ? { ...n, vote_count: newCount, has_voted: false }
                : n
            )
          );
        }

        captureEvent("campaign_v1:podcast_unvoted", {
          campaign_slug: campaignSlug,
          nomination_id: nominationId,
        });
      } else {
        // Vote: increment count and set has_voted to true
        setNominations((prev) =>
          prev.map((n) =>
            n.id === nominationId
              ? { ...n, vote_count: n.vote_count + 1, has_voted: true }
              : n
          )
        );

        // Open post-vote selection modal only when voting (not unvoting)
        setPostVoteModal({
          isOpen: true,
          voteType: "podcast",
          votedItem: {
            ...nomination,
            vote_count: nomination.vote_count + 1,
            has_voted: true,
          },
          completedSelection: null,
          isSelecting: false,
          selectedItemId: null,
        });

        captureEvent("campaign_v1:podcast_upvoted", {
          campaign_slug: campaignSlug,
          nomination_id: nominationId,
        });
      }
    } catch (error) {
      console.error("Failed to vote:", error);
      toast({
        title: isUnvoting ? "Unvote failed" : "Vote failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setVotingPodcastId(null);
    }
  };

  // Post-vote selection handlers
  const handlePostVoteSelect = async (
    item: CampaignSpeaker | CampaignPodcastNomination
  ) => {
    const isSpeaker = "display_name" in item;

    // Set selecting state
    setPostVoteModal((prev) => ({
      ...prev,
      isSelecting: true,
      selectedItemId: item.id,
    }));

    // Build request body with either signature_id or anonymous_id
    const requestBody: Record<string, string> = {};
    if (signatureId) {
      requestBody.signature_id = signatureId;
    } else {
      requestBody.anonymous_id = getAnonymousId();
    }

    try {
      if (isSpeaker) {
        // Vote for the selected speaker
        const speaker = item as CampaignSpeaker;
        const response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/speakers/${speaker.id}/vote`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
          }
        );

        if (response.ok) {
          // Update local state
          setSpeakers((prev) =>
            prev.map((s) =>
              s.id === speaker.id
                ? { ...s, vote_count: s.vote_count + 1, has_voted: true }
                : s
            )
          );

          captureEvent("campaign_v1:speaker_upvoted", {
            campaign_slug: campaignSlug,
            speaker_id: speaker.id,
            source: "post_vote_modal",
          });
        }
      } else {
        // Vote for the selected podcast
        const podcast = item as CampaignPodcastNomination;
        const response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/podcasts/${podcast.id}/vote`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
          }
        );

        if (response.ok) {
          // Update local state
          setNominations((prev) =>
            prev.map((n) =>
              n.id === podcast.id
                ? { ...n, vote_count: n.vote_count + 1, has_voted: true }
                : n
            )
          );

          captureEvent("campaign_v1:podcast_upvoted", {
            campaign_slug: campaignSlug,
            nomination_id: podcast.id,
            source: "post_vote_modal",
          });
        }
      }

      // After successful vote, create the nomination if we have both speaker and podcast
      const votedItem = postVoteModal.votedItem;
      const selectedItem = item;
      const votedIsSpeaker = votedItem && "display_name" in votedItem;
      const selectedIsSpeaker = "display_name" in selectedItem;

      // If one is speaker and one is podcast, create nomination
      if (votedItem && votedIsSpeaker !== selectedIsSpeaker) {
        const speaker = votedIsSpeaker
          ? (votedItem as CampaignSpeaker)
          : (selectedItem as CampaignSpeaker);
        const podcast = votedIsSpeaker
          ? (selectedItem as CampaignPodcastNomination)
          : (votedItem as CampaignPodcastNomination);

        // Build nomination request body
        const nominationBody: Record<string, string> = {
          podcast_id: podcast.podcast_id,
          x_handle: speaker.x_handle || speaker.display_name,
        };
        if (signatureId) {
          nominationBody.signature_id = signatureId;
        } else {
          nominationBody.anonymous_id = getAnonymousId();
        }

        // Create nomination (fire and forget - don't block UI)
        fetch(`/api/v2/campaigns/${campaignSlug}/nomination-votes`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nominationBody),
        }).catch((err) => console.error("Failed to create nomination:", err));
      }

      // Show completion state
      setPostVoteModal((prev) => ({
        ...prev,
        isSelecting: false,
        selectedItemId: null,
        completedSelection: item,
      }));
    } catch (error) {
      console.error("Failed to vote from post-vote modal:", error);
      toast({
        title: "Vote failed",
        description: "Please try again",
        variant: "destructive",
      });
      setPostVoteModal((prev) => ({
        ...prev,
        isSelecting: false,
        selectedItemId: null,
      }));
    }
  };

  // Handle view nomination from completion state
  const handleViewNomination = () => {
    if (!postVoteModal.votedItem || !postVoteModal.completedSelection) return;

    const votedIsSpeaker = "display_name" in postVoteModal.votedItem;
    const completedIsSpeaker = "display_name" in postVoteModal.completedSelection;

    // Determine which is speaker and which is podcast
    let speaker: CampaignSpeaker;
    let podcast: CampaignPodcastNomination;

    if (votedIsSpeaker && !completedIsSpeaker) {
      speaker = postVoteModal.votedItem as CampaignSpeaker;
      podcast = postVoteModal.completedSelection as CampaignPodcastNomination;
    } else if (!votedIsSpeaker && completedIsSpeaker) {
      speaker = postVoteModal.completedSelection as CampaignSpeaker;
      podcast = postVoteModal.votedItem as CampaignPodcastNomination;
    } else {
      return;
    }

    // Navigate to guest page: /podcasts/{slug}/guests/{xHandle}/
    const xHandle = (speaker.x_handle || "").replace(/^@/, "");
    const podcastSlug = podcast.podcast_slug || "";

    if (podcastSlug && xHandle) {
      window.open(
        `/podcasts/${podcastSlug}/guests/${xHandle}/`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  };

  // Handle share from completion state
  const handleShareFromCompletion = () => {
    if (!postVoteModal.votedItem || !postVoteModal.completedSelection) return;

    const votedIsSpeaker = "display_name" in postVoteModal.votedItem;

    let speaker: CampaignSpeaker;
    let podcast: CampaignPodcastNomination;

    if (votedIsSpeaker) {
      speaker = postVoteModal.votedItem as CampaignSpeaker;
      podcast = postVoteModal.completedSelection as CampaignPodcastNomination;
    } else {
      speaker = postVoteModal.completedSelection as CampaignSpeaker;
      podcast = postVoteModal.votedItem as CampaignPodcastNomination;
    }

    // Open nomination share modal with both items
    setNominationShareModal({
      isOpen: true,
      speakerName: speaker.display_name,
      speakerImage: speaker.image_url || "",
      speakerHandle: speaker.x_handle,
      podcastName: podcast.podcast_name,
      podcastImage: podcast.podcast_image_url || "",
      voteCount: speaker.vote_count + podcast.vote_count,
    });

    // Close post-vote modal
    setPostVoteModal({
      isOpen: false,
      voteType: "speaker",
      votedItem: null,
      completedSelection: null,
      isSelecting: false,
      selectedItemId: null,
    });
  };

  const handlePostVoteSkip = () => {
    if (postVoteModal.votedItem) {
      const item = postVoteModal.votedItem;
      const isSpeaker = "display_name" in item;

      setShareModal({
        type: isSpeaker ? "speaker" : "podcast",
        name: isSpeaker
          ? (item as CampaignSpeaker).display_name
          : (item as CampaignPodcastNomination).podcast_name,
        imageUrl: isSpeaker
          ? (item as CampaignSpeaker).image_url
          : (item as CampaignPodcastNomination).podcast_image_url,
        handle: isSpeaker ? (item as CampaignSpeaker).x_handle : undefined,
        voteCount: item.vote_count,
      });
    }
    setPostVoteModal({
      isOpen: false,
      voteType: "speaker",
      votedItem: null,
      completedSelection: null,
      isSelecting: false,
      selectedItemId: null,
    });
  };

  const isLoading = isLoadingSpeakers || isLoadingNominations;

  return (
    <section id="who-needs-to-talk" className={`scroll-mt-24 ${className}`}>
      {/* Section Header */}
      <div className="mb-10">
        <div className="flex items-center gap-2">
          <h2 className="font-author text-3xl sm:text-4xl font-semibold text-gray-900 dark:text-white tracking-tight">
            Who Needs to Talk About This?
          </h2>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
                  <Info className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="max-w-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-lg p-3"
              >
                <p className="text-sm">
                  Moments like this require meaningful dialogue so this doesn&apos;t happen again. Conversations shape our culture, and you can help shape discourse on this topic.
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <p className="font-dm-sans mt-2 text-gray-500 dark:text-gray-400">
          Vote for shows and voices to amplify this cause.
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
        </div>
      ) : (
        <div className="space-y-12">
          {/* Speakers Section */}
          <div>
            <h3 className="font-author text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-4">
              Speakers
            </h3>

            {/* Speaker Search */}
            <div className="relative mb-6" ref={speakerSearchContainerRef}>
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                type="text"
                placeholder='Search by name or X Handle (e.g. "@handle")...'
                value={speakerSearch}
                onChange={(e) => setSpeakerSearch(e.target.value)}
                className="pl-10 h-11 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-xl"
              />
              {isSearchingSpeakers && (
                <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin text-gray-400" />
              )}

              {/* Speaker Search Results */}
              {speakerResults.length > 0 && (
                <div className="absolute z-10 mt-2 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-lg max-h-64 overflow-y-auto">
                  {speakerResults.map((profile) => (
                    <button
                      key={profile.id}
                      className="flex items-center gap-3 w-full p-3 hover:bg-gray-50 dark:hover:bg-gray-800 text-left transition-colors"
                      onClick={() => handleNominateSpeaker(profile)}
                      disabled={nominatingSpeakerId === profile.id}
                    >
                      <div className="w-11 h-11 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0">
                        <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[1px]">
                          {profile.image_url ? (
                            <Image
                              src={profile.image_url}
                              alt={profile.x_handle}
                              width={40}
                              height={40}
                              className="object-cover w-full h-full rounded-full"
                            />
                          ) : (
                            <div className="w-full h-full rounded-full bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center text-sm font-medium text-amber-700 dark:text-amber-300">
                              {profile.first_name?.[0] || "@"}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                          {profile.first_name} {profile.last_name}
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {profile.x_handle}
                        </p>
                      </div>
                      {nominatingSpeakerId === profile.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                      ) : (
                        <Plus className="w-4 h-4 text-gray-400" />
                      )}
                    </button>
                  ))}
                  {hasMoreSpeakers && (
                    <button
                      onClick={loadMoreSpeakers}
                      disabled={loadingMoreSpeakers}
                      className="w-full px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {loadingMoreSpeakers ? "Loading..." : "Load more speakers"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Speakers List */}
            {speakers.length > 0 ? (
              <div className="space-y-2">
                {speakers.slice(0, 8).map((speaker) => (
                  <div
                    key={speaker.id}
                    className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-900/50 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800/50 transition-colors"
                    onClick={() => handleSpeakerClick(speaker)}
                    onMouseEnter={(e) => handleItemMouseEnter(speaker.id, "speaker", e)}
                    onMouseLeave={handleItemMouseLeave}
                  >
                    <div className="w-11 h-11 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0 mt-0.5">
                      <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[1px]">
                        {speaker.image_url ? (
                          <Image
                            src={speaker.image_url}
                            alt={speaker.display_name}
                            width={40}
                            height={40}
                            className="object-cover w-full h-full rounded-full"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-amber-50 dark:bg-amber-900/30 flex items-center justify-center text-sm font-medium text-amber-700 dark:text-amber-300">
                            {speaker.display_name?.[0] || "?"}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                        {speaker.display_name}
                      </p>
                      {speaker.x_handle && (
                        <p className="text-xs text-gray-500 truncate">
                          {speaker.x_handle}
                        </p>
                      )}
                      {/* Nominator info */}
                      {speaker.nominator_name && (
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                          Nominated by {speaker.nominator_name} · {formatRelativeTime(speaker.created_at)}
                        </p>
                      )}
                      {/* Voter avatars */}
                      <VoterAvatars
                        voters={speaker.voters}
                        onShowAll={() =>
                          setVotersModal({
                            isOpen: true,
                            title: `Votes for ${speaker.display_name}`,
                            voters: speaker.voters || [],
                          })
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShareModal({
                            type: "speaker",
                            name: speaker.display_name,
                            imageUrl: speaker.image_url,
                            handle: speaker.x_handle,
                            voteCount: speaker.vote_count,
                          });
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        title="Share"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleVoteSpeaker(speaker.id);
                        }}
                        disabled={votingSpeakerId === speaker.id}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                          speaker.has_voted
                            ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400 hover:bg-purple-200 dark:hover:bg-purple-900/50"
                            : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 shadow-sm"
                        }`}
                        title={speaker.has_voted ? "Click to remove vote" : "Click to vote"}
                      >
                        {votingSpeakerId === speaker.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ChevronUp className={`w-3.5 h-3.5 ${speaker.has_voted ? "" : "text-gray-400"}`} />
                        )}
                        <span>{speaker.vote_count}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-8">
                No speakers nominated yet
              </p>
            )}
          </div>

          {/* Podcasts Section */}
          <div>
            <h3 className="font-author text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-4">
              Podcasts
            </h3>

            {/* Podcast Search */}
            <div className="relative mb-6" ref={podcastSearchContainerRef}>
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                type="text"
                placeholder="Search for any podcast by name..."
                value={podcastSearch}
                onChange={(e) => setPodcastSearch(e.target.value)}
                className="pl-10 h-11 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-xl"
              />
              {isSearchingPodcasts && (
                <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin text-gray-400" />
              )}

              {/* Podcast Search Results */}
              {podcastResults.length > 0 && (
                <div className="absolute z-10 mt-2 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-lg max-h-64 overflow-y-auto">
                  {podcastResults.map((podcast) => (
                    <button
                      key={podcast.id}
                      className="flex items-center gap-3 w-full p-3 hover:bg-gray-50 dark:hover:bg-gray-800 text-left transition-colors"
                      onClick={() => handleNominatePodcast(podcast)}
                      disabled={nominatingPodcastId === podcast.id}
                    >
                      <div className="w-11 h-11 rounded-xl bg-dld-violetMid p-[2px] flex-shrink-0">
                        <div className="w-full h-full rounded-[10px] bg-white dark:bg-gray-950 p-[1px]">
                          {podcast.image_url ? (
                            <Image
                              src={podcast.image_url}
                              alt={podcast.name}
                              width={40}
                              height={40}
                              className="object-cover w-full h-full rounded-lg"
                            />
                          ) : (
                            <div className="w-full h-full rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-500 text-lg">
                              🎙
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                          {podcast.name}
                        </p>
                      </div>
                      {nominatingPodcastId === podcast.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                      ) : (
                        <Plus className="w-4 h-4 text-gray-400" />
                      )}
                    </button>
                  ))}
                  {hasMorePodcasts && (
                    <button
                      onClick={loadMorePodcasts}
                      disabled={loadingMorePodcasts}
                      className="w-full px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                    >
                      {loadingMorePodcasts ? "Loading..." : "Load more podcasts"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Nominated Podcasts List */}
            {nominations.length > 0 ? (
              <div className="space-y-2">
                {nominations.slice(0, 6).map((nomination) => (
                  <div
                    key={nomination.id}
                    className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-900/50 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800/50 transition-colors"
                    onClick={() => handlePodcastClick(nomination)}
                    onMouseEnter={(e) => handleItemMouseEnter(nomination.id, "podcast", e)}
                    onMouseLeave={handleItemMouseLeave}
                  >
                    <div className="w-11 h-11 rounded-xl bg-dld-violetMid p-[2px] flex-shrink-0 mt-0.5">
                      <div className="w-full h-full rounded-[10px] bg-white dark:bg-gray-950 p-[1px]">
                        {nomination.podcast_image_url ? (
                          <Image
                            src={nomination.podcast_image_url}
                            alt={nomination.podcast_name}
                            width={40}
                            height={40}
                            className="object-cover w-full h-full rounded-lg"
                          />
                        ) : (
                          <div className="w-full h-full rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-500 text-lg">
                            🎙
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                        {nomination.podcast_name}
                      </p>
                      {/* Nominator info */}
                      {nomination.nominator_name && (
                        <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                          Nominated by {nomination.nominator_name} · {formatRelativeTime(nomination.nominated_at)}
                        </p>
                      )}
                      {/* Voter avatars */}
                      <VoterAvatars
                        voters={nomination.voters}
                        onShowAll={() =>
                          setVotersModal({
                            isOpen: true,
                            title: `Votes for ${nomination.podcast_name}`,
                            voters: nomination.voters || [],
                          })
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setShareModal({
                            type: "podcast",
                            name: nomination.podcast_name,
                            imageUrl: nomination.podcast_image_url,
                            voteCount: nomination.vote_count,
                          });
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        title="Share"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleVotePodcast(nomination.id);
                        }}
                        disabled={votingPodcastId === nomination.id}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${
                          nomination.has_voted
                            ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400 hover:bg-purple-200 dark:hover:bg-purple-900/50"
                            : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 shadow-sm"
                        }`}
                        title={nomination.has_voted ? "Click to remove vote" : "Click to vote"}
                      >
                        {votingPodcastId === nomination.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ChevronUp className={`w-3.5 h-3.5 ${nomination.has_voted ? "" : "text-gray-400"}`} />
                        )}
                        <span>{nomination.vote_count}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 text-center py-8">
                No podcasts nominated yet
              </p>
            )}
          </div>

          {/* Sign to vote CTA */}
          {!signatureId && (
            <button
              onClick={onSignClick}
              className="w-full text-center text-sm text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 font-medium py-2"
            >
              Sign the petition to vote
            </button>
          )}
        </div>
      )}

      {/* Voters Modal */}
      <VotersModal
        isOpen={votersModal.isOpen}
        onClose={() => setVotersModal({ ...votersModal, isOpen: false })}
        title={votersModal.title}
        voters={votersModal.voters}
      />

      {/* Share Modal */}
      {shareModal && (
        <ShareCampaignNomination
          isOpen={true}
          onClose={() => setShareModal(null)}
          type={shareModal.type}
          name={shareModal.name}
          imageUrl={shareModal.imageUrl}
          handle={shareModal.handle}
          voteCount={shareModal.voteCount}
          campaignTitle={campaignTitle}
          campaignSlug={campaignSlug}
          inviteCode={inviteCode}
        />
      )}

      {/* Nomination Share Modal (both speaker + podcast) */}
      {nominationShareModal && (
        <ShareNomination
          isOpen={nominationShareModal.isOpen}
          onClose={() => setNominationShareModal(null)}
          guestName={nominationShareModal.speakerName}
          guestImage={nominationShareModal.speakerImage}
          guestHandle={nominationShareModal.speakerHandle}
          podcastName={nominationShareModal.podcastName}
          podcastImage={nominationShareModal.podcastImage}
          nominationUrl={inviteCode
            ? `https://dlogos.xyz/petitions/${campaignSlug}?ref=${inviteCode}`
            : `https://dlogos.xyz/petitions/${campaignSlug}`}
          voteCount={nominationShareModal.voteCount}
          customHeader="Share your votes"
          campaignShareMessage={`${nominationShareModal.speakerName} should go on ${nominationShareModal.podcastName} to discuss ICE accountability and federal overreach. ${nominationShareModal.voteCount.toLocaleString()} people agree. Add your voice:`}
        />
      )}

      {/* Post-Vote Selection Modal */}
      {postVoteModal.isOpen && postVoteModal.votedItem && (
        <PostVoteSelectionModal
          isOpen={postVoteModal.isOpen}
          onClose={() =>
            setPostVoteModal({
              isOpen: false,
              voteType: "speaker",
              votedItem: null,
              completedSelection: null,
              isSelecting: false,
              selectedItemId: null,
            })
          }
          voteType={postVoteModal.voteType}
          votedItem={postVoteModal.votedItem}
          suggestedItems={
            postVoteModal.voteType === "speaker"
              ? nominations
                  .filter((n) => !n.has_voted)
                  .sort((a, b) => b.vote_count - a.vote_count)
              : speakers
                  .filter((s) => !s.has_voted)
                  .sort((a, b) => b.vote_count - a.vote_count)
          }
          campaignSlug={campaignSlug}
          campaignTitle={campaignTitle}
          onSelectItem={handlePostVoteSelect}
          onSkip={handlePostVoteSkip}
          isSelecting={postVoteModal.isSelecting}
          selectedItemId={postVoteModal.selectedItemId}
          completedItem={postVoteModal.completedSelection}
          onViewNomination={handleViewNomination}
          onShare={handleShareFromCompletion}
        />
      )}

      {/* Tooltips */}
      {hoveredItem && hoveredItem.type === "speaker" && (
        <CampaignItemTooltip
          item={speakers.find(s => s.id === hoveredItem.id)!}
          itemType="speaker"
          isVisible={true}
          position={tooltipPosition}
          onMouseEnter={handleTooltipMouseEnter}
          onMouseLeave={handleTooltipMouseLeave}
          onViewClick={() => {
            const speaker = speakers.find(s => s.id === hoveredItem.id);
            if (speaker) handleSpeakerClick(speaker);
          }}
        />
      )}
      {hoveredItem && hoveredItem.type === "podcast" && (
        <CampaignItemTooltip
          item={nominations.find(n => n.id === hoveredItem.id)!}
          itemType="podcast"
          isVisible={true}
          position={tooltipPosition}
          onMouseEnter={handleTooltipMouseEnter}
          onMouseLeave={handleTooltipMouseLeave}
          onViewClick={() => {
            const nomination = nominations.find(n => n.id === hoveredItem.id);
            if (nomination) handlePodcastClick(nomination);
          }}
        />
      )}
    </section>
  );
}
