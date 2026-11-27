import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from "react";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Loader2, Podcast as PodcastIcon } from "lucide-react";
import { Podcast } from "@/interfaces/podcast";
import { PodcastImage } from "@/components/ui/PodcastImage";

const SEARCH_LIMIT = 10;

interface PodcastSearchProps {
  onPodcastSelect: (podcast: Podcast) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  variant?: "default" | "gradient-bg";
}

export interface PodcastSearchRef {
  clearSearch: () => void;
}

export const PodcastSearch = forwardRef<PodcastSearchRef, PodcastSearchProps>(
  ({ onPodcastSelect, placeholder = "Search podcasts by name...", className = "", inputClassName = "", dropdownClassName = "", variant = "default" }, ref) => {
    const isGradientBg = variant === "gradient-bg";
    const [searchQuery, setSearchQuery] = useState("");
    const [showDropdown, setShowDropdown] = useState(false);
    const [podcasts, setPodcasts] = useState<Podcast[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Expose clear function to parent via ref
    useImperativeHandle(ref, () => ({
      clearSearch: () => {
        setSearchQuery("");
        setShowDropdown(false);
        setPodcasts([]);
        setError(null);
        setPage(1);
        setHasMore(false);
      }
    }), []);

    // Debounced search
    useEffect(() => {
      // Clear existing timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      if (searchQuery.trim()) {
        debounceTimerRef.current = setTimeout(async () => {
          setLoading(true);
          setError(null);
          setPage(1);
          try {
            const response = await fetch(`/api/v2/podcasts?search=${encodeURIComponent(searchQuery)}&limit=${SEARCH_LIMIT}`);
            const data = await response.json();

            if (data.success && data.data?.podcasts) {
              setPodcasts(data.data.podcasts);
              setHasMore(data.data.podcasts.length === SEARCH_LIMIT);
            } else {
              setPodcasts([]);
              setHasMore(false);
            }
            setShowDropdown(true);
          } catch (err) {
            console.error("Error searching podcasts:", err);
            setError("Failed to search podcasts");
            setPodcasts([]);
          } finally {
            setLoading(false);
          }
        }, 300);
      } else {
        setPodcasts([]);
        setShowDropdown(false);
        setHasMore(false);
      }

      // Cleanup function
      return () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
      };
    }, [searchQuery]);

    const loadMore = useCallback(async () => {
      if (loadingMore || !searchQuery.trim()) return;
      setLoadingMore(true);
      try {
        const nextPage = page + 1;
        const response = await fetch(`/api/v2/podcasts?search=${encodeURIComponent(searchQuery)}&limit=${SEARCH_LIMIT}&page=${nextPage}`);
        const data = await response.json();
        const more: Podcast[] = data?.data?.podcasts || [];
        setPodcasts(prev => [...prev, ...more]);
        setPage(nextPage);
        setHasMore(more.length === SEARCH_LIMIT);
      } catch (err) {
        console.error("Error loading more podcasts:", err);
      } finally {
        setLoadingMore(false);
      }
    }, [loadingMore, searchQuery, page]);

    // Handle clicks outside dropdown
    useEffect(() => {
      function handleClickOutside(event: MouseEvent) {
        if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
          setShowDropdown(false);
        }
      }

      document.addEventListener("mousedown", handleClickOutside);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
      };
    }, []);

    const handlePodcastSelect = (podcast: Podcast) => {
      // Clear debounce timer to prevent dropdown from reopening
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      setSearchQuery("");
      setShowDropdown(false);
      setPodcasts([]);
      onPodcastSelect(podcast);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setSearchQuery(value);

      if (!value.trim()) {
        setShowDropdown(false);
      }
    };

    return (
      <div className={`relative ${className}`} ref={dropdownRef}>
        <div className="relative">
          <Search className={`absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 ${isGradientBg ? "text-dld-darkGrey" : "text-gray-400 dark:text-gray-500"}`} />
          <Input
            ref={inputRef}
            type="text"
            placeholder={placeholder}
            value={searchQuery}
            onChange={handleInputChange}
            className={`pl-10 pr-10 h-11 w-full transition-all ${
              isGradientBg
                ? "bg-dld-white/90 text-dld-black border-0 rounded-full placeholder:text-dld-darkGrey/60 focus:ring-2 focus:ring-dld-white/50"
                : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg focus:border-purple-400 dark:focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-500/30 placeholder:text-gray-400 dark:placeholder:text-gray-500"
            } ${inputClassName}`}
          />
          {loading && (
            <Loader2 className={`absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin ${isGradientBg ? "text-dld-violet" : "text-purple-500"}`} />
          )}
        </div>

        {/* Dropdown */}
        {showDropdown && (
          <Card className={`absolute top-full left-0 right-0 mt-2 max-h-80 overflow-y-auto z-50 shadow-xl ${
            isGradientBg
              ? "border-dld-white/20 bg-dld-black/95 backdrop-blur-lg"
              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
          } ${dropdownClassName}`}>
            <CardContent className="p-0">
              {loading && podcasts.length === 0 ? (
                <div className={`p-4 text-center ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                  <Loader2 className="w-4 h-4 animate-spin mx-auto mb-2" />
                  <p className="text-sm">Searching...</p>
                </div>
              ) : error ? (
                <div className="p-4 text-center text-red-500 dark:text-red-400">
                  <p className="text-sm">Error: {error}</p>
                </div>
              ) : podcasts.length === 0 && searchQuery.trim() ? (
                <div className={`p-6 text-center ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                  <PodcastIcon className={`w-10 h-10 mx-auto mb-3 ${isGradientBg ? "text-dld-white/30" : "text-gray-300 dark:text-gray-600"}`} />
                  <p className="font-medium mb-1">No podcasts found for &ldquo;{searchQuery}&rdquo;</p>
                  <p className={`text-xs ${isGradientBg ? "text-dld-white/40" : "text-gray-400 dark:text-gray-500"}`}>Try a different name or check spelling</p>
                </div>
              ) : (
                <>
                  <div className={`divide-y ${isGradientBg ? "divide-dld-white/10" : "divide-gray-100 dark:divide-gray-800"}`}>
                    {podcasts.map((podcast) => (
                      <div
                        key={podcast.id}
                        className={`p-3 cursor-pointer transition-colors ${
                          isGradientBg
                            ? "hover:bg-dld-white/10"
                            : "hover:bg-gray-50 dark:hover:bg-gray-800/50"
                        }`}
                        onClick={() => handlePodcastSelect(podcast)}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 ${isGradientBg ? "bg-dld-white/10" : "bg-gray-100 dark:bg-gray-800"}`}>
                            <PodcastImage
                              src={podcast.image_url || ""}
                              alt={podcast.name || "Podcast"}
                              width={40}
                              height={40}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`font-medium text-sm truncate ${isGradientBg ? "text-dld-white" : "text-gray-900 dark:text-gray-100"}`}>
                              {podcast.name}
                            </p>
                            {podcast.description && (
                              <p className={`text-xs truncate mt-1 ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                                {podcast.description.replace(/<[^>]*>/g, "")}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {hasMore && (
                    <button
                      onClick={loadMore}
                      disabled={loadingMore}
                      className={`w-full p-3 text-sm transition-colors ${
                        isGradientBg
                          ? "text-dld-white/40 hover:text-dld-white/60 hover:bg-dld-white/5"
                          : "text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-gray-300 dark:hover:bg-gray-800/50"
                      } disabled:opacity-50`}
                    >
                      {loadingMore ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : "Load more"}
                    </button>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }
);

PodcastSearch.displayName = "PodcastSearch";
