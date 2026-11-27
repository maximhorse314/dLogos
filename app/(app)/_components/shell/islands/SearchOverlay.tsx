"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Search, X, Mic, Users, ArrowUp, ArrowDown, CornerDownLeft, Clock, UserCircle, LogIn, Zap, Wand2, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { Podcast } from "@/interfaces/podcast";
import { Profile, UserIdentity } from "@/interfaces/petition";
import { ApiResponse } from "@/types/api";
import { stripHtml } from "@/utils/stripHtml";
import { initialsFromName } from "@/utils/utils";
import { PodcastCornerBadge } from "@/app/_shared/primitives/PodcastCornerBadge";
import { speakerTarget, useSearchEmptyState, type SearchEmptyTile, type Target } from "./searchEmptyState";
import { useAuthState } from "@/hooks/useAuthState";
import { usePodcastFavorite, useSpeakerFavorite } from "@/app/_shared/favorites/hooks";
import { FavoriteButton } from "@/app/_shared/primitives/FavoriteButton";
import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import { linkKind } from "@/app/_shared/lib/routes";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { FlowLinkHere } from "@/app/_shared/islands/FlowLinkHere";
import { WebPeopleResults } from "@/app/_shared/search/WebPeopleResults";
import { hasCloseLocalMatch, localResultMatchText } from "@/lib/people-search/webPeopleGate";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/use-toast";
import Image from "next/image";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";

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
  // The image that failed: a new `src` gets its own try.
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  if (!src || brokenSrc === src) {
    return (
      <div className="person-initials w-10 h-10 max-md:w-12 max-md:h-12 rounded-full flex items-center justify-center flex-shrink-0">
        <span className="text-xs font-bold">{initialsFromName(name)}</span>
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={name}
      width={48}
      height={48}
      sizes="48px"
      className="w-10 h-10 max-md:w-12 max-md:h-12 rounded-full object-cover flex-shrink-0"
      onError={() => setBrokenSrc(src)}
    />
  );
}

const hrefOf = (target: Target) => (target.hard ? target.href : target.href);

// One compact "what's hot" row of the empty state. Tiles are mouse/tap only:
// they stay out of the arrow-key index so Recent Searches / Quick Actions
// keyboard navigation is untouched. Hides itself when there is nothing to show.
// On a phone the row is a list instead: one tile per line, with what it is
// (`kind`) under the name and a chevron, as a native search screen lists them.
function EmptyStateRow({
  label,
  icon: Icon,
  tiles,
  round,
  kind,
  onFollow,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tiles: SearchEmptyTile[];
  round: boolean;
  kind: (tile: SearchEmptyTile) => string;
  onFollow: (e: React.MouseEvent, target: Target) => void;
}) {
  if (tiles.length === 0) return null;
  return (
    <div className="mb-2">
      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] px-3 py-2 flex items-center gap-2">
        <Icon className="w-4 h-4" />
        {label}
      </h3>
      <div className="flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:flex-col max-md:gap-0 max-md:overflow-visible">
        {tiles.map((tile) => (
          <a
            key={tile.key}
            href={hrefOf(tile.target)}
            title={tile.title}
            onClick={(e) => onFollow(e, tile.target)}
            className="w-[72px] flex-shrink-0 flex flex-col items-center gap-1 px-1 py-2 rounded-lg transition-colors hover:bg-gray-100 dark:hover:bg-[#251d3a] max-md:w-full max-md:flex-row max-md:gap-3 max-md:px-2 max-md:py-2.5"
          >
            {round ? (
              <div className="relative flex-shrink-0">
                <SearchSpeakerAvatar src={tile.image} name={tile.name} />
                {/* Same podcast badge the sidebar favorites put on a nomination. */}
                {(tile.badgeImage || tile.badgeName) && <PodcastCornerBadge src={tile.badgeImage} name={tile.badgeName} size="md" />}
              </div>
            ) : (
              <ShowArtwork name={tile.name} src={tile.image} alt="" width={40} frameClassName="h-10 w-10 max-md:h-12 max-md:w-12" />
            )}
            <span className="w-full min-w-0 max-md:flex-1">
              <span className="block text-xs text-center text-gray-700 dark:text-[#a89dba] truncate max-md:text-left max-md:text-base max-md:font-semibold max-md:text-gray-900 max-md:dark:text-white">
                {tile.name}
              </span>
              <span className="hidden truncate text-sm text-gray-500 dark:text-[#b9b0c9] max-md:block">{kind(tile)}</span>
            </span>
            <ChevronRight className="hidden h-5 w-5 flex-shrink-0 text-gray-400 dark:text-[#7e7287] max-md:block" aria-hidden />
          </a>
        ))}
      </div>
    </div>
  );
}

/** A podcast row's star. Signed out, it opens sign-in instead. */
function PodcastFavoriteButton({ podcast, onSignIn }: { podcast: Podcast; onSignIn: () => void }) {
  const { userSignedIn, userInfo } = useAuthState();
  const { isFavorited, isPending, toggleFavorite } = usePodcastFavorite(podcast.id);
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!userSignedIn || !userInfo) return onSignIn();
    toggleFavorite(podcast.name || "Untitled Podcast");
  };
  return <FavoriteButton handleClick={handleClick} isLoading={isPending} isFavorited={isFavorited} />;
}

/** A speaker row's star. Signed out, it opens sign-in instead. */
function SpeakerFavoriteButton({ speaker, onSignIn }: { speaker: Profile; onSignIn: () => void }) {
  const { userSignedIn, userInfo } = useAuthState();
  const { isFavorited, isLoading, toggleFavorite } = useSpeakerFavorite(speaker.slug || speaker.x_handle || "");
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!userSignedIn || !userInfo) return onSignIn();
    toggleFavorite();
  };
  return <FavoriteButton handleClick={handleClick} isLoading={isLoading} isFavorited={isFavorited} />;
}

/**
 * ⌘K search on the App Router: production's `components/SearchOverlay`, copied and
 * converted (app-router-migration.md §2c). Same markup, queries and keyboard
 * model. What changed is where things go: a result opens its App Router page when
 * there is one (`lib/routes`) and hard-navigates to the Pages route when not;
 * "Vote for a guest" and a web result open the App Router nominate flow instead of
 * the Pages engage modal; sign-in is `SignInDialog`. No prefetching from the
 * chrome, by design.
 */
export function SearchOverlay({ isOpen, onClose, initialQuery = "" }: SearchOverlayProps) {
  const router = useRouter();
  const emptyState = useSearchEmptyState(isOpen);
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<"all" | "podcasts" | "speakers" | "nominations">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  
  // Auth state
  const { userSignedIn, userInfo } = useAuthState();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const openSignIn = useCallback(() => setShowAuthDialog(true), []);
  
  // Search state
  const [podcasts, setPodcasts] = useState<Podcast[]>([]);
  const [speakers, setSpeakers] = useState<Profile[]>([]);
  const [nominations, setNominations] = useState<SearchNominationResult[]>([]);
  // Show "Searching..." from the first render of a query ≥ 2 chars so the
  // "No results" empty state doesn't flash during the 300ms debounce.
  const [isSearching, setIsSearching] = useState(() => initialQuery.trim().length >= 2);
  const [searchError, setSearchError] = useState<string | null>(null);
  // The search in flight (never rendered), so a newer one or closing can cancel it.
  const abortControllerRef = useRef<AbortController | null>(null);

  // Pagination state
  const [podcastPage, setPodcastPage] = useState(1);
  const [speakerPage, setSpeakerPage] = useState(1);
  const [nominationPage, setNominationPage] = useState(1);
  const [hasMorePodcasts, setHasMorePodcasts] = useState(false);
  const [hasMoreSpeakers, setHasMoreSpeakers] = useState(false);
  const [hasMoreNominations, setHasMoreNominations] = useState(false);
  const [loadingMore, setLoadingMore] = useState<"podcasts" | "speakers" | "nominations" | null>(null);
  
  // Recent searches state (the overlay only ever renders in the browser)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => (isOpen ? getRecentSearches() : []));
  
  // Keyboard navigation state
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  // Opening starts from `initialQuery` with fresh recent searches; closing drops the results.
  const [openedWith, setOpenedWith] = useState({ isOpen, initialQuery });
  if (openedWith.isOpen !== isOpen || openedWith.initialQuery !== initialQuery) {
    setOpenedWith({ isOpen, initialQuery });
    if (isOpen) {
      setQuery(initialQuery);
      setRecentSearches(getRecentSearches());
    } else {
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
  }

  // A new query: show "Searching..." at once (≥ 2 chars) and drop the keyboard
  // selection (it pointed into the recent searches or the previous results).
  const [searchedQuery, setSearchedQuery] = useState(query);
  if (searchedQuery !== query) {
    setSearchedQuery(query);
    if (query.trim().length >= 2) setIsSearching(true);
    setSelectedIndex(-1);
  }
  const resultsRef = useRef<HTMLDivElement>(null);
  const selectedItemRef = useRef<HTMLElement>(null);

  /** Close, then open a target: its App Router page (soft), or the Pages route (hard). */
  const go = useCallback(
    (target: Target) => {
      onClose();
      if (!target.hard && linkKind(target.href) === "soft") router.push(target.href);
      else window.location.assign(target.href);
    },
    [onClose, router],
  );

  /** The nominate flow (on a guest, when there is one), returning here when it closes. */
  const openFlow = useCallback(
    (guest?: string | null) => {
      onClose();
      router.push(nominateFlowHref({ guest, returnTo: window.location.pathname + window.location.search }));
    },
    [onClose, router],
  );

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

  const handleSearch = async (searchQuery: string) => {
    // Cancel previous request if it exists
    abortControllerRef.current?.abort();

    // Create new abort controller for this request
    const newAbortController = new AbortController();
    abortControllerRef.current = newAbortController;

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
      abortControllerRef.current = null;
    }
  };

  // Debounced search effect
  useEffect(() => {
    const trimmedQuery = query.trim();

    const delayDebounceFn = setTimeout(() => {
      // Only search if query has at least 2 characters
      if (trimmedQuery.length >= 2) {
        handleSearch(trimmedQuery);
      } else {
        // Cancel any pending requests when query becomes too short
        abortControllerRef.current?.abort();
        abortControllerRef.current = null;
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

  // Focus the input on open; cancel the search in flight on close (the state resets above).
  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    } else {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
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
      // Enter on the row: the row's own link, so the tap and the key navigate alike.
      if (selectedItemRef.current) selectedItemRef.current.click();
      else openFlow();
    } else {
      go({ href: action.href });
    }
  }, [go, openFlow]);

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
            go({ href: `/podcasts/${podcast.slug}` });
          } else if (selected.type === "speaker") {
            const target = speakerTarget(selected.item as Profile);
            if (target) go(target);
          } else {
            const nomination = selected.item as SearchNominationResult;
            go({ href: nomination.href });
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, allResults, selectedIndex, go, query, recentSearches, quickActions, showResults, handleQuickAction]);

  /** A row's click: the anchor keeps its real href (a new tab still works); a plain click navigates here. */
  const follow = (e: React.MouseEvent, target: Target) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go(target);
  };

  // ── Web-people section (shared by the results-grid and no-results branches) ──
  // The two branches are mutually exclusive, so mounting the self-gating section
  // in both is safe — and both mounts share the one kept answer (and search in
  // flight) keyed off `debouncedWebQuery`, so there is no double-fetch. Zero local hits (the
  // no-results branch) is the primary case: a person not on dLogos at all.
  // Declared here (above the early return) so the hook order stays stable.
  const webSearchFlagOn = process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED === "true";
  // Relevance gate, not a count gate — see lib/people-search/webPeopleGate.ts.
  const webEnabled =
    !isSearching &&
    debouncedWebQuery.trim().length >= 4 &&
    !hasCloseLocalMatch(debouncedWebQuery, speakers.map(localResultMatchText));
  const handleWebPersonResolved = useCallback(
    (identity: UserIdentity) => openFlow(identity.slug ?? null),
    [openFlow]
  );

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
      <div className="relative flex items-start justify-center pt-20 max-md:h-full max-md:pt-0">
        <div className="w-full max-w-2xl mx-4 bg-white dark:bg-[#181818] rounded-xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200 border border-gray-200 dark:border-[#251d3a] max-md:mx-0 max-md:flex max-md:h-[100dvh] max-md:max-w-none max-md:flex-col max-md:rounded-none max-md:border-0 max-md:dark:bg-[#0e0b16]">
          {/* Search Input */}
          <div className="p-4 border-b border-gray-200 dark:border-[#251d3a] max-md:border-b-0 max-md:px-4 max-md:pb-1 max-md:pt-[max(12px,env(safe-area-inset-top))]">
            <div className="flex items-center gap-3 max-md:h-12 max-md:rounded-full max-md:bg-gray-100 max-md:px-4 max-md:dark:bg-[#1f1a2b]">
              <Search className="w-5 h-5 text-gray-500 dark:text-[#7e7287]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search podcasts, speakers, nominations..."
                className="flex-1 min-w-0 bg-transparent text-gray-700 dark:text-[#a89dba] placeholder:text-gray-500 dark:placeholder:text-[#7e7287] focus:outline-none max-md:text-[17px] max-md:text-gray-900 max-md:dark:text-white"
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
          <div className="flex items-center gap-1 p-2 border-b border-gray-200 dark:border-[#251d3a] max-md:gap-2 max-md:overflow-x-auto max-md:px-4 max-md:py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => {
              const Icon = "icon" in tab ? tab.icon : undefined;
              const isActive = activeTab === tab.id;
              
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`
                    flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors text-sm font-medium flex-shrink-0 whitespace-nowrap max-md:rounded-full max-md:px-4 max-md:py-2 max-md:text-[15px]
                    ${isActive 
                      ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] max-md:bg-[#826bff] max-md:text-white max-md:dark:bg-[#826bff] max-md:dark:text-white" 
                      : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba] max-md:bg-gray-100 max-md:text-gray-700 max-md:dark:bg-[#1f1a2b] max-md:dark:text-[#d6cfe3]"
                    }
                  `}
                >
                  {Icon && <Icon className="w-4 h-4 max-md:hidden" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Results */}
          <div className="h-[min(60vh,34rem)] overflow-y-auto custom-scrollbar max-md:h-auto max-md:min-h-0 max-md:flex-1 max-md:overscroll-contain max-md:pb-[var(--tab-bar-h,env(safe-area-inset-bottom))]">
            {!showResults ? (
              <div className="p-2">
                <EmptyStateRow label="Trending nominations" icon={Wand2} tiles={emptyState.nominations} round kind={(t) => (t.badgeName ? `on ${t.badgeName}` : "Nomination")} onFollow={follow} />
                <EmptyStateRow label="Hot speakers" icon={Users} tiles={emptyState.speakers} round kind={() => "Speaker"} onFollow={follow} />
                <EmptyStateRow label="Rising podcasts" icon={Mic} tiles={emptyState.podcasts} round={false} kind={() => "Podcast"} onFollow={follow} />

                {/* Recent Searches - Always shown */}
                <div className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] flex items-center gap-2">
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
                        className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors text-left ${
                          isSelected 
                            ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                            : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                        }`}
                      >
                        <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1 max-md:text-base max-md:text-gray-900 max-md:dark:text-white">
                          {search}
                        </span>
                      </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Actions - Below Recent Searches */}
                <div className="mt-4 pt-4 border-t border-gray-200 dark:border-[#251d3a]">
                  <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] px-3 py-2 flex items-center gap-2">
                    <Zap className="w-4 h-4" />
                    Quick Actions
                  </h3>
                  <div className="space-y-1">
                    {quickActions.map((action, idx) => {
                      const Icon = action.icon;
                      const quickActionIndex = recentSearches.length + idx;
                      const isSelected = selectedIndex === quickActionIndex;
                      
                      return action.action === "navigate" ? (
                        <a
                          key={action.label}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          href={action.href}
                          onClick={(e) => follow(e, { href: action.href })}
                          onMouseEnter={() => setSelectedIndex(quickActionIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors relative ${
                            isSelected 
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-gray-400 dark:text-[#635a6e] flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1 max-md:text-base max-md:text-gray-900 max-md:dark:text-white">
                            {action.label}
                          </span>
                        </a>
                      ) : action.action === "engage" ? (
                        // The nominate flow, back to this page: a soft link (the shell's pending bar), closing the overlay as it goes.
                        <FlowLinkHere
                          key={action.label}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          onClick={onClose}
                          onMouseEnter={() => setSelectedIndex(quickActionIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors relative ${
                            isSelected 
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-gray-400 dark:text-[#635a6e] flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1 max-md:text-base max-md:text-gray-900 max-md:dark:text-white">
                            {action.label}
                          </span>
                        </FlowLinkHere>
                      ) : (
                        <button
                          key={action.label}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          onClick={() => handleQuickAction(action)}
                          onMouseEnter={() => setSelectedIndex(quickActionIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors text-left ${
                            isSelected 
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]" 
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <Icon className="w-4 h-4 text-gray-400 dark:text-[#635a6e] flex-shrink-0" />
                          <span className="text-sm text-gray-700 dark:text-[#a89dba] flex-1 max-md:text-base max-md:text-gray-900 max-md:dark:text-white">
                            {action.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : isSearching ? (
              <div className="p-2 space-y-1" role="status" aria-label="Searching">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2">
                    <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-[#251d3a] animate-pulse flex-shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3 w-1/3 bg-gray-100 dark:bg-[#251d3a] rounded animate-pulse" />
                      <div className="h-2.5 w-2/3 bg-gray-100 dark:bg-[#251d3a] rounded animate-pulse" />
                    </div>
                  </div>
                ))}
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
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] px-3 py-2">
                        Nominations
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.nominations.map((nomination, idx) => {
                        const isSelected = selectedIndex === idx;
                        const signatureLabel = nomination.signatures_count === 1 ? "1 signature" : `${nomination.signatures_count} signatures`;

                        return (
                          <a
                            key={nomination.id}
                            ref={isSelected ? (selectedItemRef as any) : null}
                            href={nomination.href}
                            onClick={(e) => follow(e, { href: nomination.href })}
                            onMouseEnter={() => setSelectedIndex(idx)}
                            className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors relative ${
                              isSelected
                                ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]"
                                : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                            }`}
                          >
                            <ShowArtwork
                              name={nomination.podcast_name || nomination.title}
                              src={nomination.podcast_image_url}
                              alt=""
                              width={30}
                              frameClassName="h-10 w-10"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] max-md:text-base max-md:font-semibold max-md:text-gray-900 max-md:dark:text-white truncate">
                                {nomination.title}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate max-md:text-sm max-md:dark:text-[#b9b0c9]">
                                {[signatureLabel, nomination.x_handle, nomination.podcast_name]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-[#7e7287] flex-shrink-0">
                              <Wand2 className="w-4 h-4" />
                              <span>{nomination.signatures_count}</span>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                    {/* Load More Nominations */}
                    {hasMoreNominations && (activeTab === "all" || activeTab === "nominations") && (
                      <button
                        onClick={loadMoreNominations}
                        disabled={loadingMore === "nominations"}
                        className="w-full mt-2 px-3 py-2 max-md:py-3 text-sm max-md:text-[15px] text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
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
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] px-3 py-2">
                        Podcasts
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.podcasts.map((podcast, idx) => {
                        const podcastIndex = filteredResults.nominations.length + idx;
                        const isSelected = selectedIndex === podcastIndex;
                        return (
                        <a
                          key={podcast.id}
                          ref={isSelected ? (selectedItemRef as any) : null}
                          href={`/podcasts/${podcast.slug}`}
                          onClick={(e) => follow(e, { href: `/podcasts/${podcast.slug}` })}
                          onMouseEnter={() => setSelectedIndex(podcastIndex)}
                          className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors relative ${
                            isSelected
                              ? "bg-gray-200 dark:bg-[#251d3a] ring-2 ring-gray-300 dark:ring-[#3a3152]"
                              : "hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                        >
                          <ShowArtwork name={podcast.name} src={podcast.image_url} alt="" width={40} frameClassName="h-10 w-10 max-md:h-12 max-md:w-12" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] max-md:text-base max-md:font-semibold max-md:text-gray-900 max-md:dark:text-white truncate">
                              {podcast.name || "Untitled Podcast"}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate max-md:text-sm max-md:dark:text-[#b9b0c9]">
                              {stripHtml(podcast.description)}
                            </p>
                          </div>
                          <div className="flex-shrink-0">
                            <PodcastFavoriteButton podcast={podcast} onSignIn={openSignIn} />
                          </div>
                        </a>
                        );
                      })}
                    </div>
                    {/* Load More Podcasts */}
                    {hasMorePodcasts && (activeTab === "all" || activeTab === "podcasts") && (
                      <button
                        onClick={loadMorePodcasts}
                        disabled={loadingMore === "podcasts"}
                        className="w-full mt-2 px-3 py-2 max-md:py-3 text-sm max-md:text-[15px] text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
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
                      <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider max-md:text-[13px] max-md:dark:text-[#9a8fae] px-3 py-2">
                        Speakers
                      </h3>
                    )}
                    <div className="space-y-1">
                      {filteredResults.speakers.map((speaker, idx) => {
                        // Every speaker with a page renders, X-less ones included (a
                        // dropped row made a saved nominee look unsaved).
                        const target = speakerTarget(speaker);
                        const speakerIndex = filteredResults.nominations.length + filteredResults.podcasts.length + idx;
                        const isSelected = selectedIndex === speakerIndex;
                        return target ? (
                          <a
                            key={speaker.id}
                            ref={isSelected ? (selectedItemRef as any) : null}
                            href={hrefOf(target)}
                            onClick={(e) => follow(e, target)}
                            onMouseEnter={() => setSelectedIndex(speakerIndex)}
                            className={`w-full flex items-center gap-3 px-3 py-2 max-md:py-3 rounded-lg transition-colors relative ${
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
                              <p className="text-sm font-medium text-gray-700 dark:text-[#a89dba] max-md:text-base max-md:font-semibold max-md:text-gray-900 max-md:dark:text-white">
                                {speaker.first_name} {speaker.last_name}
                              </p>
                              <p className="text-xs text-gray-500 dark:text-[#7e7287] truncate max-md:text-sm max-md:dark:text-[#b9b0c9]">
                                {speaker.x_handle || speaker.bio}
                              </p>
                            </div>
                            <div className="flex-shrink-0">
                              <SpeakerFavoriteButton speaker={speaker} onSignIn={openSignIn} />
                            </div>
                          </a>
                        ) : null;
                      })}
                    </div>
                    {/* Load More Speakers */}
                    {hasMoreSpeakers && (activeTab === "all" || activeTab === "speakers") && (
                      <button
                        onClick={loadMoreSpeakers}
                        disabled={loadingMore === "speakers"}
                        className="w-full mt-2 px-3 py-2 max-md:py-3 text-sm max-md:text-[15px] text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors disabled:opacity-50"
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
                    opens the nominate flow on that person. */}
                {webSearchFlagOn && (
                  <div className={hasResults ? "mt-4 pt-4 border-t border-gray-200 dark:border-[#251d3a] empty:hidden" : ""}>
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
          <div className="border-t border-gray-200 dark:border-[#251d3a] px-4 py-3 bg-gray-50 dark:bg-[#0e0b16] max-md:hidden">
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

      {/* The refresh after sign-in swaps the chrome to signed-in. */}
      {showAuthDialog && (
        <SignInDialog
          title="Log in to save favorites"
          description="Create an account to personalize your experience and save your favorite podcasts and speakers."
          onClose={() => setShowAuthDialog(false)}
          onSignedIn={() => {
            setShowAuthDialog(false);
            toast({
              title: "Welcome!",
              description: "You can now save favorites and participate in the community.",
            });
            router.refresh();
          }}
        />
      )}
    </div>
    </TooltipProvider>
  );
}
