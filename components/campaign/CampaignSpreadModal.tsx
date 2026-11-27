"use client";

import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  X,
  Search,
  ChevronUp,
  Copy,
  Check,
  Share2,
  MessageCircle,
  Loader2,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { useShare, type SharePlatform } from "@/hooks/useShare";
import { CampaignProgressStepsCompact } from "./CampaignProgressSteps";
import ShareNomination from "@/components/podcast/ShareNomination";
import { CampaignItemTooltip } from "./CampaignItemTooltip";
import { PostVoteSelectionModal } from "./PostVoteSelectionModal";
import { generateProfileUrl } from "@/utils/utils";
import { getAnonymousId } from "@/utils/anonymousId";
import type {
  CampaignPodcastNomination,
  CampaignSpeaker,
  VoterInfo,
} from "@/interfaces/campaign";

// Default spread modal content (used when campaign doesn't have custom content)
const DEFAULT_SPREAD_CONTENT = {
  headline: "Help spread the word",
  context: "Vote for the shows and voices that should cover this topic.",
  cta: "When they talk about it, we'll update you.",
};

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
function VoterAvatars({
  voters,
  onShowAll,
}: {
  voters?: VoterInfo[];
  onShowAll?: () => void;
}) {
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
function VotersModal({
  isOpen,
  onClose,
  title,
  voters,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  voters: VoterInfo[];
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-xl max-w-sm w-full mx-4 max-h-[70vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-white">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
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
            <p className="text-sm text-gray-500 text-center py-4">No votes yet</p>
          )}
        </div>
      </div>
    </div>
  );
}

// Types for voted items to pass to share modal
interface VotedSpeaker {
  display_name: string;
  x_handle?: string;
}

interface VotedPodcast {
  podcast_name: string;
}

import type { CampaignFlowStep } from "@/interfaces/campaign";

interface ShareMessage {
  platform: string;
  message: string;
}

interface CampaignSpreadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  onComplete: () => void;
  onStepClick?: (step: CampaignFlowStep) => void;
  campaignTitle: string;
  campaignSlug: string;
  supporterCount: number;
  signatureId?: string;
  inviteCode?: string;
  heroImageUrl?: string;
  // Dynamic content props
  spreadHeadline?: string;
  spreadContext?: string;
  spreadCta?: string;
  shareMessages?: ShareMessage[];
}

// Social platform icons
const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z"
    />
  </svg>
);

const XIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const ThreadsIcon = () => (
  <svg viewBox="0 0 192 192" className="w-5 h-5" fill="currentColor">
    <path d="M141.537 88.9883C140.71 88.5919 139.87 88.2104 139.019 87.8451C137.537 60.5382 122.616 44.905 97.5619 44.745C97.4484 44.7443 97.3355 44.7443 97.222 44.7443C82.2364 44.7443 69.7731 51.1409 62.102 62.7807L75.881 72.2328C81.6116 63.5383 90.6052 61.6848 97.2286 61.6848C97.3051 61.6848 97.3819 61.6848 97.4576 61.6855C105.707 61.7381 111.932 64.1366 115.961 68.814C118.893 72.2193 120.854 76.925 121.825 82.8638C114.511 81.6207 106.601 81.2385 98.145 81.7233C74.3247 83.0954 59.0111 96.9879 60.0396 116.292C60.5615 126.084 65.4397 134.508 73.775 140.011C80.8224 144.663 89.899 146.938 99.3323 146.423C111.79 145.74 121.563 140.987 128.381 132.296C133.559 125.696 136.834 117.143 138.28 106.366C144.217 109.949 148.617 114.664 151.047 120.332C155.179 129.967 155.42 145.8 142.501 158.708C131.182 170.016 117.576 174.908 97.0135 175.059C74.2042 174.89 56.9538 167.575 45.7381 153.317C35.2355 139.966 29.8077 120.682 29.6052 96C29.8077 71.3178 35.2355 52.0336 45.7381 38.6827C56.9538 24.4249 74.2039 17.11 97.0132 16.9405C119.988 17.1113 137.539 24.4614 149.184 38.788C154.894 45.8136 159.199 54.6488 162.037 64.9503L178.184 60.6422C174.744 47.9622 169.331 37.0357 161.965 27.974C147.036 9.60668 125.202 0.195148 97.0695 0H96.9569C68.8816 0.19447 47.2921 9.6418 32.7883 28.0793C19.8819 44.4864 13.2244 67.3157 13.0007 95.9325L13 96L13.0007 96.0675C13.2244 124.684 19.8819 147.514 32.7883 163.921C47.2921 182.358 68.8816 191.806 96.9569 192H97.0695C122.03 191.827 139.624 185.292 154.118 170.811C173.081 151.866 172.51 128.119 166.26 113.541C161.776 103.087 153.227 94.5962 141.537 88.9883ZM98.4405 129.507C88.0005 130.095 77.1544 125.409 76.6196 115.372C76.2232 107.93 81.9158 99.626 99.0812 98.6368C101.047 98.5234 102.976 98.468 104.871 98.468C111.106 98.468 116.939 99.0737 122.242 100.233C120.264 124.935 108.662 128.946 98.4405 129.507Z" />
  </svg>
);

// Profile search result type (for speaker nominations)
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

export function CampaignSpreadModal({
  isOpen,
  onClose,
  onBack,
  onComplete,
  onStepClick,
  campaignTitle,
  campaignSlug,
  signatureId,
  inviteCode,
  heroImageUrl,
  spreadHeadline,
  spreadContext,
  spreadCta,
  shareMessages,
}: CampaignSpreadModalProps) {
  // Compute spread content with defaults
  const spreadContent = {
    headline: spreadHeadline || DEFAULT_SPREAD_CONTENT.headline,
    context: spreadContext || DEFAULT_SPREAD_CONTENT.context,
    cta: spreadCta || DEFAULT_SPREAD_CONTENT.cta,
  };

  // Helper to get share message for a platform
  const getShareMessageForPlatform = (platform: string, url: string): string => {
    const customMessage = shareMessages?.find(m => m.platform === platform)?.message;
    if (customMessage) {
      return customMessage
        .replace(/\{\{url\}\}/g, url)
        .replace(/\{\{title\}\}/g, campaignTitle);
    }
    // Default message if no custom message
    return `I'm supporting ${campaignTitle}. Add your voice: ${url}`;
  };
  const [copied, setCopied] = useState(false);

  // Podcast search state
  const [podcastSearch, setPodcastSearch] = useState("");
  const [podcastResults, setPodcastResults] = useState<PodcastSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [nominations, setNominations] = useState<CampaignPodcastNomination[]>([]);
  const [isLoadingNominations, setIsLoadingNominations] = useState(true);
  const searchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const podcastSearchContainerRef = useRef<HTMLDivElement>(null);

  // Speaker state
  const [speakers, setSpeakers] = useState<CampaignSpeaker[]>([]);
  const [isLoadingSpeakers, setIsLoadingSpeakers] = useState(true);
  const [speakerSearch, setSpeakerSearch] = useState("");
  const [speakerResults, setSpeakerResults] = useState<ProfileSearchResult[]>([]);
  const [isSearchingSpeakers, setIsSearchingSpeakers] = useState(false);
  const [nominatingSpeakerId, setNominatingSpeakerId] = useState<string | null>(null);
  const speakerSearchTimeoutRef = useRef<NodeJS.Timeout>(undefined);
  const speakerSearchContainerRef = useRef<HTMLDivElement>(null);

  // Search pagination state
  const [hasMorePodcasts, setHasMorePodcasts] = useState(false);
  const [hasMoreSpeakers, setHasMoreSpeakers] = useState(false);
  const [podcastSearchPage, setPodcastSearchPage] = useState(1);
  const [speakerSearchPage, setSpeakerSearchPage] = useState(1);
  const [loadingMorePodcasts, setLoadingMorePodcasts] = useState(false);
  const [loadingMoreSpeakers, setLoadingMoreSpeakers] = useState(false);

  // Voting state
  const [votingPodcastId, setVotingPodcastId] = useState<string | null>(null);
  const [votingSpeakerId, setVotingSpeakerId] = useState<string | null>(null);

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

  // Share modal state (for after voting/nominating)
  const [shareModal, setShareModal] = useState<{
    isOpen: boolean;
    speakerName: string;
    speakerImage: string;
    speakerHandle?: string;
    podcastName: string;
    podcastImage: string;
    voteCount: number;
  }>({
    isOpen: false,
    speakerName: "",
    speakerImage: "",
    speakerHandle: undefined,
    podcastName: "",
    podcastImage: "",
    voteCount: 0,
  });

  // Post-vote selection modal state
  const [postVoteModal, setPostVoteModal] = useState<{
    isOpen: boolean;
    voteType: "speaker" | "podcast";
    votedItem: CampaignSpeaker | CampaignPodcastNomination | null;
  }>({
    isOpen: false,
    voteType: "speaker",
    votedItem: null,
  });
  const [postVoteSelecting, setPostVoteSelecting] = useState(false);
  const [postVoteSelectedId, setPostVoteSelectedId] = useState<string | null>(null);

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

  // Generate share URL
  const getShareUrl = () => {
    const baseUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/campaigns/${campaignSlug}`
        : `https://dlogos.xyz/campaigns/${campaignSlug}`;

    if (inviteCode) {
      return `${baseUrl}?ref=${inviteCode}`;
    }
    return baseUrl;
  };

  const shareUrl = getShareUrl();

  // Generate share text for a specific platform
  const getShareTextForPlatform = (platform: string) => {
    return getShareMessageForPlatform(platform, shareUrl);
  };

  // Legacy function for backward compatibility - uses X platform message
  const getShareText = () => getShareTextForPlatform("x");

  // Campaign page URL for share modal
  const campaignPageUrl = typeof window !== "undefined"
    ? `${window.location.origin}/campaigns/${campaignSlug}`
    : `https://dlogos.xyz/campaigns/${campaignSlug}`;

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
        podcastSearchContainerRef.current &&
        !podcastSearchContainerRef.current.contains(event.target as Node)
      ) {
        setPodcastResults([]);
        setPodcastSearchPage(1);
        setHasMorePodcasts(false);
      }
      if (
        speakerSearchContainerRef.current &&
        !speakerSearchContainerRef.current.contains(event.target as Node)
      ) {
        setSpeakerResults([]);
        setSpeakerSearchPage(1);
        setHasMoreSpeakers(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Post-vote selection handler - creates nomination and shows share modal
  const handlePostVoteSelect = useCallback(
    async (item: CampaignSpeaker | CampaignPodcastNomination) => {
      if (!postVoteModal.votedItem) return;

      setPostVoteSelecting(true);
      setPostVoteSelectedId(item.id);

      // Determine which was voted and which is being selected
      const isVotedSpeaker = "display_name" in postVoteModal.votedItem;

      let speaker: CampaignSpeaker;
      let podcast: CampaignPodcastNomination;

      if (isVotedSpeaker) {
        speaker = postVoteModal.votedItem as CampaignSpeaker;
        podcast = item as CampaignPodcastNomination;
      } else {
        podcast = postVoteModal.votedItem as CampaignPodcastNomination;
        speaker = item as CampaignSpeaker;
      }

      try {
        // Create nomination vote via API
        const requestBody: Record<string, string> = {
          podcast_id: podcast.podcast_id,
          x_handle: speaker.x_handle || speaker.display_name,
        };

        if (signatureId) {
          requestBody.signature_id = signatureId;
        } else {
          requestBody.anonymous_id = getAnonymousId();
        }

        const response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/nomination-votes`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(requestBody),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          console.error("Failed to create nomination:", data.error);
          toast({
            title: "Failed to create nomination",
            description: data.message || data.error || "Please try again",
            variant: "destructive",
          });
          setPostVoteSelecting(false);
          setPostVoteSelectedId(null);
          return;
        }

        // Get vote count for display
        const voteCount = isVotedSpeaker
          ? (postVoteModal.votedItem as CampaignSpeaker).vote_count
          : (postVoteModal.votedItem as CampaignPodcastNomination).vote_count;

        // Store nomination URL for the share modal
        const nominationUrl = data.data?.nomination_url
          ? `${window.location.origin}${data.data.nomination_url}`
          : `${window.location.origin}/podcasts/${podcast.podcast_slug}/guests/${encodeURIComponent((speaker.x_handle || speaker.display_name).replace("@", ""))}`;

        captureEvent("campaign_v1:nomination_created", {
          campaign_slug: campaignSlug,
          podcast_id: podcast.podcast_id,
          speaker_handle: speaker.x_handle,
          already_existed: data.data?.already_existed,
        });

        // Show share modal with nomination details
        setShareModal({
          isOpen: true,
          speakerName: speaker.display_name,
          speakerImage: speaker.image_url || "",
          speakerHandle: speaker.x_handle,
          podcastName: podcast.podcast_name,
          podcastImage: podcast.podcast_image_url || "",
          voteCount: voteCount + 1,
        });

        // Close post-vote modal
        setPostVoteModal({ isOpen: false, voteType: "speaker", votedItem: null });
      } catch (error) {
        console.error("Error creating nomination:", error);
        toast({
          title: "Error",
          description: "Failed to create nomination. Please try again.",
          variant: "destructive",
        });
      } finally {
        setPostVoteSelecting(false);
        setPostVoteSelectedId(null);
      }
    },
    [postVoteModal.votedItem, signatureId, campaignSlug]
  );

  // Post-vote skip handler (show share modal)
  const handlePostVoteSkip = useCallback(() => {
    if (!postVoteModal.votedItem) return;

    const isVotedSpeaker = "display_name" in postVoteModal.votedItem;

    if (isVotedSpeaker) {
      const speaker = postVoteModal.votedItem as CampaignSpeaker;
      setShareModal({
        isOpen: true,
        speakerName: speaker.display_name,
        speakerImage: speaker.image_url || "",
        speakerHandle: speaker.x_handle,
        podcastName: campaignTitle,
        podcastImage: heroImageUrl || "",
        voteCount: speaker.vote_count + 1,
      });
    } else {
      // Podcast only (user voted for podcast, skipped speaker selection)
      // Topic goes on LEFT (guestName/guestImage), podcast on RIGHT (podcastName/podcastImage)
      const podcast = postVoteModal.votedItem as CampaignPodcastNomination;
      setShareModal({
        isOpen: true,
        speakerName: campaignTitle,
        speakerImage: heroImageUrl || "",
        speakerHandle: undefined,
        podcastName: podcast.podcast_name,
        podcastImage: podcast.podcast_image_url || "",
        voteCount: podcast.vote_count + 1,
      });
    }

    setPostVoteModal({ isOpen: false, voteType: "speaker", votedItem: null });
  }, [postVoteModal.votedItem, campaignTitle, heroImageUrl]);

  // Load nominations
  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen, campaignSlug, signatureId]);

  // Load speakers
  useEffect(() => {
    if (!isOpen) return;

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
  }, [isOpen, campaignSlug, signatureId]);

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

    setIsSearching(true);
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
      setIsSearching(false);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    searchTimeoutRef.current = setTimeout(() => {
      searchPodcasts(podcastSearch);
    }, 300);

    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, [podcastSearch, searchPodcasts]);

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
        let newVoteCount = 1;
        if (existingIndex >= 0) {
          newVoteCount = nominations[existingIndex].vote_count + 1;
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
          title: "Podcast nominated!",
          description: `${podcast.name} has been added`,
        });

        captureEvent("campaign_v1:podcast_nominated", {
          campaign_slug: campaignSlug,
          podcast_id: podcast.id,
        });

        // Open share modal after successful nomination
        // For podcast-only votes, topic goes on LEFT (guestName/guestImage), podcast on RIGHT (podcastName/podcastImage)
        console.log("[CampaignSpreadModal] Opening share modal for nominated podcast:", podcast.name);
        setShareModal({
          isOpen: true,
          speakerName: campaignTitle,
          speakerImage: heroImageUrl || "",
          speakerHandle: undefined,
          podcastName: podcast.name,
          podcastImage: podcast.image_url || "",
          voteCount: newVoteCount,
        });
      }
    } catch (error) {
      console.error("Failed to nominate podcast:", error);
      toast({
        title: "Failed to nominate",
        description: "Please try again",
        variant: "destructive",
      });
    }
  };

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
          title: "Speaker nominated!",
          description: `${newSpeaker.display_name} has been added`,
        });

        captureEvent("campaign_v1:speaker_nominated", {
          campaign_slug: campaignSlug,
          x_handle: profile.x_handle,
        });

        // Open share modal after successful nomination
        console.log("[CampaignSpreadModal] Opening share modal for nominated speaker:", newSpeaker.display_name);
        setShareModal({
          isOpen: true,
          speakerName: newSpeaker.display_name,
          speakerImage: newSpeaker.image_url || "",
          speakerHandle: newSpeaker.x_handle,
          podcastName: campaignTitle,
          podcastImage: heroImageUrl || "",
          voteCount: 1,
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

  // Vote for podcast
  const handleVotePodcast = async (nominationId: string) => {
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
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: "Vote failed",
          description: data.message || data.error || "You may have already voted",
          variant: "destructive",
        });
        return;
      }

      // Find the nomination to get info for share modal
      const nomination = nominations.find((n) => n.id === nominationId);
      const newVoteCount = (nomination?.vote_count || 0) + 1;

      setNominations((prev) =>
        prev.map((n) =>
          n.id === nominationId
            ? { ...n, vote_count: n.vote_count + 1, has_voted: true }
            : n
        )
      );

      captureEvent("campaign_v1:podcast_upvoted", {
        campaign_slug: campaignSlug,
        nomination_id: nominationId,
      });

      // Open post-vote selection modal to suggest speakers
      if (nomination) {
        console.log("[CampaignSpreadModal] Opening post-vote modal for podcast:", nomination.podcast_name);
        // Update the nomination with new vote count for the modal
        const updatedNomination = { ...nomination, vote_count: newVoteCount };
        setPostVoteModal({
          isOpen: true,
          voteType: "podcast",
          votedItem: updatedNomination,
        });
      }
    } catch (error) {
      console.error("Failed to vote:", error);
      toast({
        title: "Vote failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setVotingPodcastId(null);
    }
  };

  // Vote for speaker
  const handleVoteSpeaker = async (speakerId: string) => {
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
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        toast({
          title: "Vote failed",
          description: data.message || data.error || "You may have already voted",
          variant: "destructive",
        });
        return;
      }

      // Find the speaker to get their info for share modal
      const speaker = speakers.find((s) => s.id === speakerId);
      const newVoteCount = (speaker?.vote_count || 0) + 1;

      setSpeakers((prev) =>
        prev.map((s) =>
          s.id === speakerId
            ? { ...s, vote_count: s.vote_count + 1, has_voted: true }
            : s
        )
      );

      captureEvent("campaign_v1:speaker_upvoted", {
        campaign_slug: campaignSlug,
        speaker_id: speakerId,
      });

      // Open post-vote selection modal to suggest podcasts
      if (speaker) {
        console.log("[CampaignSpreadModal] Opening post-vote modal for speaker:", speaker.display_name);
        // Update the speaker with new vote count for the modal
        const updatedSpeaker = { ...speaker, vote_count: newVoteCount };
        setPostVoteModal({
          isOpen: true,
          voteType: "speaker",
          votedItem: updatedSpeaker,
        });
      }
    } catch (error) {
      console.error("Failed to vote:", error);
      toast({
        title: "Vote failed",
        description: "Please try again",
        variant: "destructive",
      });
    } finally {
      setVotingSpeakerId(null);
    }
  };

  // Canonical share goes through the chokepoint (mechanics + share_v1:content_share);
  // the campaign_v1:spread_share funnel event stays alongside for the campaign funnel.
  const { share } = useShare({
    target: { kind: "content", contentType: "campaign", contentSlug: campaignSlug },
    surface: "campaign",
    url: shareUrl,
    text: getShareText().includes(shareUrl) ? getShareText().replace(shareUrl, "").trim() : getShareText(),
    title: campaignTitle,
  });

  const handleCopyLink = async () => {
    captureEvent("campaign_v1:spread_share", { campaign_slug: campaignSlug, platform: "copy" });
    await share("copy_link");
    setCopied(true);
    toast({ title: "Link copied!", description: "Share this link with your network" });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = (platform: string) => {
    captureEvent("campaign_v1:spread_share", { campaign_slug: campaignSlug, platform });
    void share(platform as SharePlatform);
  };

  const handleComplete = () => {
    captureEvent("campaign_v1:spread_complete", {
      campaign_slug: campaignSlug,
    });

    onComplete();
  };

  const handleClose = () => {
    onClose();
  };

  const handleBackNav = () => {
    // Instant navigation between modals (no exit animation)
    onBack?.();
  };

  if (!isOpen) return null;

  const isLoading = isLoadingNominations || isLoadingSpeakers;

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-gray-950">
        {/* Header + Progress Steps - Combined sticky */}
        <div className="sticky top-0 z-10 bg-white dark:bg-gray-950">
          <div className="h-safe-area-inset-top" />
          {/* Nav row */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            {onBack ? (
              <button
                onClick={handleBackNav}
                className="p-2 -ml-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Back"
              >
                <ChevronLeft className="w-5 h-5 text-gray-500" />
              </button>
            ) : heroImageUrl ? (
              <div className="w-10 h-10 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
                <Image
                  src={heroImageUrl}
                  alt=""
                  width={40}
                  height={40}
                  sizes="40px"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-10" />
            )}
            <button
              onClick={handleClose}
              className="p-2 -mr-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
          {/* Title row */}
          <div className="px-4 pb-3 border-b border-gray-100 dark:border-gray-900">
            <h1 className="font-author text-2xl md:text-4xl font-bold text-gray-900 dark:text-white text-center">
              {campaignTitle}
            </h1>
          </div>
          {/* Progress Steps */}
          <div className="border-b border-gray-100 dark:border-gray-900">
            <CampaignProgressStepsCompact currentStep="spread" onStepClick={onStepClick} />
          </div>
        </div>

        {/* Hero Image */}
        <div className="relative w-full h-40 md:h-64">
          <Image
            src={heroImageUrl || "/renee.webp"}
            alt={campaignTitle}
            fill
            sizes="(min-width: 768px) 768px, 100vw"
            className="object-cover"
            style={{ objectPosition: "center 75%" }}
          />
        </div>

        {/* Main Content */}
        <div className="flex flex-col min-h-[calc(100vh-180px)]">
          <div className="flex-1 px-4 py-6 sm:px-6 max-w-md mx-auto w-full space-y-8">
            {/* Hero Copy */}
            <div className="text-center space-y-3">
              <h3 className="font-author text-xl font-bold text-gray-900 dark:text-white leading-tight">
                {spreadContent.cta}
              </h3>

              <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400">
                {spreadContent.context}
              </p>
            </div>

            {isLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              </div>
            ) : (
              <>
                {/* Podcast Nomination Section */}
                <div>
                  <h2 className="font-author text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
                    Nominate Podcasts
                  </h2>

                  {/* Search Input */}
                  <div className="relative mb-4" ref={podcastSearchContainerRef}>
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      type="text"
                      placeholder="Search for any podcast by name..."
                      value={podcastSearch}
                      onChange={(e) => setPodcastSearch(e.target.value)}
                      className="pl-10 h-11 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-xl"
                    />
                    {isSearching && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                    )}

                  {/* Search Results */}
                  {podcastResults.length > 0 && (
                    <div className="absolute z-20 mt-2 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 max-h-64 overflow-y-auto shadow-lg">
                      {podcastResults.map((podcast) => (
                        <button
                          key={podcast.id}
                          onClick={() => handleNominatePodcast(podcast)}
                          className="w-full flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors border-b last:border-b-0 border-gray-100 dark:border-gray-800"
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
                                <div className="w-full h-full rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-500">
                                  🎙
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex-1 text-left min-w-0">
                            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                              {podcast.name}
                            </p>
                          </div>
                          <span className="text-xs text-purple-600 font-medium">
                            + Add
                          </span>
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

                  {/* Nominated Podcasts */}
                  {nominations.length > 0 ? (
                    <div className="space-y-2">
                      {nominations.slice(0, 5).map((nomination) => (
                        <div
                          key={nomination.id}
                          className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-900/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800/50 transition-colors"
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
                                <div className="w-full h-full rounded-lg bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-500">
                                  🎙
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                              {nomination.podcast_name}
                            </p>
                            {nomination.nominator_name && (
                              <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                                Nominated by {nomination.nominator_name}
                              </p>
                            )}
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
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleVotePodcast(nomination.id);
                            }}
                            disabled={
                              nomination.has_voted ||
                              votingPodcastId === nomination.id
                            }
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all flex-shrink-0 ${
                              nomination.has_voted
                                ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400"
                                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 shadow-sm"
                            }`}
                          >
                            {votingPodcastId === nomination.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            )}
                            <span>{nomination.vote_count}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400 text-center py-4">
                      No podcasts nominated yet
                    </p>
                  )}
                </div>

                {/* Speaker Section */}
                <div>
                  <h2 className="font-author text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
                    Nominate Speakers
                  </h2>

                  {/* Speaker Search Input */}
                  <div className="relative mb-4" ref={speakerSearchContainerRef}>
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      type="text"
                      placeholder='Search by name or X Handle (e.g. "@handle")...'
                      value={speakerSearch}
                      onChange={(e) => setSpeakerSearch(e.target.value)}
                      className="pl-10 h-11 bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-xl"
                    />
                    {isSearchingSpeakers && (
                      <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 animate-spin" />
                    )}

                  {/* Speaker Search Results */}
                  {speakerResults.length > 0 && (
                    <div className="absolute z-20 mt-2 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 max-h-64 overflow-y-auto shadow-lg">
                      {speakerResults.map((profile) => (
                        <button
                          key={profile.id}
                          onClick={() => handleNominateSpeaker(profile)}
                          disabled={nominatingSpeakerId === profile.id}
                          className="w-full flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors border-b last:border-b-0 border-gray-100 dark:border-gray-800"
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
                          <div className="flex-1 text-left min-w-0">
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
                            <span className="text-xs text-purple-600 font-medium">
                              + Add
                            </span>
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

                  {/* Nominated Speakers List */}
                  {speakers.length > 0 ? (
                    <div className="space-y-2">
                      {speakers.slice(0, 5).map((speaker) => (
                        <div
                          key={speaker.id}
                          className="flex items-start gap-3 p-3 bg-gray-50 dark:bg-gray-900/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800/50 transition-colors"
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
                            {speaker.nominator_name && (
                              <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                                Nominated by {speaker.nominator_name}
                              </p>
                            )}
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
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleVoteSpeaker(speaker.id);
                            }}
                            disabled={
                              speaker.has_voted || votingSpeakerId === speaker.id
                            }
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all flex-shrink-0 ${
                              speaker.has_voted
                                ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400"
                                : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 shadow-sm"
                            }`}
                          >
                            {votingSpeakerId === speaker.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ChevronUp className="w-3.5 h-3.5" />
                            )}
                            <span>{speaker.vote_count}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-gray-400 text-center py-4">
                      No speakers nominated yet
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Fixed Bottom CTA */}
          <div className="flex-shrink-0 border-t border-gray-100 dark:border-gray-900 bg-white dark:bg-gray-950 p-4 pb-safe">
            <div className="max-w-md mx-auto w-full">
              <Button
                onClick={handleComplete}
                variant="primary"
                size="lg"
                className="w-full h-12"
              >
                Continue
              </Button>
            </div>
          </div>
        </div>
      {/* Voters Modal */}
      <VotersModal
        isOpen={votersModal.isOpen}
        onClose={() => setVotersModal({ ...votersModal, isOpen: false })}
        title={votersModal.title}
        voters={votersModal.voters}
      />

      {/* Post-Vote Selection Modal */}
      {postVoteModal.votedItem && (
        <PostVoteSelectionModal
          isOpen={postVoteModal.isOpen}
          onClose={() => setPostVoteModal({ isOpen: false, voteType: "speaker", votedItem: null })}
          voteType={postVoteModal.voteType}
          votedItem={postVoteModal.votedItem}
          suggestedItems={postVoteModal.voteType === "speaker" ? nominations : speakers}
          campaignSlug={campaignSlug}
          campaignTitle={campaignTitle}
          onSelectItem={handlePostVoteSelect}
          onSkip={handlePostVoteSkip}
          isSelecting={postVoteSelecting}
          selectedItemId={postVoteSelectedId}
        />
      )}

      {/* Share Nomination Modal */}
      <ShareNomination
        isOpen={shareModal.isOpen}
        onClose={() => setShareModal({ ...shareModal, isOpen: false })}
        guestName={shareModal.speakerName}
        guestImage={shareModal.speakerImage}
        guestHandle={shareModal.speakerHandle}
        podcastName={shareModal.podcastName}
        podcastImage={shareModal.podcastImage}
        nominationUrl={shareUrl}
        voteCount={shareModal.voteCount}
        customHeader="Share your vote"
        campaignPageUrl={campaignPageUrl}
        singleVoteType={
          // Both speaker AND podcast selected = full nomination page exists
          shareModal.speakerHandle && shareModal.podcastName !== campaignTitle
            ? null
            // Speaker only = no nomination page
            : shareModal.speakerHandle
            ? "speaker"
            // Podcast only = no nomination page
            : "podcast"
        }
        campaignShareMessage={
          // Speaker + Podcast pairing (real podcast, not campaign title)
          shareModal.speakerHandle && shareModal.podcastName !== campaignTitle
            ? `${shareModal.speakerName} (@${shareModal.speakerHandle}) should go on ${shareModal.podcastName} to discuss ICE accountability and federal overreach. ${shareModal.voteCount.toLocaleString()} people agree. Add your voice:`
            // Speaker only (voted for speaker, skipped podcast selection)
            : shareModal.speakerHandle
            ? `${shareModal.speakerName} (@${shareModal.speakerHandle}) should speak on ICE accountability. Renee Good's story deserves more attention. ${shareModal.voteCount.toLocaleString()} people agree. Join me to amplify these calls for dialogue:`
            // Podcast only (voted for podcast) - note: podcastName now contains the podcast name after swap
            : `${shareModal.podcastName} should cover the Minneapolis ICE shooting and what accountability looks like. ${shareModal.voteCount.toLocaleString()} people want this story heard. Join us:`
        }
      />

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
    </div>
  );
}
