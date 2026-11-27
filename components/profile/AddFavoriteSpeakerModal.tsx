import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  Users,
  Search,
  TrendingUp,
  Heart,
  Loader2,
  X,
  MessageSquare,
  Sparkles
} from "lucide-react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { useKOLs } from "@/hooks/useKOLs";
import { useKOLFavorite } from "@/hooks/useKOLFavorite";
import useSWR from "swr";
import { Input } from "@/components/ui/input";
import {
  generateDisplayName,
  formatCompactNumber,
  getAvatarImageUrl,
  getInitials
} from "@/utils/utils";
import { KOL } from "@/interfaces/kol";
import { Profile } from "@/interfaces/petition";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface AddFavoriteSpeakerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFavoriteAdded?: () => void;
}

const SpeakerCard = ({ kol, onFavoriteToggle }: { kol: KOL; onFavoriteToggle?: () => void }) => {
  const displayName = generateDisplayName(kol);

  const {
    isFavorited,
    isLoading: isFavoriteLoading,
    toggleFavorite
  } = useKOLFavorite(kol.slug || kol.x_handle || "");

  const handleFavoriteClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Pass KOL data for optimistic update in sidebar
    await toggleFavorite(undefined, kol);
    onFavoriteToggle?.();
  };

  return (
    <Card className="relative transition-all duration-200 bg-white dark:bg-[#171226] border border-gray-200 dark:border-[#251d3a] hover:border-purple-500/50 dark:hover:border-purple-500/50 hover:shadow-md">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Avatar className="w-14 h-14 ring-2 ring-purple-500/20">
            <AvatarImage src={getAvatarImageUrl(kol.image_url) || ""} alt={displayName} className="object-cover" />
            <AvatarFallback className="bg-gradient-to-br from-purple-500/20 to-blue-500/20 text-purple-600 dark:text-purple-400">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0 pr-8">
            <h3 className="font-semibold text-sm text-gray-900 dark:text-white truncate mb-1">
              {displayName}
            </h3>
            {kol.x_handle && (
              <p className="text-xs text-purple-600 dark:text-purple-400 mb-1">
                {kol.x_handle}
              </p>
            )}
            <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-2">
              {kol.bio || "No bio available"}
            </p>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5 text-purple-500" />
                <span className="text-xs font-medium text-gray-900 dark:text-white">{formatCompactNumber(kol.podcasts_count || 0)}</span>
              </div>
              <div className="flex items-center gap-1">
                <Heart className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-xs font-medium text-gray-900 dark:text-white">{formatCompactNumber(kol.votes_count || 0)}</span>
              </div>
            </div>
          </div>

          <div className="absolute top-3 right-3">
            <TooltipProvider delayDuration={0}>
              <FavoriteButton
                handleClick={handleFavoriteClick}
                isLoading={isFavoriteLoading}
                isFavorited={isFavorited}
              />
            </TooltipProvider>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const SpeakerCardSkeleton: React.FC = () => (
  <Card className="bg-white dark:bg-[#171226] border border-gray-200 dark:border-[#251d3a]">
    <CardContent className="p-4">
      <div className="flex items-start gap-3">
        <Skeleton className="w-14 h-14 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <div className="flex gap-3">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-12" />
          </div>
        </div>
        <Skeleton className="w-6 h-6 rounded" />
      </div>
    </CardContent>
  </Card>
);

const SpeakerSection: React.FC<{
  speakers: KOL[];
  loading: boolean;
  error: string | null;
  onFavoriteToggle?: () => void;
}> = ({ speakers, loading, error, onFavoriteToggle }) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <SpeakerCardSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-purple-500/10 to-blue-500/10 flex items-center justify-center">
          <Users className="w-8 h-8 text-purple-500/50" />
        </div>
        <p className="text-gray-500 dark:text-gray-400">Error loading speakers. Please try again.</p>
      </div>
    );
  }

  if (speakers.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-purple-500/10 to-blue-500/10 flex items-center justify-center">
          <Users className="w-8 h-8 text-purple-500/50" />
        </div>
        <p className="text-gray-500 dark:text-gray-400">No speakers found.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {speakers.slice(0, 8).map((speaker: KOL) => (
        <SpeakerCard key={speaker.x_handle} kol={speaker} onFavoriteToggle={onFavoriteToggle} />
      ))}
    </div>
  );
};

// Shared content component for both desktop modal and mobile sheet
const ModalContent: React.FC<{
  searchQuery: string;
  isSearchMode: boolean;
  searchLoading: boolean;
  searchError: any;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearSearch: () => void;
  onFavoriteToggle: () => void;
  onClose: () => void;
  getSortedSearchResults: () => KOL[];
  trendingSpeakers: KOL[];
  loadingTrending: boolean;
  errorTrending: string | null;
  mostNominated: KOL[];
  loadingNominated: boolean;
  errorNominated: string | null;
  newestSpeakers: KOL[];
  loadingNewest: boolean;
  errorNewest: string | null;
}> = ({
  searchQuery,
  isSearchMode,
  searchLoading,
  searchError,
  activeTab,
  setActiveTab,
  onSearchChange,
  onClearSearch,
  onFavoriteToggle,
  onClose,
  getSortedSearchResults,
  trendingSpeakers,
  loadingTrending,
  errorTrending,
  mostNominated,
  loadingNominated,
  errorNominated,
  newestSpeakers,
  loadingNewest,
  errorNewest,
}) => (
  <div className="flex flex-col h-full">
    {/* Search Bar - Fixed at top */}
    <div className="relative mb-4 flex-shrink-0">
      <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-[#635a6e]" />
      <Input
        type="text"
        placeholder="Search speakers by name..."
        value={searchQuery}
        onChange={onSearchChange}
        className="pl-11 pr-10 h-11 rounded-xl border-gray-200 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-[#635a6e] focus:ring-purple-500/20 focus:border-purple-500/50"
      />
      {searchQuery && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearSearch}
          className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-gray-200 dark:hover:bg-[#251d3a]"
        >
          <X className="w-4 h-4 text-gray-500" />
        </Button>
      )}
    </div>

    {/* Tabs */}
    <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 min-h-0 flex flex-col">
      <TabsList className="grid w-full grid-cols-3 bg-gray-100 dark:bg-[#251d3a] p-1 rounded-xl flex-shrink-0">
        <TabsTrigger
          value="trending"
          className="flex items-center gap-1.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white data-[state=inactive]:text-gray-600 dark:data-[state=inactive]:text-gray-400"
        >
          <TrendingUp className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Trending</span>
          <span className="sm:hidden">Top</span>
        </TabsTrigger>
        <TabsTrigger
          value="nominated"
          className="flex items-center gap-1.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white data-[state=inactive]:text-gray-600 dark:data-[state=inactive]:text-gray-400"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Most Nominated</span>
          <span className="sm:hidden">Nominated</span>
        </TabsTrigger>
        <TabsTrigger
          value="newest"
          className="flex items-center gap-1.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white data-[state=inactive]:text-gray-600 dark:data-[state=inactive]:text-gray-400"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>New</span>
        </TabsTrigger>
      </TabsList>

      {/* Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 mt-4">
        <TabsContent value="trending" className="mt-0 h-full">
          {isSearchMode ? (
            <SpeakerSection
              speakers={getSortedSearchResults()}
              loading={searchLoading}
              error={searchError}
              onFavoriteToggle={onFavoriteToggle}
            />
          ) : (
            <SpeakerSection
              speakers={trendingSpeakers}
              loading={loadingTrending}
              error={errorTrending}
              onFavoriteToggle={onFavoriteToggle}
            />
          )}
        </TabsContent>

        <TabsContent value="nominated" className="mt-0 h-full">
          {isSearchMode ? (
            <SpeakerSection
              speakers={getSortedSearchResults()}
              loading={searchLoading}
              error={searchError}
              onFavoriteToggle={onFavoriteToggle}
            />
          ) : (
            <SpeakerSection
              speakers={mostNominated}
              loading={loadingNominated}
              error={errorNominated}
              onFavoriteToggle={onFavoriteToggle}
            />
          )}
        </TabsContent>

        <TabsContent value="newest" className="mt-0 h-full">
          {isSearchMode ? (
            <SpeakerSection
              speakers={getSortedSearchResults()}
              loading={searchLoading}
              error={searchError}
              onFavoriteToggle={onFavoriteToggle}
            />
          ) : (
            <SpeakerSection
              speakers={newestSpeakers}
              loading={loadingNewest}
              error={errorNewest}
              onFavoriteToggle={onFavoriteToggle}
            />
          )}
        </TabsContent>
      </div>
    </Tabs>

    {/* Footer - Fixed at bottom */}
    <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-gray-200 dark:border-[#251d3a] flex-shrink-0">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Don&rsquo;t see a speaker?{" "}
        <Link
          href="https://tally.so/r/w20BZb"
          target="_blank"
          rel="noopener noreferrer"
          className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 underline"
        >
          Add them
        </Link>
      </p>
      <Button
        onClick={onClose}
        className="bg-purple-600 hover:bg-purple-700 text-white border-0"
      >
        Done
      </Button>
    </div>
  </div>
);

export const AddFavoriteSpeakerModal: React.FC<AddFavoriteSpeakerModalProps> = ({
  open,
  onOpenChange,
  onFavoriteAdded
}) => {
  const [activeTab, setActiveTab] = useState("trending");
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchParams, setSearchParams] = useState<string | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Fetcher function for SWR
  const fetcher = async (url: string) => {
    const response = await fetch(url);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Failed to search profiles");
    }

    if (!result.success) {
      throw new Error(result.error || "Search failed");
    }

    return result.data || [];
  };

  const { data: searchProfiles, error: searchError, isLoading: searchLoading } = useSWR<Profile[]>(
    searchParams ? `/api/v2/profiles/search?${searchParams}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateOnMount: false,
      revalidateIfStale: false,
      refreshInterval: 0,
      dedupingInterval: 30000,
      errorRetryCount: 2,
      errorRetryInterval: 1000,
    }
  );

  const performSearch = (name: string, isKol: boolean = true) => {
    if (!name.trim()) {
      setSearchParams(null);
      return;
    }

    const params = new URLSearchParams({
      name: name.trim(),
      is_kol: isKol.toString()
    });

    setSearchParams(params.toString());
  };

  const clearResults = () => {
    setSearchParams(null);
  };

  const debouncedSearch = useCallback((query: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      if (query.trim().length > 0) {
        setIsSearchMode(true);
        performSearch(query, true);
      } else {
        setIsSearchMode(false);
        setSearchResults([]);
        clearResults();
      }
    }, 300);
  }, []);

  // Fetch trending speakers data
  const { kols: trendingSpeakers, loading: loadingTrending, error: errorTrending } = useKOLs("popularity");
  const { kols: mostNominated, loading: loadingNominated, error: errorNominated } = useKOLs("votes_count");
  const { kols: newestSpeakers, loading: loadingNewest, error: errorNewest } = useKOLs("popularity");

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    debouncedSearch(query);
  };

  // Update search results when searchProfiles changes
  useEffect(() => {
    if (isSearchMode && searchProfiles) {
      setSearchResults(searchProfiles);
    }
  }, [searchProfiles, isSearchMode]);

  // Clear timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleClearSearch = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    setSearchResults([]);
    setSearchQuery("");
    setIsSearchMode(false);
    clearResults();
  };

  const handleClose = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    setSearchResults([]);
    setSearchQuery("");
    setIsSearchMode(false);
    setActiveTab("trending");
    clearResults();
    onOpenChange(false);
    onFavoriteAdded?.();
  }, [onOpenChange, onFavoriteAdded]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        handleClose();
      }
    };

    if (open) {
      document.addEventListener("keydown", handleEscape);
      return () => document.removeEventListener("keydown", handleEscape);
    }
  }, [open, handleClose]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (open) {
      const scrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [open]);

  // Function to sort search results based on active tab
  const getSortedSearchResults = useCallback((): KOL[] => {
    if (searchResults.length === 0) return [];

    // Convert Profile[] to KOL[] with default values for missing fields
    const kolResults: KOL[] = searchResults.map(profile => ({
      ...profile,
      pledge_amount: 0,
      votes_count: 0,
      podcasts_count: 0
    }));

    switch (activeTab) {
      case "trending":
        return [...kolResults].sort((a, b) => (b.x_follower_count || 0) - (a.x_follower_count || 0));
      case "nominated":
        return [...kolResults].sort((a, b) => (b.podcasts_count || 0) - (a.podcasts_count || 0));
      case "newest":
        return [...kolResults].sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
      default:
        return kolResults;
    }
  }, [searchResults, activeTab]);

  const handleFavoriteToggle = useCallback(() => {
    onFavoriteAdded?.();
  }, [onFavoriteAdded]);

  const sharedProps = {
    searchQuery,
    isSearchMode,
    searchLoading,
    searchError: searchError?.message || null,
    activeTab,
    setActiveTab,
    onSearchChange: handleSearchChange,
    onClearSearch: handleClearSearch,
    onFavoriteToggle: handleFavoriteToggle,
    onClose: handleClose,
    getSortedSearchResults,
    trendingSpeakers,
    loadingTrending,
    errorTrending,
    mostNominated,
    loadingNominated,
    errorNominated,
    newestSpeakers,
    loadingNewest,
    errorNewest,
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity"
        onClick={handleClose}
      />

      <TooltipProvider>
        {/* Desktop Modal */}
        <div className="hidden sm:flex fixed inset-0 z-50 items-center justify-center p-4">
          <div
            className="bg-white dark:bg-[#171226] rounded-2xl shadow-2xl max-w-2xl xl:max-w-4xl w-full h-[80vh] max-h-[600px] min-h-[400px] overflow-hidden flex flex-col border border-gray-200 dark:border-[#251d3a]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-[#251d3a] flex-shrink-0">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                Add Favorite Speakers
              </h2>
              <button
                onClick={handleClose}
                className="p-2 rounded-lg text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 flex-1 min-h-0 overflow-hidden">
              <ModalContent {...sharedProps} />
            </div>
          </div>
        </div>

        {/* Mobile Bottom Sheet */}
        <div className="sm:hidden fixed inset-x-0 bottom-0 z-50 bg-white dark:bg-[#171226] rounded-t-3xl shadow-2xl animate-in slide-in-from-bottom duration-300 flex flex-col h-[85vh] max-h-[85vh] border-t border-gray-200 dark:border-[#251d3a]">
          {/* Drag Handle */}
          <div className="flex justify-center pt-3 pb-2 flex-shrink-0">
            <div className="w-10 h-1 bg-gray-300 dark:bg-[#3a3152] rounded-full"></div>
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-4 pb-4 flex-shrink-0">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              Add Favorite Speakers
            </h2>
            <button
              onClick={handleClose}
              className="p-2 rounded-lg text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Content */}
          <div className="px-4 pb-6 flex-1 min-h-0 overflow-hidden">
            <ModalContent {...sharedProps} />
          </div>
        </div>
      </TooltipProvider>
    </>
  );
};
