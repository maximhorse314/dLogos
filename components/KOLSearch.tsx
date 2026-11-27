import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from "react";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Loader2, User } from "lucide-react";
import { Profile } from "@/interfaces/petition";
import {
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
} from "@/utils/utils";

const SEARCH_LIMIT = 10;

interface KOLSearchProps {
  onKOLSelect: (profile: Profile) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  variant?: "default" | "gradient-bg";
}

export interface KOLSearchRef {
  clearSearch: () => void;
}

export const KOLSearch = forwardRef<KOLSearchRef, KOLSearchProps>(
  ({ onKOLSelect, placeholder = "Search KOLs by name...", className = "", inputClassName = "", dropdownClassName = "", variant = "default" }, ref) => {
    const isGradientBg = variant === "gradient-bg";
    const [searchQuery, setSearchQuery] = useState("");
    const [showDropdown, setShowDropdown] = useState(false);
    const [profiles, setProfiles] = useState<Profile[]>([]);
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
        setProfiles([]);
        setError(null);
        setPage(1);
        setHasMore(false);
      }
    }), []);

    // Debounced search
    useEffect(() => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      if (searchQuery.trim() && searchQuery.trim().length >= 2) {
        debounceTimerRef.current = setTimeout(async () => {
          setLoading(true);
          setError(null);
          setPage(1);
          try {
            const params = new URLSearchParams();
            if (searchQuery.trim().startsWith("@")) {
              params.append("x_handle", searchQuery.trim());
            } else {
              params.append("name", searchQuery.trim());
            }
            params.append("is_kol", "true");
            params.append("limit", String(SEARCH_LIMIT));
            params.append("page", "1");

            const response = await fetch(`/api/v2/profiles/search?${params.toString()}`);
            const data = await response.json();

            if (data.success && data.data) {
              const results: Profile[] = data.data;
              setProfiles(results);
              setHasMore(results.length === SEARCH_LIMIT);
            } else {
              setProfiles([]);
              setHasMore(false);
            }
            setShowDropdown(true);
          } catch (err) {
            console.error("Error searching speakers:", err);
            setError("Failed to search speakers");
            setProfiles([]);
          } finally {
            setLoading(false);
          }
        }, 300);
      } else {
        setProfiles([]);
        setShowDropdown(false);
        setHasMore(false);
      }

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
        const params = new URLSearchParams();
        if (searchQuery.trim().startsWith("@")) {
          params.append("x_handle", searchQuery.trim());
        } else {
          params.append("name", searchQuery.trim());
        }
        params.append("is_kol", "true");
        params.append("limit", String(SEARCH_LIMIT));
        params.append("page", String(nextPage));

        const response = await fetch(`/api/v2/profiles/search?${params.toString()}`);
        const data = await response.json();
        const more: Profile[] = data?.data || [];
        setProfiles(prev => [...prev, ...more]);
        setPage(nextPage);
        setHasMore(more.length === SEARCH_LIMIT);
      } catch (err) {
        console.error("Error loading more speakers:", err);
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

    const handleKOLSelect = (profile: Profile) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      setSearchQuery("");
      setShowDropdown(false);
      setProfiles([]);
      onKOLSelect(profile);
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
                : "bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 rounded-lg focus:ring-2 focus:ring-dld-violet/30 placeholder:text-gray-400 dark:placeholder:text-gray-600"
            } ${inputClassName}`}
          />
          {loading && (
            <Loader2 className={`absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin ${isGradientBg ? "text-dld-violet" : "text-dld-violet"}`} />
          )}
        </div>

        {/* Dropdown */}
        {showDropdown && (
          <Card className={`absolute top-full left-0 right-0 mt-2 max-h-80 overflow-y-auto custom-scrollbar z-50 shadow-xl ${
            isGradientBg
              ? "border-dld-white/20 bg-dld-black/95 backdrop-blur-lg"
              : "border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#111] backdrop-blur-lg"
          } ${dropdownClassName}`}>
            <CardContent className="p-0">
              {loading && profiles.length === 0 ? (
                <div className={`p-4 text-center ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                  <Loader2 className="w-4 h-4 animate-spin mx-auto mb-2" />
                  <p className="text-sm">Searching...</p>
                </div>
              ) : error ? (
                <div className="p-4 text-center text-red-500 dark:text-red-400">
                  <p className="text-sm">Error: {error}</p>
                </div>
              ) : profiles.length === 0 && searchQuery.trim() ? (
                <div className={`p-6 text-center ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                  <User className={`w-10 h-10 mx-auto mb-3 ${isGradientBg ? "text-dld-white/30" : "text-gray-300 dark:text-gray-600"}`} />
                  <p className="font-medium mb-1">No speakers found for &ldquo;{searchQuery}&rdquo;</p>
                  <p className={`text-xs ${isGradientBg ? "text-dld-white/40" : "text-gray-400 dark:text-gray-500"}`}>Try a different name or check spelling</p>
                </div>
              ) : (
                <>
                  <div className={`divide-y ${isGradientBg ? "divide-dld-white/10" : "divide-gray-100 dark:divide-dld-white/[0.05]"}`}>
                    {profiles.map((profile) => {
                      const displayName = generateDisplayName(profile);

                      return (
                        <div
                          key={profile.id}
                          className={`p-3 cursor-pointer transition-colors ${
                            isGradientBg
                              ? "hover:bg-dld-white/10"
                              : "hover:bg-gray-50 dark:hover:bg-dld-white/[0.05]"
                          }`}
                          onClick={() => handleKOLSelect(profile)}
                        >
                          <div className="flex items-center gap-3">
                            <Avatar className="w-10 h-10">
                              <AvatarImage
                                src={getAvatarImageUrl(profile.image_url || "") || undefined}
                                alt={displayName}
                              />
                              <AvatarFallback className="text-sm">
                                {getInitials(displayName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex-1 min-w-0">
                              <p className={`font-medium text-sm truncate ${isGradientBg ? "text-dld-white" : "text-gray-900 dark:text-gray-100"}`}>{displayName}</p>
                              {profile.x_handle && (
                                <p className={`text-xs truncate ${isGradientBg ? "text-dld-violet" : "text-dld-violet"}`}>
                                  {profile.x_handle}
                                </p>
                              )}
                              {profile.bio && (
                                <p className={`text-xs truncate mt-1 ${isGradientBg ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                                  {profile.bio}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {hasMore && (
                    <button
                      onClick={loadMore}
                      disabled={loadingMore}
                      className={`w-full p-3 text-sm transition-colors ${
                        isGradientBg
                          ? "text-dld-white/40 hover:text-dld-white/60 hover:bg-dld-white/5"
                          : "text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-gray-300 dark:hover:bg-dld-white/[0.05]"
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

KOLSearch.displayName = "KOLSearch";
