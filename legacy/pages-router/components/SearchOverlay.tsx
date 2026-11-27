"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Search, X, Mic, Users, ArrowUp, ArrowDown, CornerDownLeft, Clock, UserCircle, LogIn, Zap, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Podcast } from "@/interfaces/podcast";
import { Profile, UserIdentity } from "@/interfaces/petition";
import { ApiResponse } from "@/types/api";
import { stripHtml } from "@/utils/stripHtml";
import { initialsFromName } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { useKOLFavorite } from "@/hooks/useKOLFavorite";
import { useAuthState } from "@/hooks/useAuthState";
import { FavoriteButton } from "@/components/FavoriteButton";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { WebPeopleResults } from "@/components/engage/WebPeopleResults";
import { hasCloseLocalMatch, localResultMatchText } from "@/lib/people-search/webPeopleGate";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/use-toast";
import { useSearchEmptyState, type SearchEmptyTile } from "@/hooks/queries/useSearchEmptyState";
import { PodcastCornerBadge } from "@/app/_shared/primitives/PodcastCornerBadge";

import Image from "next/image";
interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
}

interface SearchNominationResult {
  id: string;
  title: string;
  href: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url: string | null;
  x_handle: string;
  speaker_name: string;
  speaker_image_url: string | null;
  signatures_count: number;
  first_signed_at: string;
  latest_signed_at: string;
  source: "speaker" | "podcast";
}

interface SearchNominationsResponse {
  nominations: SearchNominationResult[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasMore: boolean;
  };
}

const RECENT_SEARCHES_KEY = "dlogos_recent_searches";
const MAX_RECENT_SEARCHES = 6;
const ITEMS_PER_PAGE = 6;

// Helper functions for managing recent searches
const getRecentSearches = (): string[] => {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(RECENT_SEARCHES_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
};

const addRecentSearch = (query: string) => {
  if (typeof window === "undefined") return;
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return;
  
  try {
    const existing = getRecentSearches();
    // Remove if already exists to move it to the top
    const filtered = existing.filter(s => s.toLowerCase() !== trimmed.toLowerCase());
    const updated = [trimmed, ...filtered].slice(0, MAX_RECENT_SEARCHES);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch (error) {
    console.error("Failed to save recent search:", error);
  }
};

// Speaker result-row avatar — falls back to two-letter initials (matching the
// canonical gold/amber avatar style) when there's no image or it fails to load,
// instead of the browser's broken-image icon.
function SearchSpeakerAvatar({ src, name }: { src?: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (!src || broken) {
    return (
      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center flex-shrink-0">
        <span className="text-xs font-bold text-dld-goldInk">{initialsFromName(name)}</span>
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={name}
      width={40}
      height={40}
      sizes="40px"
      className="w-10 h-10 rounded-full object-cover flex-shrink-0"
      onError={() => setBroken(true)}
    />
  );
}

// One compact "what's hot" row of the empty state. Tiles are mouse/tap only:
// they stay out of the arrow-key index so Recent Searches / Quick Actions
// keyboard navigation is untouched. Hides itself when there is nothing to show.
function EmptyStateRow({
  label,
  icon: Icon,
  tiles,
  round,
  onNavigate,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tiles: SearchEmptyTile[];
  round: boolean;
  onNavigate: (href: string) => void;
}) {
  if (tiles.length === 0) return null;
  return (
    <div className="mb-2">
      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2 flex items-center gap-2">
        <Icon className="w-4 h-4" />
        {label}
      </h3>
      <div className="flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tiles.map((tile) => (
          <Link
            key={tile.key}
            href={tile.href}
            title={tile.title}
            prefetch={false}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(tile.href);
            }}
            className="w-[72px] flex-shrink-0 flex flex-col items-center gap-1 px-1 py-2 rounded-lg transition-colors hover:bg-gray-100 dark:hover:bg-[#251d3a]"
          >
            {round ? (
              <div className="relative flex-shrink-0">
                <SearchSpeakerAvatar src={tile.image} name={tile.name} />
                {/* Same podcast badge the sidebar favorites put on a nomination. */}
                {tile.badgeImage && <PodcastCornerBadge src={tile.badgeImage} size="md" />}
              </div>
            ) : (
              <Image
                src={tile.image || "/images/podcast_banner.png"}
                alt={tile.name}
                width={40}
                height={40}
                sizes="40px"
                className="w-10 h-10 rounded-lg object-cover"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = "/images/podcast_banner.png";
                }}
              />
            )}
            <span className="w-full text-xs text-center text-gray-700 dark:text-[#a89dba] truncate">
              {tile.name}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function SearchOverlay({ isOpen, onClose, initialQuery = "" }: SearchOverlayProps) {
  const router = useRouter();
  const emptyState = useSearchEmptyState(isOpen);
  const engage = useNominateFlow();
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<"all" | "podcasts" | "speakers" | "nominations">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  
  // Auth state
  const { userSignedIn, userInfo } = useAuthState();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  
  // Search state
  const [podcasts, setPodcasts] = useState<Podcast[]>([]);
  const [speakers, setSpeakers] = useState<Profile[]>([]);
  const [nominations, setNominations] = useState<SearchNominationResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  // Pagination state
  const [podcastPage, setPodcastPage] = useState(1);
  const [speakerPage, setSpeakerPage] = useState(1);
  const [nominationPage, setNominationPage] = useState(1);
  const [hasMorePodcasts, setHasMorePodcasts] = useState(false);
  const [hasMoreSpeakers, setHasMoreSpeakers] = useState(false);
  const [hasMoreNominations, setHasMoreNominations] = useState(false);
  const [loadingMore, setLoadingMore] = useState<"podcasts" | "speakers" | "nominations" | null>(null);
  
  // Recent searches state
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  
  // Keyboard navigation state
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);
  const resultsRef = useRef<HTMLDivElement>(null);
  const selectedItemRef = useRef<HTMLElement>(null);

  // Calculate filtered results
  const filteredResults = useMemo(() => ({
    podcasts: activeTab === "all" || activeTab === "podcasts" ? podcasts : [],
    speakers: activeTab === "all" || activeTab === "speakers" ? speakers : [],
    nominations: activeTab === "all" || activeTab === "nominations" ? nominations : [],
  }), [activeTab, nominations, podcasts, speakers]);

  // Create a flat array of all results for keyboard navigation.
  // Nominations are listed first so the most-actionable signal (a fan-built
  // nomination page) takes priority over generic podcast/speaker matches.
  const allResults = useMemo(() => [
    ...filteredResults.nominations.map(n => ({ type: "nomination" as const, item: n })),
    ...filteredResults.podcasts.map(p => ({ type: "podcast" as const, item: p })),
    ...filteredResults.speakers.map(s => ({ type: "speaker" as const, item: s })),
  ], [filteredResults]);

  // Debounced search effect
  useEffect(() => {
    const trimmedQuery = query.trim();

    // Show "Searching..." immediately when query ≥ 2 chars so the
    // "No results" empty state doesn't flash during the 300ms debounce.
    if (trimmedQuery.length >= 2) {
      setIsSearching(true);
    }

    const delayDebounceFn = setTimeout(() => {
      // Only search if query has at least 2 characters
      if (trimmedQuery.length >= 2) {
        handleSearch(trimmedQuery);
      } else {
        // Cancel any pending requests when query becomes too short
        if (abortController) {
          abortController.abort();
          setAbortController(null);
        }
        setPodcasts([]);
        setSpeakers([]);
        setNominations([]);
        setSearchError(null);
        setIsSearching(false);
      }
    }, 300); // 300ms debounce for faster response than SpeakerLookup

    return () => {
      clearTimeout(delayDebounceFn);
    };
  }, [query]);

  // ── Web-people search gating ──
  // A longer (1200ms) idle debounce than the local search (300ms above),
  // mirroring the engage picker (Task 9): the web search is a paid external
  // call, so it only fires once the user has clearly stopped typing.
  const [debouncedWebQuery, setDebouncedWebQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedWebQuery(query.trim()), 1200); // idle ≥1.2s
    return () => clearTimeout(t);
  }, [query]);

  const handleSearch = async (searchQuery: string) => {
    // Cancel previous request if it exists
    if (abortController) {
      abortController.abort();
    }

    // Create new abort controller for this request
    const newAbortController = new AbortController();
    setAbortController(newAbortController);

    setIsSearching(true);
    setSearchError(null);

    // Reset pagination for new search
    setPodcastPage(1);
    setSpeakerPage(1);
    setNominationPage(1);

    try {
      // Build query params for profile search
      const profileQueryParams = new URLSearchParams();

      // Determine if searching by X handle (starts with @) or by name
      if (searchQuery.startsWith("@")) {
        profileQueryParams.append("x_handle", searchQuery);
      } else {
        profileQueryParams.append("name", searchQuery);
      }
      profileQueryParams.append("limit", String(ITEMS_PER_PAGE));

      // Fetch all searchable entities in parallel.
      const [podcastsResponse, speakersResponse, nominationsResponse] = await Promise.all([
        fetch(`/api/v2/podcasts?search=${encodeURIComponent(searchQuery)}&limit=${ITEMS_PER_PAGE}`, {
          signal: newAbortController.signal
        }),
        fetch(`/api/v2/profiles/search?${profileQueryParams.toString()}`, {
          signal: newAbortController.signal
        }),
        fetch(`/api/v2/search/nominations?q=${encodeURIComponent(searchQuery)}&limit=${ITEMS_PER_PAGE}`, {
          signal: newAbortController.signal
        })
      ]);

      if (!podcastsResponse.ok || !speakersResponse.ok || !nominationsResponse.ok) {
        throw new Error("Failed to fetch search results");
      }

      const podcastsData = await podcastsResponse.json();
      const speakersData: ApiResponse<Profile[]> = await speakersResponse.json();
      const nominationsData: ApiResponse<SearchNominationsResponse> = await nominationsResponse.json();

      const newPodcasts = podcastsData?.data?.podcasts || [];
      const newSpeakers = speakersData?.data || [];
      const newNominations = nominationsData?.data?.nominations || [];

      setPodcasts(newPodcasts);
      setSpeakers(newSpeakers);
      setNominations(newNominations);
      setSelectedIndex(-1); // Reset selection when new results arrive

      // Set hasMore flags based on results
      setHasMorePodcasts(newPodcasts.length === ITEMS_PER_PAGE);
      setHasMoreSpeakers(newSpeakers.length === ITEMS_PER_PAGE);
      setHasMoreNominations(Boolean(nominationsData?.data?.pagination?.hasMore));

      // Save to recent searches
      addRecentSearch(searchQuery);
      setRecentSearches(getRecentSearches());
    } catch (error) {
      // Don't show error if request was aborted (user is still typing)
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      
      console.error("Search error:", error);
      setSearchError("Failed to load results. Please try again.");
    } finally {
      setIsSearching(false);
      setAbortController(null);
    }
  };

  // Load more podcasts
  const loadMorePodcasts = useCallback(async () => {
    if (loadingMore || !query.trim()) return;

    const nextPage = podcastPage + 1;
    setLoadingMore("podcasts");

    try {
      const response = await fetch(
        `/api/v2/podcasts?search=${encodeURIComponent(query.trim())}&page=${nextPage}&limit=${ITEMS_PER_PAGE}`
      );

      if (!response.ok) throw new Error("Failed to load more podcasts");

      const data = await response.json();
      const newPodcasts = data?.data?.podcasts || [];

      setPodcasts(prev => [...prev, ...newPodcasts]);
      setPodcastPage(nextPage);
      setHasMorePodcasts(newPodcasts.length === ITEMS_PER_PAGE);
    } catch (error) {
      console.error("Error loading more podcasts:", error);
    } finally {
      setLoadingMore(null);
    }
  }, [loadingMore, query, podcastPage]);

  // Load more speakers
  const loadMoreSpeakers = useCallback(async () => {
    if (loadingMore || !query.trim()) return;

    const nextPage = speakerPage + 1;
    setLoadingMore("speakers");

    try {
      const profileQueryParams = new URLSearchParams();
      const searchQuery = query.trim();

      if (searchQuery.startsWith("@")) {
        profileQueryParams.append("x_handle", searchQuery);
      } else {
        profileQueryParams.append("name", searchQuery);
      }
      profileQueryParams.append("page", String(nextPage));
      profileQueryParams.append("limit", String(ITEMS_PER_PAGE));

      const response = await fetch(`/api/v2/profiles/search?${profileQueryParams.toString()}`);

      if (!response.ok) throw new Error("Failed to load more speakers");

      const data: ApiResponse<Profile[]> = await response.json();
      const newSpeakers = data?.data || [];

      setSpeakers(prev => [...prev, ...newSpeakers]);
      setSpeakerPage(nextPage);
      setHasMoreSpeakers(newSpeakers.length === ITEMS_PER_PAGE);
    } catch (error) {
      console.error("Error loading more speakers:", error);
    } finally {
      setLoadingMore(null);
    }
  }, [loadingMore, query, speakerPage]);

  // Load more nominations
  const loadMoreNominations = useCallback(async () => {
    if (loadingMore || !query.trim()) return;

    const nextPage = nominationPage + 1;
    setLoadingMore("nominations");

    try {
      const response = await fetch(
        `/api/v2/search/nominations?q=${encodeURIComponent(query.trim())}&page=${nextPage}&limit=${ITEMS_PER_PAGE}`
      );

      if (!response.ok) throw new Error("Failed to load more nominations");

      const data: ApiResponse<SearchNominationsResponse> = await response.json();
      const newNominations = data?.data?.nominations || [];

      setNominations(prev => [...prev, ...newNominations]);
      setNominationPage(nextPage);
      setHasMoreNominations(Boolean(data?.data?.pagination?.hasMore));
    } catch (error) {
      console.error("Error loading more nominations:", error);
    } finally {
      setLoadingMore(null);
    }
  }, [loadingMore, nominationPage, query]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
      setQuery(initialQuery);
      // Load recent searches
      setRecentSearches(getRecentSearches());
    } else {
      // Clean up when closing
      if (abortController) {
        abortController.abort();
        setAbortController(null);
      }
      setPodcasts([]);
      setSpeakers([]);
      setNominations([]);
      setSearchError(null);
      setIsSearching(false);
      // Reset pagination
      setPodcastPage(1);
      setSpeakerPage(1);
      setNominationPage(1);
      setHasMorePodcasts(false);
      setHasMoreSpeakers(false);
      setHasMoreNominations(false);
      setLoadingMore(null);
    }
  }, [isOpen, initialQuery]);

  // Lock body scroll when overlay is open
  useEffect(() => {
    if (isOpen) {
      // Get scrollbar width to prevent layout shift
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      
      // Save original styles
      const originalOverflow = document.body.style.overflow;
      const originalPaddingRight = document.body.style.paddingRight;
      
      // Prevent scrolling
      document.body.style.overflow = "hidden";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      
      // Also lock the html element
      document.documentElement.style.overflow = "hidden";
      
      // Restore on cleanup
      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.paddingRight = originalPaddingRight;
        document.documentElement.style.overflow = "";
      };
    }
  }, [isOpen]);

  // Reset selected index when switching between recent searches and results
  useEffect(() => {
    setSelectedIndex(-1);
  }, [query]);

  // Scroll selected item into view
  useEffect(() => {
    if (selectedIndex >= 0 && selectedItemRef.current) {
      selectedItemRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [selectedIndex]);

  // Quick actions
  const quickActions = useMemo(() => {
    const username = userInfo?.username || userInfo?.x_handle?.replace("@", "");
    return [
      {
        label: "Vote for a guest",
        href: "#",
        icon: Wand2,
        action: "engage",
      },
      {
        label: "Explore speakers",
        href: "/speakers",
        icon: Users,
        action: "navigate",
      },
      {
        label: userSignedIn && username ? "View my profile" : "Log in",
        href: userSignedIn && username ? `/${username}` : "#",
        icon: userSignedIn ? UserCircle : LogIn,
        action: userSignedIn && username ? "navigate" : "auth",
      },
    ] as const;
  }, [userSignedIn, userInfo]);

  const handleQuickAction = useCallback((action: typeof quickActions[number]) => {
    if (action.action === "auth") {
      setShowAuthDialog(true);
    } else if (action.action === "engage") {
      onClose();
      engage.open({
        intent: ENGAGE_INTENTS.START_CAMPAIGN,
        deferAuthUntilSubmit: true,
      });
    } else {
      onClose();
      router.push(action.href);
    }
  }, [onClose, router, engage]);

  const showResults = query.trim().length >= 2;

  // Handle keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }

      const showingRecentSearches = query.trim().length < 2 && recentSearches.length > 0;
      
      // Calculate max items based on what's visible
      let maxItems: number;
      if (showingRecentSearches) {
        maxItems = quickActions.length + recentSearches.length;
      } else if (showResults) {
        maxItems = allResults.length;
      } else {
        maxItems = quickActions.length;
      }

      // Only handle arrow keys and enter if we have items
      if (maxItems === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex(prev => (prev < maxItems - 1 ? prev + 1 : prev));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex(prev => (prev > 0 ? prev - 1 : -1));
      } else if (e.key === "Enter" && selectedIndex >= 0 && selectedIndex < maxItems) {
        e.preventDefault();
        
        if (showingRecentSearches && selectedIndex < recentSearches.length) {
          // Selected item is a recent search
          const selectedSearch = recentSearches[selectedIndex];
          setQuery(selectedSearch);
          setSelectedIndex(-1);
        } else if (showingRecentSearches && selectedIndex >= recentSearches.length) {
          // Selected item is a quick action (after recent searches)
          const quickActionIndex = selectedIndex - recentSearches.length;
          const action = quickActions[quickActionIndex];
          handleQuickAction(action);
        } else if (!showResults && selectedIndex < quickActions.length) {
          // Selected item is a quick action (no recent searches, only quick actions)
          const action = quickActions[selectedIndex];
          handleQuickAction(action);
        } else if (showResults && selectedIndex >= 0 && selectedIndex < allResults.length) {
          // Navigate to the selected result
          const selected = allResults[selectedIndex];
          
          if (selected.type === "podcast") {
            const podcast = selected.item as Podcast;
            onClose();
            router.push(`/podcasts/${podcast.slug}`);
          } else if (selected.type === "speaker") {
            const speaker = selected.item as Profile;
            // Slug fallback keeps X-less speakers navigable (they have no handle).
            const username =
              speaker.username || speaker.x_handle?.replace("@", "") || speaker.slug;
            if (username) {
              onClose();
              router.push(profileUrl(username));
            }
          } else {
            const nomination = selected.item as SearchNominationResult;
            onClose();
            router.push(nomination.href);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, allResults, selectedIndex, router, query, recentSearches, quickActions, showResults, handleQuickAction]);

  // Instant navigation handlers for blazing fast navigation
  const handlePodcastClick = (e: React.MouseEvent, slug: string) => {
    e.preventDefault();
    onClose();
    router.push(`/podcasts/${slug}`);
  };

  const handleSpeakerClick = (e: React.MouseEvent, username: string) => {
    e.preventDefault();
    onClose();
    router.push(`/${username}`);
  };

  // Prefetch on hover for instant navigation (memoized for performance)
  const handlePodcastHover = useCallback((slug: string) => {
    router.prefetch(`/podcasts/${slug}`);
  }, [router]);

  const handleSpeakerHover = useCallback((username: string) => {
    router.prefetch(`/${username}`);
  }, [router]);

  const handleNominationClick = (e: React.MouseEvent, href: string) => {
    e.preventDefault();
    onClose();
    router.push(href);
  };

  const handleTileNavigate = (href: string) => {
    onClose();
    router.push(href);
  };

  const handleNominationHover = useCallback((href: string) => {
    router.prefetch(href);
  }, [router]);

  // ── Web-people section (shared by the results-grid and no-results branches) ──
  // The two branches are mutually exclusive, so mounting the self-gating section
  // in both is safe — and both mounts share the one TanStack query key keyed off
  // `debouncedWebQuery`, so there is no double-fetch. Zero local hits (the
  // no-results branch) is the primary case: a person not on dLogos at all.
  // Declared here (above the early return) so the hook order stays stable.
  const webSearchFlagOn = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";
  // Relevance gate, not a count gate — see lib/people-search/webPeopleGate.ts.
  const webEnabled =
    !isSearching &&
    debouncedWebQuery.trim().length >= 4 &&
    !hasCloseLocalMatch(debouncedWebQuery, speakers.map(localResultMatchText));
  const handleWebPersonResolved = useCallback(
    (identity: UserIdentity) => {
      onClose();
      engage.open({
        intent: ENGAGE_INTENTS.START_CAMPAIGN,
        deferAuthUntilSubmit: true,
        initialSpeaker: identity,
      });
    },
    [onClose, engage]
  );

  // Podcast Favorite Button Component
  const PodcastFavoriteButton = ({ podcast }: { podcast: Podcast }) => {
    const { isFavorited, isLoading, toggleFavorite } = usePodcastFavorite(podcast.id);

    const handleFavoriteClick = useCallback(
      (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        if (!userSignedIn || !userInfo) {
          setShowAuthDialog(true);
          return;
        }

        toggleFavorite(podcast.name || "Untitled Podcast");
      },
      [userSignedIn, userInfo, toggleFavorite, podcast.name]
    );

    return (
      <FavoriteButton
        handleClick={handleFavoriteClick}
        isLoading={isLoading}
        isFavorited={isFavorited}
      />
    );
  };

  // Speaker Favorite Button Component
  const SpeakerFavoriteButton = ({ speaker }: { speaker: Profile }) => {
    const { isFavorited, isLoading, toggleFavorite } = useKOLFavorite(
      speaker.slug || speaker.x_handle || ""
    );

    const handleFavoriteClick = useCallback(
      (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        if (!userSignedIn || !userInfo) {
          setShowAuthDialog(true);
          return;
        }

        // Pass speaker data for optimistic update in sidebar
        toggleFavorite(undefined, speaker);
      },
      [userSignedIn, userInfo, toggleFavorite, speaker]
    );

    return (
      <FavoriteButton
        handleClick={handleFavoriteClick}
        isLoading={isLoading}
        isFavorited={isFavorited}
      />
    );
  };

  if (!isOpen) return null;

  // Nominations lead, matching the results order below (see filteredResults):
  // a nomination is the thing a fan can act on, and the tab row was reading
  // as if it were the afterthought of the three.
  const tabs = [
    { id: "all", label: "All" },
    { id: "nominations", label: "Nominations", icon: Wand2 },
    { id: "podcasts", label: "Podcasts", icon: Mic },
    { id: "speakers", label: "Speakers", icon: Users },
  ] as const;

  const hasResults = showResults && (
    filteredResults.podcasts.length > 0 ||
    filteredResults.speakers.length > 0 ||
    filteredResults.nominations.length > 0
  );
  const noResults = showResults && !isSearching && !hasResults && !searchError;

  return (
    <TooltipProvider delayDuration={0}>
      <div className="fixed inset-0 z-50">
        {/* Backdrop */}
        <div 
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />

      {/* Modal */}
      <div className="relative flex items-start justify-center pt-20">
        <div className="w-full max-w-2xl mx-4 bg-white dark:bg-[#181818] rounded-xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200 border border-gray-200 dark:border-[#251d3a]">
          {/* Search Input */}
          <div className="p-4 border-b border-gray-200 dark:border-[#251d3a]">
            <div className="flex items-center gap-3">
              <Search className="w-5 h-5 text-gray-500 dark:text-[#7e7287]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search podcasts, speakers, nominations..."
                className="flex-1 bg-transparent text-gray-700 dark:text-[#a89dba] placeholder:text-gray-500 dark:placeholder:text-[#7e7287] focus:outline-none"
              />
              <button
                onClick={onClose}
                className="p-1 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-md transition-colors"
                aria-label="Close search"
              >
                <X className="w-5 h-5 text-gray-500 dark:text-[#7e7287]" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1 p-2 border-b border-gray-200 dark:border-[#251d3a]">
            {tabs.map((tab) => {
              const Icon = "icon" in tab ? tab.icon : undefined;
              const isActive = activeTab === tab.id;
              
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`
                    flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors text-sm font-medium
                    ${isActive 
                      ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]" 
                      : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba]"
                    }
                  `}
                >
                  {Icon && <Icon className="w-4 h-4" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Results */}
          <div className="max-h-[60vh] overflow-y-auto custom-scrollbar">
            {!showResults ? (
              <div className="p-2">
                <EmptyStateRow label="Trending nominations" icon={Wand2} tiles={emptyState.nominations} round onNavigate={handleTileNavigate} />
                <EmptyStateRow label="Hot speakers" icon={Users} tiles={emptyState.speakers} round onNavigate={handleTileNavigate} />
                <EmptyStateRow label="Rising podcasts" icon={Mic} tiles={emptyState.podcasts} round={false} onNavigate={handleTileNavigate} />

                {/* Recent Searches - Always shown */}
                <div className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    Recent Searches
                  </h3>
                  <button
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        localStorage.removeItem(RECENT_SEARCHES_KEY);
                        setRecentSearches([]);
                      }
                    }}
                    className="text-xs text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] transition-colors"
                  >
                    Clear
                  </button>
                </div>
                {recentSearches.length > 0 && (
                  <div className="space-y-1">
                    {recentSearches.map((search, idx) => {
                      const recentSearchIndex = idx;
                      const isSelected = selectedIndex === recentSearchIndex;
                      return (
                      <button
                        key={idx}
                        ref={isSelected ? (selectedItemRef as any) : null}
                        onClick={() => {
                          setQuery(search);
                          setSelectedIndex(-1);
                        }}
                        onMouseEnter={() => setSelectedIndex(recentSearchIndex)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-left ${
                          isSelected 
                            ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                            : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                        }`}
                      >
                        <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1">
                          {search}
                        </span>
                      </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Actions - Below Recent Searches */}
                <div className="mt-4 pt-4 border-t border-gray-200 dark:border-[#251d3a]">
                  <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2 flex items-center gap-2">
                    <Zap className="w-4 h-4" />
                    Quick Actions
                  </h3>
                  <div className="space-y-1">
                    {quickActions.map((action, idx) => {
                      const Icon = action.icon;
                      const quickActionIndex = recentSearches.length + idx;
                      const isSelected = selectedIndex === quickActionIndex;
                      
                      return action.action === "navigate" ? (
                        <Link
                          key={action.label}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          href={action.href}
                          onClick={(e) => {
                            e.preventDefault();
                            handleQuickAction(action);
                          }}
                          prefetch={true}
                          onMouseEnter={() => setSelectedIndex(quickActionIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative ${
                            isSelected 
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-gray-400 dark:text-[#635a6e] flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1">
                            {action.label}
                          </span>
                        </Link>
                      ) : (
                        <button
                          key={action.label}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          onClick={() => handleQuickAction(action)}
                          onMouseEnter={() => setSelectedIndex(quickActionIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-left ${
                            isSelected 
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-gray-400 dark:text-[#635a6e] flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1">
                            {action.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : isSearching ? (
              <div className="p-8 text-center text-gray-500 dark:text-[#7e7287]">
                Searching...
              </div>
            ) : searchError ? (
              <div className="p-8 text-center text-red-500 dark:text-red-400">
                {searchError}
              </div>
            ) : noResults ? (
              <div className="p-2">
                {/* Keep the empty-state copy so the user still sees "No results
                    found." Zero local hits is the strongest case for the web
                    section (a person not on dLogos at all) — it self-gates, so
                    it renders nothing unless enabled/cached. No top border: it
                    sits directly under the copy, mirroring the engage picker. */}
                <div className="p-6 text-center text-gray-500 dark:text-[#7e7287]">
                  No results found for &quot;{query}&quot;
                </div>
                {webSearchFlagOn && (
                  <WebPeopleResults
                    query={debouncedWebQuery}
                    enabled={webEnabled}
                    surface="search_overlay"
                    onResolved={handleWebPersonResolved}
                  />
                )}
              </div>
            ) : (
              <div className="p-2">
                {/* Nominations — listed first as the most actionable signal */}
                {filteredResults.nominations.length > 0 && (
                  <div className="mb-4">
                    {activeTab === "all" && (
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2">
                        Nominations
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.nominations.map((nomination, idx) => {
                        const isSelected = selectedIndex === idx;
                        const signatureLabel = nomination.signatures_count === 1 ? "1 signature" : `${nomination.signatures_count} signatures`;

                        return (
                          <Link
                            key={nomination.id}
                            ref={isSelected ? (selectedItemRef as any) : null}
                            href={nomination.href}
                            onClick={(e) => handleNominationClick(e, nomination.href)}
                            onMouseEnter={() => {
                              handleNominationHover(nomination.href);
                              setSelectedIndex(idx);
                            }}
                            prefetch={false}
                            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative ${
                              isSelected
                                ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]"
                                : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                            }`}
                          >
                            <Image
                              src={nomination.podcast_image_url || nomination.speaker_image_url || "/defaultProfile.jpg"}
                              alt={nomination.title}
                              width={40}
                              height={40}
                              sizes="40px"
                              className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                              onError={(e) => {
                                e.currentTarget.onerror = null;
                                e.currentTarget.src = "/defaultProfile.jpg";
                              }}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] truncate">
                                {nomination.title}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
                                {[signatureLabel, nomination.x_handle, nomination.podcast_name]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-[#7e7287] flex-shrink-0">
                              <Wand2 className="w-4 h-4" />
                              <span>{nomination.signatures_count}</span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                    {/* Load More Nominations */}
                    {hasMoreNominations && (activeTab === "all" || activeTab === "nominations") && (
                      <button
                        onClick={loadMoreNominations}
                        disabled={loadingMore === "nominations"}
                        className="w-full mt-2 px-3 py-2 text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
                      >
                        {loadingMore === "nominations" ? "Loading..." : "Load more nominations"}
                      </button>
                    )}
                  </div>
                )}

                {/* Podcasts */}
                {filteredResults.podcasts.length > 0 && (
                  <div className="mb-4">
                    {activeTab === "all" && (
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2">
                        Podcasts
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.podcasts.map((podcast, idx) => {
                        const podcastIndex = filteredResults.nominations.length + idx;
                        const isSelected = selectedIndex === podcastIndex;
                        return (
                        <Link
                          key={podcast.id}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          href={`/podcasts/${podcast.slug}`}
                          onClick={(e) => handlePodcastClick(e, podcast.slug)}
                          onMouseEnter={() => {
                            handlePodcastHover(podcast.slug);
                            setSelectedIndex(podcastIndex);
                          }}
                          prefetch={false}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative ${
                            isSelected
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]"
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Image
                            src={podcast.image_url || "/images/podcast_banner.png"}
                            alt={podcast.name || "Podcast"}
                            width={40}
                            height={40}
                            sizes="40px"
                            className="w-10 h-10 rounded-lg object-cover flex-shrink-0"
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = "/images/podcast_banner.png";
                            }}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] truncate">
                              {podcast.name || "Untitled Podcast"}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
                              {stripHtml(podcast.description)}
                            </p>
                          </div>
                          <div className="flex-shrink-0">
                            <PodcastFavoriteButton podcast={podcast} />
                          </div>
                        </Link>
                        );
                      })}
                    </div>
                    {/* Load More Podcasts */}
                    {hasMorePodcasts && (activeTab === "all" || activeTab === "podcasts") && (
                      <button
                        onClick={loadMorePodcasts}
                        disabled={loadingMore === "podcasts"}
                        className="w-full mt-2 px-3 py-2 text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
                      >
                        {loadingMore === "podcasts" ? "Loading..." : "Load more podcasts"}
                      </button>
                    )}
                  </div>
                )}

                {/* Speakers */}
                {filteredResults.speakers.length > 0 && (
                  <div>
                    {activeTab === "all" && (
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider px-3 py-2">
                        Speakers
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.speakers.map((speaker, idx) => {
                        // Slug fallback: X-less speakers (no username, no handle) must
                        // still render — dropping the row made a saved nominee look unsaved.
                        const username =
                          speaker.username || speaker.x_handle?.replace("@", "") || speaker.slug;
                        const speakerIndex = filteredResults.nominations.length + filteredResults.podcasts.length + idx;
                        const isSelected = selectedIndex === speakerIndex;
                        return username ? (
                          <Link
                            key={speaker.id}
                            ref={isSelected ? (selectedItemRef as any) : null}
                            href={profileUrl(username)}
                            onClick={(e) => handleSpeakerClick(e, username)}
                            onMouseEnter={() => {
                              handleSpeakerHover(username);
                              setSelectedIndex(speakerIndex);
                            }}
                            prefetch={false}
                            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors relative ${
                              isSelected
                                ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]"
                                : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                            }`}
                          >
                            <SearchSpeakerAvatar
                              src={speaker.image_url}
                              name={`${speaker.first_name ?? ""} ${speaker.last_name ?? ""}`.trim() || speaker.x_handle || "?"}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba]">
                                {speaker.first_name} {speaker.last_name}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate">
                                {speaker.x_handle || speaker.bio}
                              </p>
                            </div>
                            <div className="flex-shrink-0">
                              <SpeakerFavoriteButton speaker={speaker} />
                            </div>
                          </Link>
                        ) : null;
                      })}
                    </div>
                    {/* Load More Speakers */}
                    {hasMoreSpeakers && (activeTab === "all" || activeTab === "speakers") && (
                      <button
                        onClick={loadMoreSpeakers}
                        disabled={loadingMore === "speakers"}
                        className="w-full mt-2 px-3 py-2 text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
                      >
                        {loadingMore === "speakers" ? "Loading..." : "Load more speakers"}
                      </button>
                    )}
                  </div>
                )}

                {/* From the web — the ONE shared people-discovery section.
                    Self-gates (renders nothing when disabled / no data / on
                    error). Fires only when the flag is on, the local search has
                    settled with <3 speaker hits, and the ≥4-char query has been
                    idle for 1.2s. Resolving a web result closes the overlay and
                    opens the engage modal prefilled with that person. */}
                {webSearchFlagOn && (
                  <div className={hasResults ? "mt-4 pt-4 border-t border-gray-200 dark:border-[#251d3a]" : ""}>
                    <WebPeopleResults
                      query={debouncedWebQuery}
                      enabled={webEnabled}
                      surface="search_overlay"
                      onResolved={handleWebPersonResolved}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Keyboard Shortcuts Hint */}
          <div className="border-t border-gray-200 dark:border-[#251d3a] px-4 py-3 bg-gray-50 dark:bg-[#0e0b16]">
            <div className="flex items-center justify-center gap-6 text-xs text-gray-500 dark:text-[#7e7287]">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1">
                  <kbd className="px-2 py-1 bg-white dark:bg-[#251d3a] border border-gray-300 dark:border-[#3a3152] rounded text-xs font-medium">
                    <ArrowUp className="w-3 h-3" />
                  </kbd>
                  <kbd className="px-2 py-1 bg-white dark:bg-[#251d3a] border border-gray-300 dark:border-[#3a3152] rounded text-xs font-medium">
                    <ArrowDown className="w-3 h-3" />
                  </kbd>
                </div>
                <span>to navigate</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="px-2 py-1 bg-white dark:bg-[#251d3a] border border-gray-300 dark:border-[#3a3152] rounded text-xs font-medium flex items-center">
                  <CornerDownLeft className="w-3 h-3" />
                </kbd>
                <span>to select</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="px-2 py-1 bg-white dark:bg-[#251d3a] border border-gray-300 dark:border-[#3a3152] rounded text-xs font-medium">
                  <X className="w-3 h-3" />
                </kbd>
                <span>to close</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Authentication Dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={(result) => {
          setShowAuthDialog(false);
          if (result) {
            toast({
              title: "Welcome!",
              description: "You can now save favorites and participate in the community.",
            });
          }
        }}
        allowEditEmail={true}
        title="Log in to save favorites"
        description="Create an account to personalize your experience and save your favorite podcasts and speakers."
      />
      {engage.modal}
    </div>
    </TooltipProvider>
  );
}
