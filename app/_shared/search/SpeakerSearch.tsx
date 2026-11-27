"use client";

import { forwardRef } from "react";
import { Search, Loader2, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import type { Profile } from "@/interfaces/petition";
import { generateDisplayName, getAvatarImageUrl, getInitials } from "@/utils/utils";
import { usePagedSearch, type SearchFieldRef } from "./usePagedSearch";

const SEARCH_LIMIT = 10;

function speakersUrl(q: string, page: number): string {
  const params = new URLSearchParams();
  params.append(q.startsWith("@") ? "x_handle" : "name", q);
  params.append("is_kol", "true");
  params.append("limit", String(SEARCH_LIMIT));
  params.append("page", String(page));
  return `/api/v2/profiles/search?${params.toString()}`;
}

function speakerRows(json: unknown): Profile[] | null {
  const body = json as { success?: boolean; data?: Profile[] } | null;
  return body?.success && body.data ? body.data : null;
}

export type SpeakerSearchRef = SearchFieldRef;

interface SpeakerSearchProps {
  onKOLSelect: (profile: Profile) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  dropdownClassName?: string;
  /** "on-dark": a dark glass field and panel, for a surface that is dark in both themes (onboarding). */
  variant?: "default" | "on-dark";
}

/**
 * Speaker type-ahead — production's `components/KOLSearch`, copied for the App
 * Router (same markup, classes, copy and `/api/v2/profiles/search?is_kol=true`
 * reads; a query starting with "@" searches handles). The search logic is the
 * shared `usePagedSearch`.
 */
export const SpeakerSearch = forwardRef<SpeakerSearchRef, SpeakerSearchProps>(function SpeakerSearch(
  {
    onKOLSelect,
    placeholder = "Search KOLs by name...",
    className = "",
    inputClassName = "",
    dropdownClassName = "",
    variant = "default",
  },
  ref,
) {
  const onDark = variant === "on-dark";
  const s = usePagedSearch<Profile>({
    minLength: 2,
    url: speakersUrl,
    rows: speakerRows,
    pageSize: SEARCH_LIMIT,
    failure: "Failed to search speakers",
    ref,
  });

  return (
    <div className={`relative ${className}`} ref={s.rootRef}>
      <div className="relative">
        <Search className={`absolute top-1/2 transform -translate-y-1/2 w-4 h-4 ${onDark ? "left-4 text-white/45" : "left-3 text-gray-400 dark:text-gray-500"}`} />
        <Input
          type="text"
          placeholder={placeholder}
          value={s.query}
          onChange={s.onChange}
          className={`pr-10 w-full ${
            onDark
              ? "h-12 pl-11 rounded-xl border border-white/[0.12] bg-white/[0.05] text-base text-white shadow-none placeholder:text-white/35 transition-[border-color,background-color,box-shadow] focus-visible:ring-0 focus:border-[#826bff] focus:bg-white/[0.07] focus:shadow-[0_0_0_4px_rgba(130,107,255,0.2)]"
              : "h-11 pl-10 transition-all bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 rounded-lg focus:ring-2 focus:ring-dld-violet/30 placeholder:text-gray-400 dark:placeholder:text-gray-600"
          } ${inputClassName}`}
        />
        {s.loading && <Loader2 className={`absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin ${onDark ? "text-[#a594ff]" : "text-dld-violet"}`} />}
      </div>

      {s.open && (
        <Card
          className={`absolute top-full left-0 right-0 mt-2 max-h-80 overflow-y-auto custom-scrollbar z-50 shadow-xl ${
            onDark
              ? "rounded-xl border-white/10 bg-[#141218]/95 text-white shadow-[0_24px_48px_-12px_rgba(0,0,0,0.75)] backdrop-blur-xl"
              : "border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#111] backdrop-blur-lg"
          } ${dropdownClassName}`}
        >
          <CardContent className="p-0">
            {s.loading && s.results.length === 0 ? (
              <div className={`p-4 text-center ${onDark ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                <Loader2 className="w-4 h-4 animate-spin mx-auto mb-2" />
                <p className="text-sm">Searching...</p>
              </div>
            ) : s.error ? (
              <div className="p-4 text-center text-red-500 dark:text-red-400">
                <p className="text-sm">Error: {s.error}</p>
              </div>
            ) : s.results.length === 0 && s.query.trim() ? (
              <div className={`p-6 text-center ${onDark ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>
                <User className={`w-10 h-10 mx-auto mb-3 ${onDark ? "text-dld-white/30" : "text-gray-300 dark:text-gray-600"}`} />
                <p className="font-medium mb-1">No speakers found for &ldquo;{s.query}&rdquo;</p>
                <p className={`text-xs ${onDark ? "text-dld-white/40" : "text-gray-400 dark:text-gray-500"}`}>Try a different name or check spelling</p>
              </div>
            ) : (
              <>
                <div className={`divide-y ${onDark ? "divide-dld-white/10" : "divide-gray-100 dark:divide-dld-white/[0.05]"}`}>
                  {s.results.map((profile) => {
                    const displayName = generateDisplayName(profile);
                    return (
                      <div
                        key={profile.id}
                        className={`p-3 cursor-pointer transition-colors ${onDark ? "hover:bg-dld-white/10" : "hover:bg-gray-50 dark:hover:bg-dld-white/[0.05]"}`}
                        onClick={() => onKOLSelect(s.select(profile))}
                      >
                        <div className="flex items-center gap-3">
                          <Avatar className="w-10 h-10">
                            <AvatarImage src={getAvatarImageUrl(profile.image_url || "") || undefined} alt={displayName} />
                            <AvatarFallback className="text-sm">{getInitials(displayName)}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <p className={`font-medium text-sm truncate ${onDark ? "text-dld-white" : "text-gray-900 dark:text-gray-100"}`}>{displayName}</p>
                            {profile.x_handle && <p className="text-xs truncate text-dld-violet">{profile.x_handle}</p>}
                            {profile.bio && (
                              <p className={`text-xs truncate mt-1 ${onDark ? "text-dld-white/60" : "text-gray-500 dark:text-gray-400"}`}>{profile.bio}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {s.hasMore && (
                  <button
                    onClick={s.loadMore}
                    disabled={s.loadingMore}
                    className={`w-full p-3 text-sm transition-colors ${
                      onDark
                        ? "text-dld-white/40 hover:text-dld-white/60 hover:bg-dld-white/5"
                        : "text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-400 dark:hover:text-gray-300 dark:hover:bg-dld-white/[0.05]"
                    } disabled:opacity-50`}
                  >
                    {s.loadingMore ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : "Load more"}
                  </button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
});
