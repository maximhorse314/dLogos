import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Image from "next/image";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Avatar as SpeakerAvatar } from "@/components/ui/atoms/avatars/Avatar";
import { PodcastGradientBorder } from "@/components/v3";
import { Text } from "@/components/ui/atoms/typography/Text";
import {
  Search,
  Loader2,
  X,
  Shuffle,
  CheckCircle,
  Star,
} from "lucide-react";
import {
  cn,
  getHighResTwitterAvatar,
  generateDisplayName,
} from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import { useAuthState } from "@/hooks/useAuthState";
import { Podcast } from "@/interfaces/podcast";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { SWR_KEYS } from "@/utils/swrKeys";
import { motion, AnimatePresence } from "framer-motion";
import { useKOLFavorites } from "@/hooks/useKOLFavorites";
import { usePodcastFavorites } from "@/hooks/usePodcastFavorites";

// ============================================
// CONSTANTS
// ============================================

// Simple fetcher for API calls
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to fetch");
  return response.json();
};

// Mock data fallbacks
const MOCK_SPEAKERS = [
  { id: "1", first_name: "Elon", last_name: "Musk", x_handle: "@elonmusk", image_url: "https://pbs.twimg.com/profile_images/1845482317557014529/DGgHkJfA_400x400.jpg", votes_count: 1250 },
  { id: "2", first_name: "Joe", last_name: "Rogan", x_handle: "@joerogan", image_url: "https://pbs.twimg.com/profile_images/552307347851210752/vrXDcTFC_400x400.jpeg", votes_count: 980 },
  { id: "3", first_name: "Lex", last_name: "Fridman", x_handle: "@lexfridman", image_url: "https://pbs.twimg.com/profile_images/1693351273289752576/DYPBjJRb_400x400.jpg", votes_count: 875 },
  { id: "4", first_name: "Naval", last_name: "Ravikant", x_handle: "@naval", image_url: "https://pbs.twimg.com/profile_images/1256841238298292232/ycqwaMI2_400x400.jpg", votes_count: 720 },
  { id: "5", first_name: "Sam", last_name: "Altman", x_handle: "@sama", image_url: "https://pbs.twimg.com/profile_images/804990434455887872/BG0Xh7Oa_400x400.jpg", votes_count: 650 },
];

const MOCK_PODCASTS: Podcast[] = [
  { id: "p1", name: "The Joe Rogan Experience", slug: "joe-rogan-experience", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/ee/63/67/ee636740-0b37-8d50-7db6-3d20c667c88c/mza_8388745511071636895.jpg/626x626bb.jpg", votes_count: 2100 } as Podcast,
  { id: "p2", name: "Lex Fridman Podcast", slug: "lex-fridman-podcast", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/59/8a/42/598a4297-48e7-1bb8-a0e8-64febed7614f/mza_17622075793961083196.jpg/626x626bb.jpg", votes_count: 1850 } as Podcast,
  { id: "p3", name: "The Tim Ferriss Show", slug: "tim-ferriss-show", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/87/a4/b0/87a4b0e7-f5e2-bb56-6909-aba0cfe316f5/mza_8956188520374630043.jpg/626x626bb.jpg", votes_count: 1420 } as Podcast,
  { id: "p4", name: "Huberman Lab", slug: "huberman-lab", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/c9/c5/7d/c9c57dd2-ad65-7a46-7c62-2a3e0d6241e9/mza_18289350037771982498.jpg/626x626bb.jpg", votes_count: 1280 } as Podcast,
  { id: "p5", name: "All-In Podcast", slug: "all-in-podcast", image_url: "https://is1-ssl.mzstatic.com/image/thumb/Podcasts126/v4/26/6b/44/266b4431-0f4a-5213-2efe-0fcee52eaa7c/mza_10018073564770135498.jpg/626x626bb.jpg", votes_count: 1150 } as Podcast,
];

// Rotating search phrases for handle lookups
const HANDLE_SEARCH_PHRASES = [
  "Sliding into their DMs... just kidding, checking the database",
  "Summoning from the depths of the internet",
  "Asking around... someone's gotta know this person",
  "Running background checks (the legal kind)",
  "Consulting the oracle of social media",
  "Pinging the mothership for intel",
  "Dusting off the Rolodex... do people still say that?",
  "Hacking the mainframe... not really, just searching",
  "Deploying carrier pigeons to locate them",
  "Checking if they're famous enough for our database",
];

// ============================================
// TYPES
// ============================================
export interface VoteStepContentProps {
  selectedSpeaker: UserIdentity | null;
  selectedPodcast: Podcast | null;
  onSpeakerSelect: (speaker: UserIdentity) => void;
  onSpeakerClear: () => void;
  onPodcastSelect: (podcast: Podcast) => void;
  onPodcastClear: () => void;
  userInfo: { id?: string; image_url?: string; first_name?: string } | null;
  /** Rendered inside the AnimatePresence after selection panels (e.g. vote confirmation) */
  children?: React.ReactNode;
}

// ============================================
// COMPONENT
// ============================================
export function VoteStepContent({
  selectedSpeaker,
  selectedPodcast,
  onSpeakerSelect,
  onSpeakerClear,
  onPodcastSelect,
  onPodcastClear,
  userInfo,
  children,
}: VoteStepContentProps) {
  const { userSignedIn } = useAuthState();

  // ============================================
  // SEARCH & SORT STATE
  // ============================================
  const [speakerSearch, setSpeakerSearch] = useState("");
  const [podcastSearch, setPodcastSearch] = useState("");
  const [debouncedSpeakerSearch, setDebouncedSpeakerSearch] = useState("");
  const [debouncedPodcastSearch, setDebouncedPodcastSearch] = useState("");
  const [speakerSortBy, setSpeakerSortBy] = useState<"favorites" | "votes_count_period" | "votes_count" | "popularity">("votes_count_period");
  const [podcastSortBy, setPodcastSortBy] = useState<"favorites" | "votes_count_period" | "votes_count" | "popularity">("votes_count_period");
  const [shuffledSpeakers, setShuffledSpeakers] = useState<any[] | null>(null);
  const [isShufflingSpeakers, setIsShufflingSpeakers] = useState(false);
  const [shuffledPodcasts, setShuffledPodcasts] = useState<Podcast[] | null>(null);
  const [isShufflingPodcasts, setIsShufflingPodcasts] = useState(false);
  const [showPodcastPanel, setShowPodcastPanel] = useState(false);
  const [handleSearchPhraseIndex, setHandleSearchPhraseIndex] = useState(0);

  // ============================================
  // DEBOUNCE SEARCHES
  // ============================================
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = speakerSearch.trim();
      setDebouncedSpeakerSearch(trimmed.length >= 2 ? trimmed : "");
    }, 300);
    return () => clearTimeout(timer);
  }, [speakerSearch]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = podcastSearch.trim();
      setDebouncedPodcastSearch(trimmed.length >= 2 ? trimmed : "");
    }, 300);
    return () => clearTimeout(timer);
  }, [podcastSearch]);

  // ============================================
  // AUTO-SWITCH TO OTHER TAB AFTER SELECTION
  // ============================================
  useEffect(() => {
    if (!selectedSpeaker && !selectedPodcast) return;
    if (selectedSpeaker && !selectedPodcast) {
      const timer = setTimeout(() => setShowPodcastPanel(true), 300);
      return () => clearTimeout(timer);
    }
    if (selectedPodcast && !selectedSpeaker) {
      const timer = setTimeout(() => setShowPodcastPanel(false), 300);
      return () => clearTimeout(timer);
    }
  }, [selectedSpeaker, selectedPodcast]);

  // ============================================
  // FAVORITES HOOKS
  // ============================================
  const { favorites: favoriteSpeakers } = useKOLFavorites(100, 1, userInfo?.id);
  const { favorites: favoritePodcasts } = usePodcastFavorites(100, 1, userInfo?.id);

  // Create Sets for quick lookup
  const favoriteSpeakerHandles = useMemo(() =>
    new Set(favoriteSpeakers?.map(f => f.x_handle) || []),
    [favoriteSpeakers]
  );
  const favoritePodcastIds = useMemo(() =>
    new Set(favoritePodcasts?.map(p => p.id) || []),
    [favoritePodcasts]
  );

  // Default to "favorites" sort when user has favorites
  const hasSetDefaultSort = useRef(false);
  useEffect(() => {
    if (hasSetDefaultSort.current) return;
    if (favoriteSpeakers && favoriteSpeakers.length > 0) {
      setSpeakerSortBy("favorites");
      hasSetDefaultSort.current = true;
    }
    if (favoritePodcasts && favoritePodcasts.length > 0) {
      setPodcastSortBy("favorites");
      hasSetDefaultSort.current = true;
    }
  }, [favoriteSpeakers, favoritePodcasts]);

  // ============================================
  // SPEAKERS API
  // ============================================
  const speakerSearchUrl = debouncedSpeakerSearch
    ? `/api/v2/profiles/search?${debouncedSpeakerSearch.startsWith("@") ? `x_handle=${encodeURIComponent(debouncedSpeakerSearch.replace(/\s/g, ""))}` : `name=${encodeURIComponent(debouncedSpeakerSearch)}`}&limit=12`
    : null;

  const { data: speakerSearchData, isLoading: isSpeakerSearchLoading } = useSWR(
    speakerSearchUrl,
    fetcher,
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  const SPEAKERS_PER_PAGE = 10;
  const getKolsKey = useCallback((pageIndex: number, previousPageData: any) => {
    if (previousPageData && previousPageData.data?.kols?.length === 0) return null;
    const apiSort = speakerSortBy === "favorites" ? "votes_count_period" : speakerSortBy;
    return `/api/v2/kols?limit=${SPEAKERS_PER_PAGE}&page=${pageIndex + 1}&sort_by=${apiSort}`;
  }, [speakerSortBy]);

  const {
    data: featuredSpeakersPages,
    isLoading: isFeaturedSpeakersLoading,
    error: featuredSpeakersError,
    size: speakersPageSize,
    setSize: setSpeakersPageSize,
    isValidating: isSpeakersValidating,
  } = useSWRInfinite(getKolsKey, fetcher, { revalidateOnFocus: false, revalidateFirstPage: false });

  const featuredSpeakersData = useMemo(() => {
    if (!featuredSpeakersPages) return null;
    const allKols = featuredSpeakersPages.flatMap(page => page.data?.kols || []);
    return { success: true, data: { kols: allKols } };
  }, [featuredSpeakersPages]);

  // Check if there are more speakers to load
  const hasMoreSpeakers = useMemo(() => {
    if (!featuredSpeakersPages || featuredSpeakersPages.length === 0) return true;
    const lastPage = featuredSpeakersPages[featuredSpeakersPages.length - 1];
    return lastPage?.data?.kols?.length === SPEAKERS_PER_PAGE;
  }, [featuredSpeakersPages]);

  const isLoadingMoreSpeakers = isSpeakersValidating && speakersPageSize > 1;

  const loadMoreSpeakers = useCallback(() => {
    if (!isLoadingMoreSpeakers && hasMoreSpeakers) {
      setSpeakersPageSize(speakersPageSize + 1);
    }
  }, [isLoadingMoreSpeakers, hasMoreSpeakers, setSpeakersPageSize, speakersPageSize]);

  // Handle speaker sort change - reset pagination
  const handleSpeakerSortChange = useCallback((newSort: "favorites" | "votes_count_period" | "votes_count" | "popularity") => {
    if (newSort !== speakerSortBy) {
      setSpeakerSortBy(newSort);
      setSpeakersPageSize(1);
      setShuffledSpeakers(null);
    }
  }, [speakerSortBy, setSpeakersPageSize]);

  // Shuffle speakers
  const handleShuffleSpeakers = useCallback(() => {
    const speakerSource = featuredSpeakersData?.data?.kols?.length
      ? featuredSpeakersData.data.kols
      : MOCK_SPEAKERS;

    if (!speakerSource.length) return;

    setIsShufflingSpeakers(true);

    const allSpeakers = [...speakerSource];
    for (let i = allSpeakers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allSpeakers[i], allSpeakers[j]] = [allSpeakers[j], allSpeakers[i]];
    }

    const shuffled = allSpeakers.slice(0, 10);

    setTimeout(() => {
      setShuffledSpeakers(shuffled);
      setIsShufflingSpeakers(false);
    }, 300);
  }, [featuredSpeakersData?.data?.kols]);

  const loadMoreSpeakersAndClearShuffle = useCallback(() => {
    setShuffledSpeakers(null);
    loadMoreSpeakers();
  }, [loadMoreSpeakers]);

  const displayedSpeakers = useMemo(() => {
    const isSearchActive = speakerSearch.trim().length >= 2;
    let speakers: any[] = [];

    if (isSearchActive && speakerSearchData?.success) {
      speakers = speakerSearchData.data || [];
    } else if (isSearchActive) {
      speakers = [];
    } else if (shuffledSpeakers) {
      speakers = shuffledSpeakers;
    } else if (featuredSpeakersData?.success && featuredSpeakersData?.data?.kols) {
      speakers = featuredSpeakersData.data.kols;
    } else if (featuredSpeakersError) {
      speakers = MOCK_SPEAKERS;
    }

    // When favorites sort is active, show only favorites
    if (speakerSortBy === "favorites" && favoriteSpeakers && favoriteSpeakers.length > 0) {
      // Build complete favorites list from favorites data, enriched with API data where available
      const apiSpeakersByHandle = new Map(speakers.map(s => [s.x_handle, s]));
      const favoritesOnly = favoriteSpeakers.map(f => {
        const apiData = apiSpeakersByHandle.get(f.x_handle);
        return {
          ...(f.speaker || {}),
          ...(apiData || {}),
          x_handle: f.x_handle,
          votes_count: apiData?.votes_count || (f.speaker as any)?.votes_count || 0,
          is_favorited: true,
        };
      });
      return favoritesOnly;
    }

    // Add is_favorited flag to each speaker
    return speakers.map(speaker => ({
      ...speaker,
      is_favorited: favoriteSpeakerHandles.has(speaker.x_handle),
    }));
  }, [speakerSearch, speakerSearchData, featuredSpeakersData, shuffledSpeakers, featuredSpeakersError, favoriteSpeakerHandles, speakerSortBy, favoriteSpeakers]);

  // Trending speakers shown below the divider when in favorites mode
  const trendingSpeakersForFavorites = useMemo(() => {
    if (speakerSortBy !== "favorites") return [];
    let speakers: any[] = [];
    if (shuffledSpeakers) {
      speakers = shuffledSpeakers;
    } else if (featuredSpeakersData?.success && featuredSpeakersData?.data?.kols) {
      speakers = featuredSpeakersData.data.kols;
    } else if (featuredSpeakersError) {
      speakers = MOCK_SPEAKERS;
    }
    // Exclude speakers already shown in favorites
    return speakers
      .filter(s => !favoriteSpeakerHandles.has(s.x_handle))
      .map(s => ({ ...s, is_favorited: false }));
  }, [speakerSortBy, shuffledSpeakers, featuredSpeakersData, featuredSpeakersError, favoriteSpeakerHandles]);

  const isSpeakersLoading = (() => {
    const isSearchActive = speakerSearch.trim().length >= 2;
    if (!isSearchActive && featuredSpeakersError) return false;
    return isSearchActive ? isSpeakerSearchLoading : isFeaturedSpeakersLoading;
  })();

  // Check if searching by X handle (triggers scraper which can be slow)
  const isSearchingByHandle = speakerSearch.trim().startsWith("@") && speakerSearch.trim().length >= 2;

  // Rotate search phrases while searching by handle
  useEffect(() => {
    if (!isSearchingByHandle || !isSpeakersLoading) {
      setHandleSearchPhraseIndex(Math.floor(Math.random() * HANDLE_SEARCH_PHRASES.length));
      return;
    }
    const interval = setInterval(() => {
      setHandleSearchPhraseIndex(prev => (prev + 1) % HANDLE_SEARCH_PHRASES.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [isSearchingByHandle, isSpeakersLoading]);

  // ============================================
  // PODCASTS API
  // ============================================
  const podcastSearchUrl = debouncedPodcastSearch
    ? SWR_KEYS.podcasts({ search: debouncedPodcastSearch, limit: 12 })
    : null;

  const { data: podcastSearchData, isLoading: isPodcastSearchLoading } = useSWR(
    podcastSearchUrl,
    fetcher,
    { revalidateOnFocus: false, keepPreviousData: true }
  );

  const PODCASTS_PER_PAGE = 10;
  const getPodcastsKey = useCallback((pageIndex: number, previousPageData: any) => {
    const apiSort = podcastSortBy === "favorites" ? "votes_count_period" : podcastSortBy;
    if (pageIndex === 0) {
      return SWR_KEYS.podcasts({ limit: PODCASTS_PER_PAGE, page: 1, sortBy: apiSort });
    }
    if (previousPageData && (!previousPageData.data?.podcasts || previousPageData.data.podcasts.length === 0)) return null;
    return SWR_KEYS.podcasts({ limit: PODCASTS_PER_PAGE, page: pageIndex + 1, sortBy: apiSort });
  }, [podcastSortBy]);

  const {
    data: podcastPages,
    isLoading: isPodcastsLoading,
    error: podcastsError,
    size: podcastsPageSize,
    setSize: setPodcastsPageSize,
    isValidating: isPodcastsValidating,
  } = useSWRInfinite(getPodcastsKey, fetcher, { revalidateOnFocus: false, revalidateFirstPage: false });

  const defaultPodcastsData = useMemo(() => {
    if (!podcastPages) return null;
    const allPodcasts = podcastPages.flatMap(page => page.data?.podcasts || []);
    return { success: true, data: { podcasts: allPodcasts } };
  }, [podcastPages]);

  // Check if there are more podcasts to load
  const hasMorePodcasts = useMemo(() => {
    if (!podcastPages || podcastPages.length === 0) return true;
    const firstPage = podcastPages[0];
    const pagination = firstPage?.data?.pagination;
    const total = pagination?.total;
    const loadedCount = podcastPages.reduce((acc: number, page: any) => acc + (page.data?.podcasts?.length || 0), 0);
    if (total && total > 0) return loadedCount < total;
    const lastPage = podcastPages[podcastPages.length - 1];
    const lastPageCount = lastPage?.data?.podcasts?.length || 0;
    return lastPageCount >= PODCASTS_PER_PAGE;
  }, [podcastPages]);

  const isLoadingMorePodcasts = isPodcastsValidating && podcastsPageSize > 1;

  const loadMorePodcasts = useCallback(() => {
    if (!isLoadingMorePodcasts && hasMorePodcasts) {
      setPodcastsPageSize(podcastsPageSize + 1);
    }
  }, [isLoadingMorePodcasts, hasMorePodcasts, setPodcastsPageSize, podcastsPageSize]);

  // Handle podcast sort change - reset pagination
  const handlePodcastSortChange = useCallback((newSort: "favorites" | "votes_count_period" | "votes_count" | "popularity") => {
    if (newSort !== podcastSortBy) {
      setPodcastSortBy(newSort);
      setPodcastsPageSize(1);
      setShuffledPodcasts(null);
    }
  }, [podcastSortBy, setPodcastsPageSize]);

  // Shuffle podcasts
  const handleShufflePodcasts = useCallback(() => {
    const podcastSource = defaultPodcastsData?.data?.podcasts?.length
      ? defaultPodcastsData.data.podcasts
      : MOCK_PODCASTS;

    if (!podcastSource.length) return;

    setIsShufflingPodcasts(true);

    const allPodcasts = [...podcastSource];
    for (let i = allPodcasts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allPodcasts[i], allPodcasts[j]] = [allPodcasts[j], allPodcasts[i]];
    }

    const shuffled = allPodcasts.slice(0, 10);

    setTimeout(() => {
      setShuffledPodcasts(shuffled);
      setIsShufflingPodcasts(false);
    }, 300);
  }, [defaultPodcastsData?.data?.podcasts]);

  const loadMorePodcastsAndClearShuffle = useCallback(() => {
    setShuffledPodcasts(null);
    loadMorePodcasts();
  }, [loadMorePodcasts]);

  const displayedPodcasts = useMemo(() => {
    const isSearchActive = podcastSearch.trim().length >= 2;
    let podcasts: Podcast[] = [];

    if (isSearchActive && podcastSearchData?.success) {
      podcasts = podcastSearchData.data?.podcasts || [];
    } else if (isSearchActive) {
      podcasts = [];
    } else if (shuffledPodcasts) {
      podcasts = shuffledPodcasts;
    } else if (defaultPodcastsData?.success) {
      podcasts = defaultPodcastsData.data?.podcasts || [];
    } else if (podcastsError) {
      podcasts = MOCK_PODCASTS;
    }

    // When favorites sort is active, show only favorites
    if (podcastSortBy === "favorites" && favoritePodcasts && favoritePodcasts.length > 0) {
      const apiPodcastsById = new Map(podcasts.map(p => [p.id, p]));
      const favoritesOnly = favoritePodcasts.map(f => {
        const apiData = apiPodcastsById.get(f.id);
        return {
          ...f,
          ...(apiData || {}),
          is_favorited: true,
        };
      });
      return favoritesOnly;
    }

    return podcasts.map(podcast => ({
      ...podcast,
      is_favorited: favoritePodcastIds.has(podcast.id),
    }));
  }, [podcastSearch, podcastSearchData, defaultPodcastsData, shuffledPodcasts, podcastsError, favoritePodcastIds, podcastSortBy, favoritePodcasts]);

  // Trending podcasts shown below the divider when in favorites mode
  const trendingPodcastsForFavorites = useMemo(() => {
    if (podcastSortBy !== "favorites") return [];
    let podcasts: Podcast[] = [];
    if (shuffledPodcasts) {
      podcasts = shuffledPodcasts;
    } else if (defaultPodcastsData?.success) {
      podcasts = defaultPodcastsData.data?.podcasts || [];
    } else if (podcastsError) {
      podcasts = MOCK_PODCASTS;
    }
    const favIds = new Set(favoritePodcasts?.map(p => p.id) || []);
    return podcasts
      .filter(p => !favIds.has(p.id))
      .map(p => ({ ...p, is_favorited: false }));
  }, [podcastSortBy, shuffledPodcasts, defaultPodcastsData, podcastsError, favoritePodcasts]);

  const isPodcastsLoadingFinal = (() => {
    const isSearchActive = podcastSearch.trim().length >= 2;
    if (!isSearchActive && podcastsError) return false;
    return isSearchActive ? isPodcastSearchLoading : isPodcastsLoading;
  })();

  // ============================================
  // HANDLERS
  // ============================================
  const handleSpeakerSelect = (speaker: any) => {
    const speakerName = speaker.first_name && speaker.last_name
      ? `${speaker.first_name} ${speaker.last_name}`
      : speaker.first_name || speaker.x_handle || "";
    onSpeakerSelect({
      first_name: speakerName,
      bio: speaker.bio || "",
      image_url: speaker.image_url || "",
      x_handle: speaker.x_handle || "",
      // Canonical profile slug — the vote POST and signature lookups prefer
      // this over x_handle so X-less nominees stay votable.
      slug: speaker.slug ?? null,
    });
    setSpeakerSearch("");
  };

  const handlePodcastSelect = (podcast: Podcast) => {
    onPodcastSelect(podcast);
    setPodcastSearch("");
  };

  // ============================================
  // RENDER
  // ============================================
  return (
    <div>
      {/* Tab bar + selected chips */}
      <div className="relative flex items-center mb-4 sm:mb-5 h-9">
        {/* Tabs (left) */}
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => { if (selectedSpeaker) onSpeakerClear(); setShowPodcastPanel(false); }}
            className={cn(
              "text-lg font-semibold transition-colors flex items-center gap-1.5",
              !showPodcastPanel && !selectedSpeaker
                ? "text-gray-900 dark:text-white"
                : selectedSpeaker
                  ? "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                  : "text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400"
            )}
          >
            <CheckCircle className={cn("w-4 h-4 transition-colors", selectedSpeaker ? "text-green-500" : "text-gray-300 dark:text-gray-700")} />
            Select a Guest
          </button>
          <span className="text-gray-300 dark:text-gray-700 text-lg font-light">/</span>
          <button
            type="button"
            onClick={() => { if (selectedPodcast) onPodcastClear(); setShowPodcastPanel(true); }}
            className={cn(
              "text-lg font-semibold transition-colors flex items-center gap-1.5",
              showPodcastPanel && !selectedPodcast
                ? "text-gray-900 dark:text-white"
                : selectedPodcast
                  ? "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                  : "text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400"
            )}
          >
            <CheckCircle className={cn("w-4 h-4 transition-colors", selectedPodcast ? "text-green-500" : "text-gray-300 dark:text-gray-700")} />
            Select a Podcast
          </button>
        </div>

        {/* Selected chips (right) */}
        <div className="hidden sm:flex absolute right-0 top-1/2 -translate-y-1/2 gap-2">
          <AnimatePresence>
            {selectedSpeaker && (
              <motion.button
                key="speaker-chip"
                initial={{ opacity: 0, filter: "brightness(1.6)" }}
                animate={{ opacity: 1, filter: "brightness(1)" }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                onClick={() => { onSpeakerClear(); setShowPodcastPanel(false); }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/30 hover:border-gray-300 dark:hover:border-gray-700 transition-colors group"
              >
                <SpeakerAvatar
                  src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || ""}
                  alt={generateDisplayName(selectedSpeaker) || "Speaker"}
                  name={generateDisplayName(selectedSpeaker) || ""}
                  size="xs"
                  variant="circle"
                  isSpeaker
                />
                <Text variant="bodyXS" className="text-gray-900 dark:text-white font-medium">
                  {generateDisplayName(selectedSpeaker)}
                </Text>
                <X className="w-3 h-3 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors" />
              </motion.button>
            )}
            {selectedPodcast && (
              <motion.button
                key="podcast-chip"
                initial={{ opacity: 0, filter: "brightness(1.6)" }}
                animate={{ opacity: 1, filter: "brightness(1)" }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                onClick={() => { onPodcastClear(); setShowPodcastPanel(true); }}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/30 hover:border-gray-300 dark:hover:border-gray-700 transition-colors group"
              >
                <PodcastGradientBorder>
                  {selectedPodcast.image_url ? (
                    <Image src={selectedPodcast.image_url} alt={selectedPodcast.name} width={20} height={20} className="w-5 h-5 rounded-[4px] object-cover" />
                  ) : (
                    <div className="w-5 h-5 rounded-[4px] bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-[7px] font-bold text-white">
                      {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </PodcastGradientBorder>
                <Text variant="bodyXS" className="text-gray-900 dark:text-white font-medium">
                  {selectedPodcast.name}
                </Text>
                <X className="w-3 h-3 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Tab content */}
      <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 overflow-hidden">
        <AnimatePresence initial={false}>
          {!showPodcastPanel && !selectedSpeaker && (
            <motion.div
              key="speaker-expanded"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
              className="p-5 sm:p-6 space-y-5"
            >

              {/* Search Bar and Sort Filters */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                <div className="relative w-full sm:w-[400px]">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 dark:text-gray-400" />
                  <Input
                    placeholder='Search by name or X handle (e.g., "@naval")'
                    value={speakerSearch}
                    onChange={(e) => setSpeakerSearch(e.target.value)}
                    className="w-full h-12 pl-12 pr-4 rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-dld-gold2 focus:border-dld-gold2 hover:border-gray-400 dark:hover:border-gray-500 text-base shadow-sm transition-all font-medium"
                  />
                </div>

                <div className="flex items-center gap-2 sm:ml-auto flex-wrap">
                  {userSignedIn && (
                    <button
                      onClick={() => handleSpeakerSortChange("favorites")}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5",
                        speakerSortBy === "favorites"
                          ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                          : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                      )}
                    >
                      Favorites
                    </button>
                  )}
                  <button
                    onClick={() => handleSpeakerSortChange("votes_count_period")}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                      speakerSortBy === "votes_count_period"
                        ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    )}
                  >
                    Trending
                  </button>
                  <button
                    onClick={() => handleSpeakerSortChange("votes_count")}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                      speakerSortBy === "votes_count"
                        ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    )}
                  >
                    Most Votes
                  </button>
                </div>
              </div>

              {/* Speaker Grid */}
              {isSpeakersLoading && (
                <div className="space-y-4">
                  {isSearchingByHandle && (
                    <div className="text-center space-y-1.5 pb-2">
                      <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
                        Looking up <span className="font-semibold text-gray-700 dark:text-gray-300">{speakerSearch.trim()}</span>
                      </Text>
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={handleSearchPhraseIndex}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.3 }}
                        >
                          <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 italic">
                            {HANDLE_SEARCH_PHRASES[handleSearchPhraseIndex]}
                          </Text>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <div
                        key={i}
                        className="rounded-2xl p-4 flex flex-col items-center justify-center min-h-[180px] border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900"
                      >
                        <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-gray-800 animate-pulse" />
                        <div className="w-20 h-3.5 rounded-full bg-gray-200 dark:bg-gray-800 animate-pulse mt-3" />
                        <div className="w-14 h-3 rounded-full bg-gray-100 dark:bg-gray-800/60 animate-pulse mt-1.5" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!isSpeakersLoading && displayedSpeakers.length > 0 && (
                <div className="space-y-4">
                  <div className="max-h-[480px] overflow-y-auto pr-2 custom-scrollbar">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {displayedSpeakers.map((profile: any) => {
                        const speakerName = profile.first_name && profile.last_name
                          ? `${profile.first_name} ${profile.last_name}`
                          : profile.first_name || profile.x_handle || "";

                        return (
                          <button
                            key={profile.id || profile.x_handle}
                            onClick={() => handleSpeakerSelect(profile)}
                            className={cn(
                              "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                              "flex flex-col items-center justify-center min-h-[180px]",
                              "border",
                              "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                              "hover:border-violet-400 dark:hover:border-violet-500/60"
                            )}
                          >
                            {/* Favorite indicator */}
                            {profile.is_favorited && (
                              <div className="absolute top-2 right-2">
                                <Star className="w-4 h-4 text-dld-goldInk fill-dld-gold2" />
                              </div>
                            )}
                            <Avatar className="w-16 h-16 shrink-0 text-lg font-semibold transition-all">
                              <AvatarImage src={getHighResTwitterAvatar(profile.image_url || "") || undefined} alt={profile.first_name || profile.x_handle} />
                              <AvatarFallback className="bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                                {(profile.first_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[0] ?? "").toUpperCase()}
                                {(profile.last_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[1] ?? "").toUpperCase()}
                              </AvatarFallback>
                            </Avatar>

                            <Text variant="bodyS" className="font-medium text-center mt-3 line-clamp-1 transition-colors text-gray-900 dark:text-white">
                              {speakerName || "Anonymous"}
                            </Text>

                            {profile.x_handle && (
                              <Text variant="bodyXS" className="text-center mt-0.5 truncate w-full px-1 transition-colors text-gray-500 dark:text-gray-400">
                                {profile.x_handle}
                              </Text>
                            )}

                            {profile.votes_count > 0 && (
                              <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                <span className="text-xs font-medium text-dld-goldInk">
                                  {profile.votes_count.toLocaleString()} {profile.votes_count === 1 ? "vote" : "votes"}
                                </span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {!speakerSearch.trim() && (
                    <>
                      {speakerSortBy === "favorites" && favoriteSpeakers && favoriteSpeakers.length > 0 ? (
                        <>
                          {trendingSpeakersForFavorites.length > 0 && (
                            <>
                              <div className="flex items-center gap-3 pt-4 pb-2">
                                <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                                <span className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">Trending</span>
                                <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                              </div>
                              <div className={cn(
                                "grid gap-4",
                                showPodcastPanel
                                  ? "grid-cols-2 sm:grid-cols-3"
                                  : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
                              )}>
                                {trendingSpeakersForFavorites.map((profile: any) => {
                                  const speakerName = profile.first_name && profile.last_name
                                    ? `${profile.first_name} ${profile.last_name}`
                                    : profile.first_name || profile.x_handle || "";
                                  return (
                                    <button
                                      key={profile.id || profile.x_handle}
                                      onClick={() => handleSpeakerSelect(profile)}
                                      className={cn(
                                        "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                                        "flex flex-col items-center justify-center min-h-[180px]",
                                        "border",
                                        "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                                        "hover:border-violet-400 dark:hover:border-violet-500/60"
                                      )}
                                    >
                                      <Avatar className="w-16 h-16 shrink-0 text-lg font-semibold transition-all">
                                        <AvatarImage src={getHighResTwitterAvatar(profile.image_url || "") || undefined} alt={profile.first_name || profile.x_handle} />
                                        <AvatarFallback className="bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                                          {(profile.first_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[0] ?? "").toUpperCase()}
                                          {(profile.last_name?.[0] ?? profile.x_handle?.replace(/^@/, "")?.[1] ?? "").toUpperCase()}
                                        </AvatarFallback>
                                      </Avatar>
                                      <Text variant="bodyM" className="font-medium text-center mt-3 line-clamp-1 transition-colors text-gray-900 dark:text-white">
                                        {speakerName || "Anonymous"}
                                      </Text>
                                      {profile.x_handle && (
                                        <Text variant="bodyS" className="text-center mt-1 truncate w-full px-1 transition-colors text-gray-500 dark:text-gray-400">
                                          {profile.x_handle}
                                        </Text>
                                      )}
                                      {profile.votes_count > 0 && (
                                        <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                          <span className="text-xs font-medium text-dld-goldInk">
                                            {profile.votes_count.toLocaleString()} {profile.votes_count === 1 ? "vote" : "votes"}
                                          </span>
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex justify-center items-center gap-3 pt-2">
                                <button
                                  onClick={handleShuffleSpeakers}
                                  disabled={isShufflingSpeakers || (!featuredSpeakersData?.data?.kols?.length && !featuredSpeakersError)}
                                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  title="Shuffle speakers"
                                >
                                  {isShufflingSpeakers ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Shuffle className="w-4 h-4" />
                                  )}
                                  Shuffle
                                </button>
                                {hasMoreSpeakers && !shuffledSpeakers && (
                                  <button
                                    onClick={loadMoreSpeakersAndClearShuffle}
                                    disabled={isLoadingMoreSpeakers}
                                    className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                  >
                                    {isLoadingMoreSpeakers ? (
                                      <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Loading...
                                      </>
                                    ) : (
                                      "Load more guests"
                                    )}
                                  </button>
                                )}
                                {shuffledSpeakers && (
                                  <button
                                    onClick={() => setShuffledSpeakers(null)}
                                    className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                                  >
                                    Show all
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </>
                      ) : (
                        <div className="flex justify-center items-center gap-3 pt-2">
                          <button
                            onClick={handleShuffleSpeakers}
                            disabled={isShufflingSpeakers || (!featuredSpeakersData?.data?.kols?.length && !featuredSpeakersError)}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                            title="Shuffle speakers"
                          >
                            {isShufflingSpeakers ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Shuffle className="w-4 h-4" />
                            )}
                            Shuffle
                          </button>

                          {hasMoreSpeakers && !shuffledSpeakers && (
                            <button
                              onClick={loadMoreSpeakersAndClearShuffle}
                              disabled={isLoadingMoreSpeakers}
                              className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                            >
                              {isLoadingMoreSpeakers ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  Loading...
                                </>
                              ) : (
                                "Load more guests"
                              )}
                            </button>
                          )}

                          {shuffledSpeakers && (
                            <button
                              onClick={() => setShuffledSpeakers(null)}
                              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                            >
                              Show all
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {!isSpeakersLoading && speakerSearch.trim() && displayedSpeakers.length === 0 && (
                <div className="text-center py-12">
                  <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                    No speakers found. Try a different search term.
                  </Text>
                </div>
              )}

              {!isSpeakersLoading && !speakerSearch.trim() && displayedSpeakers.length === 0 && (
                <div className="text-center py-12">
                  <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-2">
                    No featured speakers available
                  </Text>
                  <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                    Try searching for a speaker by name or @handle
                  </Text>
                </div>
              )}
            </motion.div>
          )}

          {/* ── Podcast tab content ── */}
          {showPodcastPanel && !selectedPodcast && (
            <motion.div
              key="podcast-expanded"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              className="p-5 sm:p-6 space-y-5"
            >

                  {/* Search Bar and Sort Filters */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
                    <div className="relative w-full sm:w-[400px]">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500 dark:text-gray-400" />
                      <Input
                        placeholder="Search podcasts..."
                        value={podcastSearch}
                        onChange={(e) => setPodcastSearch(e.target.value)}
                        className="w-full h-12 pl-12 pr-4 rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-dld-gold2 focus:border-dld-gold2 hover:border-gray-400 dark:hover:border-gray-500 text-base shadow-sm transition-all font-medium"
                      />
                    </div>

                    <div className="flex items-center gap-2 sm:ml-auto flex-wrap">
                      {userSignedIn && (
                        <button
                          onClick={() => handlePodcastSortChange("favorites")}
                          className={cn(
                            "px-3 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5",
                            podcastSortBy === "favorites"
                              ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                              : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                          )}
                        >
                          Favorites
                        </button>
                      )}
                      <button
                        onClick={() => handlePodcastSortChange("votes_count_period")}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                          podcastSortBy === "votes_count_period"
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                        )}
                      >
                        Trending
                      </button>
                      <button
                        onClick={() => handlePodcastSortChange("votes_count")}
                        className={cn(
                          "px-3 py-1.5 rounded-full text-sm font-medium transition-colors",
                          podcastSortBy === "votes_count"
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                        )}
                      >
                        Most Votes
                      </button>
                    </div>
                  </div>

                  {/* Podcast Grid */}
                  {isPodcastsLoadingFinal && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {Array.from({ length: 10 }).map((_, i) => (
                        <div
                          key={i}
                          className="rounded-2xl p-4 flex flex-col items-center justify-center min-h-[180px] border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900"
                        >
                          <div className="w-16 h-16 rounded-xl bg-gray-200 dark:bg-gray-800 animate-pulse" />
                          <div className="w-20 h-3.5 rounded-full bg-gray-200 dark:bg-gray-800 animate-pulse mt-3" />
                          <div className="w-14 h-3 rounded-full bg-gray-100 dark:bg-gray-800/60 animate-pulse mt-1.5" />
                        </div>
                      ))}
                    </div>
                  )}

                  {!isPodcastsLoadingFinal && displayedPodcasts.length > 0 && (
                    <div className="space-y-4">
                      <div className="max-h-[480px] overflow-y-auto pr-2 custom-scrollbar">
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                          {displayedPodcasts.map((podcast: Podcast) => {
                            return (
                              <button
                                key={podcast.id}
                                onClick={() => handlePodcastSelect(podcast)}
                                className={cn(
                                  "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                                  "flex flex-col items-center justify-center min-h-[180px]",
                                  "border",
                                  "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                                  "hover:border-violet-400 dark:hover:border-violet-500/60"
                                )}
                              >
                                {/* Favorite indicator */}
                                {(podcast as any).is_favorited && (
                                  <div className="absolute top-2 right-2">
                                    <Star className="w-4 h-4 text-dld-goldInk fill-dld-gold2" />
                                  </div>
                                )}
                                {podcast.image_url ? (
                                  <Image
                                    src={podcast.image_url}
                                    alt={podcast.name}
                                    width={64}
                                    height={64}
                                    className="w-16 h-16 shrink-0 rounded-xl object-cover transition-all"
                                  />
                                ) : (
                                  <div className="w-16 h-16 shrink-0 rounded-xl bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-lg font-semibold transition-colors text-gray-500 dark:text-gray-400">
                                    {podcast.name?.slice(0, 2).toUpperCase()}
                                  </div>
                                )}

                                <Text variant="bodyS" className="font-medium text-center mt-3 line-clamp-2 leading-tight transition-colors text-gray-900 dark:text-white">
                                  {podcast.name || "Unnamed Podcast"}
                                </Text>

                                {(podcast as any).votes_count > 0 && (
                                  <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                    <span className="text-xs font-medium text-dld-goldInk">
                                      {(podcast as any).votes_count.toLocaleString()} {(podcast as any).votes_count === 1 ? "vote" : "votes"}
                                    </span>
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {!podcastSearch.trim() && (
                        <>
                          {podcastSortBy === "favorites" && favoritePodcasts && favoritePodcasts.length > 0 ? (
                            <>
                              {trendingPodcastsForFavorites.length > 0 && (
                                <>
                                  <div className="flex items-center gap-3 pt-4 pb-2">
                                    <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                                    <span className="text-xs font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wider">Trending</span>
                                    <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                    {trendingPodcastsForFavorites.map((podcast: any) => (
                                      <button
                                        key={podcast.id}
                                        onClick={() => handlePodcastSelect(podcast)}
                                        className={cn(
                                          "group relative cursor-pointer transition-colors duration-200 rounded-2xl p-4",
                                          "flex flex-col items-center justify-center min-h-[180px]",
                                          "border",
                                          "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800",
                                          "hover:border-violet-400 dark:hover:border-violet-500/60"
                                        )}
                                      >
                                        {podcast.image_url ? (
                                          <Image
                                            src={podcast.image_url}
                                            alt={podcast.name}
                                            width={64}
                                            height={64}
                                            className="w-16 h-16 shrink-0 rounded-xl object-cover transition-all"
                                          />
                                        ) : (
                                          <div className="w-16 h-16 shrink-0 rounded-xl bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-lg font-semibold transition-colors text-gray-500 dark:text-gray-400">
                                            {podcast.name?.slice(0, 2).toUpperCase()}
                                          </div>
                                        )}
                                        <Text variant="bodyM" className="font-medium text-center mt-3 line-clamp-2 leading-tight transition-colors text-gray-900 dark:text-white">
                                          {podcast.name || "Unnamed Podcast"}
                                        </Text>
                                        {podcast.votes_count > 0 && (
                                          <div className="flex items-center gap-1 mt-2 px-2 py-1 rounded-full bg-dld-gold1/10 dark:bg-dld-gold2/20">
                                            <span className="text-xs font-medium text-dld-goldInk">
                                              {podcast.votes_count.toLocaleString()} {podcast.votes_count === 1 ? "vote" : "votes"}
                                            </span>
                                          </div>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="flex justify-center items-center gap-3 pt-2">
                                    <button
                                      onClick={handleShufflePodcasts}
                                      disabled={isShufflingPodcasts || (!defaultPodcastsData?.data?.podcasts?.length && !podcastsError)}
                                      className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                      title="Shuffle podcasts"
                                    >
                                      {isShufflingPodcasts ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Shuffle className="w-4 h-4" />
                                      )}
                                      Shuffle
                                    </button>
                                    {hasMorePodcasts && !shuffledPodcasts && (
                                      <button
                                        onClick={loadMorePodcastsAndClearShuffle}
                                        disabled={isLoadingMorePodcasts}
                                        className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                      >
                                        {isLoadingMorePodcasts ? (
                                          <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            Loading...
                                          </>
                                        ) : (
                                          "Load more podcasts"
                                        )}
                                      </button>
                                    )}
                                    {shuffledPodcasts && (
                                      <button
                                        onClick={() => setShuffledPodcasts(null)}
                                        className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                                      >
                                        Show all
                                      </button>
                                    )}
                                  </div>
                                </>
                              )}
                            </>
                          ) : (
                            <div className="flex justify-center items-center gap-3 pt-2">
                              <button
                                onClick={handleShufflePodcasts}
                                disabled={isShufflingPodcasts || (!defaultPodcastsData?.data?.podcasts?.length && !podcastsError)}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                title="Shuffle podcasts"
                              >
                                {isShufflingPodcasts ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Shuffle className="w-4 h-4" />
                                )}
                                Shuffle
                              </button>

                              {hasMorePodcasts && !shuffledPodcasts && (
                                <button
                                  onClick={loadMorePodcastsAndClearShuffle}
                                  disabled={isLoadingMorePodcasts}
                                  className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium disabled:opacity-50"
                                >
                                  {isLoadingMorePodcasts ? (
                                    <>
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      Loading...
                                    </>
                                  ) : (
                                    "Load more podcasts"
                                  )}
                                </button>
                              )}

                              {shuffledPodcasts && (
                                <button
                                  onClick={() => setShuffledPodcasts(null)}
                                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
                                >
                                  Show all
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {!isPodcastsLoadingFinal && podcastSearch.trim() && displayedPodcasts.length === 0 && (
                    <div className="text-center py-12">
                      <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                        No podcasts found. Try a different search term.
                      </Text>
                    </div>
                  )}

                  {!isPodcastsLoadingFinal && !podcastSearch.trim() && displayedPodcasts.length === 0 && (
                    <div className="text-center py-12">
                      <Text variant="bodyM" className="text-gray-500 dark:text-gray-400 mb-2">
                        No podcasts available
                      </Text>
                      <Text variant="bodyS" className="text-gray-400 dark:text-gray-500">
                        Try searching for a podcast by name
                      </Text>
                    </div>
                  )}
            </motion.div>
          )}

          {/* Children (e.g. vote confirmation panel) rendered inside same AnimatePresence */}
          {children}
        </AnimatePresence>
      </section>
    </div>
  );
}
