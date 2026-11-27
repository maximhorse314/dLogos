"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { Suspense, use, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Headphones, Heart, Loader2, MessageSquare, Search, Sparkles, TrendingUp, Users, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { KOL } from "@/interfaces/kol";
import type { Profile } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import { formatCompactNumber, generateDisplayName, getAvatarImageUrl, getInitials } from "@/utils/utils";
import { usePodcastFavorite, useSpeakerFavorite } from "@/app/_shared/favorites/hooks";
import { forgetJson, useJson } from "@/app/_shared/islands/useJson";
import { ResponsiveModal } from "@/app/_shared/islands/dialogs/ResponsiveModal";
import { FavoriteButton } from "@/app/_shared/primitives/FavoriteButton";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { loadFavoritePodcastChoices, loadFavoriteSpeakerChoices } from "../../../_lib/favoriteListActions";
import type { DialogProps } from "./types";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * The owner's "Add" on the Podcasts and Speakers quadrants — the App Router
 * copies of `components/profile/AddFavoritePodcastModal.tsx` and
 * `AddFavoriteSpeakerModal.tsx` (same markup, classes and copy). A new
 * favourite refreshes the page so the quadrant shows it.
 *
 * What changed: no SWR. The default lists (the most-nominated shows; the KOLs by audience and by
 * votes) are Server Actions read when a dialog opens, inside `<Suspense>` with the card skeletons;
 * the typed search stays on the GET typeaheads (`/api/v2/podcasts?search=`,
 * `/api/v2/profiles/search`) through `useJson`, and each
 * card's star is the shared favourites hooks (`app/_shared/favorites/hooks`:
 * the same favourite routes, toasts, captures and window events as
 * `usePodcastFavorite` / `useKOLFavorite`). The page refreshes after the write
 * lands (the original fired it as the write started). Artwork and avatars go
 * through the image proxy.
 */

// ─── Shared ────────────────────────────────────────────────────────────────

type Envelope<T> = { success?: boolean; data?: T; error?: string };

/** `useJson` over an envelope route: a `success: false` body is an error, as the SWR fetchers threw. */
function useEnvelope<T>(url: string | null, ttlMs: number, refreshOn?: string) {
  const { data, error, isLoading } = useJson<Envelope<T>>(url, { ttlMs, refreshOn });
  const failed = error ?? (data && !data.success ? new Error(data.error || "Request failed") : undefined);
  return { data: failed ? undefined : data?.data, error: failed ?? null, isLoading };
}

/** A dialog's default list, read once per minute per tab (a promise cached outside render, for `use`). */
function cachedRead<T>(read: () => Promise<T>, ttlMs: number): { get: () => Promise<T>; reset: () => void } {
  let entry: { at: number; promise: Promise<T> } | null = null;
  return {
    get: () => {
      if (!entry || Date.now() - entry.at > ttlMs) entry = { at: Date.now(), promise: read() };
      return entry.promise;
    },
    reset: () => {
      entry = null;
    },
  };
}

const podcastChoices = cachedRead(() => loadFavoritePodcastChoices({}), 60_000);
const speakerChoices = cachedRead(() => loadFavoriteSpeakerChoices({}), 60_000);

function PopularPodcasts({ children }: { children: (podcasts: Podcast[], failed: boolean) => ReactNode }) {
  const result = use(podcastChoices.get());
  return children(result.success ? result.data.slice(0, 10) : [], !result.success);
}

function SpeakerChoices({ children }: { children: (lists: { trending: KOL[]; nominated: KOL[] } | null) => ReactNode }) {
  const result = use(speakerChoices.get());
  return children(result.success ? result.data : null);
}

// ─── Podcasts ──────────────────────────────────────────────────────────────

const stripHtml = (html: string): string => (html ? html.replace(/<[^>]*>/g, "").trim() : "");

const GLASS_CARD =
  "rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10";
const GLASS_CARD_HOVER =
  "hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300";

/** The podcast typeahead, ten results. */
function podcastsUrl(search: string): string | null {
  return search ? `/api/v2/podcasts?${new URLSearchParams({ limit: "10", search }).toString()}` : null;
}

/** Retry re-reads the list (the original's `mutate()`). */
const PODCASTS_RETRY_EVENT = "add-podcast-dialog:retry";

function PodcastCard({ podcast, onFavoriteToggle }: { podcast: Podcast; onFavoriteToggle: () => void }) {
  const { isFavorited, isPending, toggleFavorite } = usePodcastFavorite(podcast.id);

  return (
    <div className={`${GLASS_CARD} ${GLASS_CARD_HOVER} relative p-4`}>
      <div className="flex items-start gap-3">
        <ShowArtwork name={podcast.name} src={podcast.image_url} alt="" width={46} frameClassName="h-14 w-14" />

        <div className="flex-1 min-w-0 pr-8">
          <h3 className="font-semibold text-sm text-gray-900 dark:text-white line-clamp-2 mb-1">{podcast.name || "Unnamed Podcast"}</h3>
          {podcast.description && <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-2">{stripHtml(podcast.description)}</p>}
          <div className="flex items-center gap-2">
            {podcast.total_episodes_count ? (
              <Badge variant="secondary" className="text-xs bg-gray-100 dark:bg-dld-white/[0.05] text-gray-600 dark:text-gray-400 border-0">
                {podcast.total_episodes_count} episodes
              </Badge>
            ) : null}
            {podcast.categories && podcast.categories.length > 0 && (
              <Badge variant="outline" className="text-xs border-dld-violet/30 text-dld-violet">
                {podcast.categories[0]}
              </Badge>
            )}
          </div>
        </div>

        <div className="absolute top-3 right-3">
          <FavoriteButton
            handleClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void toggleFavorite(podcast.name).then(onFavoriteToggle);
            }}
            isLoading={isPending}
            isFavorited={isFavorited}
          />
        </div>
      </div>
    </div>
  );
}

function PodcastCardSkeleton() {
  return (
    <div className={`${GLASS_CARD} p-4`}>
      <div className="flex items-start gap-3">
        <Skeleton className="w-14 h-14 rounded-lg" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-1/2" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-12" />
          </div>
        </div>
        <Skeleton className="w-6 h-6 rounded" />
      </div>
    </div>
  );
}

export function AddPodcastDialog({ onClose }: DialogProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(searchTerm), 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const [, setRetry] = useState(0);
  const query = debounced.trim();
  const { data, error, isLoading } = useEnvelope<{ podcasts?: Podcast[] }>(podcastsUrl(query), 30_000, PODCASTS_RETRY_EVENT);
  const podcasts = (data?.podcasts ?? []).slice(0, 10);
  const isSearching = query.length > 0 && isLoading;
  const retry = () => {
    if (!query) {
      podcastChoices.reset();
      setRetry((n) => n + 1);
      return;
    }
    forgetJson((url) => url.startsWith("/api/v2/podcasts?"));
    window.dispatchEvent(new Event(PODCASTS_RETRY_EVENT));
  };
  const skeleton = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pr-2">
      {Array.from({ length: 6 }).map((_, index) => (
        <PodcastCardSkeleton key={index} />
      ))}
    </div>
  );
  const list = (shown: Podcast[], failed: boolean) =>
    failed ? (
      <div className="text-center py-8 pr-2">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dld-violet/10 flex items-center justify-center">
          <Headphones className="w-8 h-8 text-dld-violet/50" />
        </div>
        <p className="text-gray-500 dark:text-gray-400 mb-3">Failed to load podcasts. Please try again.</p>
        <Button variant="outline" size="sm" onClick={retry} className="border-dld-violet/30 text-dld-violet hover:bg-dld-violet/10">
          Retry
        </Button>
      </div>
    ) : shown.length === 0 ? (
      <div className="text-center py-8 pr-2">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-dld-violet/10 flex items-center justify-center">
          <Headphones className="w-8 h-8 text-dld-violet/50" />
        </div>
        <p className="text-gray-500 dark:text-gray-400">{query ? "No podcasts found. Try a different search term." : "No podcasts available at the moment."}</p>
      </div>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 pr-2">
        {shown.map((podcast) => (
          <PodcastCard key={podcast.id} podcast={podcast} onFavoriteToggle={() => refreshPage(router)} />
        ))}
      </div>
    );

  return (
    <>
      <ResponsiveModal isOpen onClose={onClose} title="Add Favorite Podcasts" maxWidth="max-w-2xl xl:max-w-4xl">
        <TooltipProvider>
          <div className="flex flex-col px-6 pb-6" style={{ maxHeight: "calc(80vh - 80px)", minHeight: "300px" }}>
            <div className="relative mb-4 flex-shrink-0">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-600" />
              <input
                type="text"
                placeholder="Search for podcasts..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-11 pl-11 pr-10 rounded-lg bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-dld-violet/30 transition-colors"
              />
              {searchTerm && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchTerm("");
                    setDebounced("");
                  }}
                  className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-gray-200 dark:hover:bg-dld-white/[0.05]"
                >
                  <X className="w-4 h-4 text-gray-500" />
                </Button>
              )}
            </div>

            <div className="flex items-center justify-between mb-4 flex-shrink-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">{query ? `Search results for "${debounced}"` : "Popular Podcasts"}</h3>
                {isSearching && <Loader2 className="w-4 h-4 animate-spin text-dld-violet" />}
              </div>
              {query && podcasts.length > 0 && (
                <Badge className="bg-dld-violet/10 text-dld-violet border-0">
                  {podcasts.length} podcast{podcasts.length !== 1 ? "s" : ""}
                </Badge>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 pr-2 -mr-2">
              {query ? (
                isLoading && !podcasts.length ? skeleton : list(podcasts, Boolean(error))
              ) : (
                <Suspense fallback={skeleton}>
                  <PopularPodcasts>{list}</PopularPodcasts>
                </Suspense>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-gray-200 dark:border-dld-white/10 flex-shrink-0">
              <Button onClick={onClose} className="bg-dld-violet hover:bg-dld-violet/90 text-white border-0">
                Done
              </Button>
            </div>
          </div>
        </TooltipProvider>
      </ResponsiveModal>
      <LazyToaster />
    </>
  );
}

// ─── Speakers ──────────────────────────────────────────────────────────────

type SpeakerTab = "trending" | "nominated" | "newest";

function SpeakerCard({ kol, onFavoriteToggle }: { kol: KOL; onFavoriteToggle: () => void }) {
  const displayName = generateDisplayName(kol);
  const { isFavorited, isLoading, toggleFavorite } = useSpeakerFavorite(kol.slug || kol.x_handle || "");
  const avatar = getAvatarImageUrl(kol.image_url);

  return (
    <Card className="relative transition-all duration-200 bg-white dark:bg-[#171226] border border-gray-200 dark:border-[#251d3a] hover:border-purple-500/50 dark:hover:border-purple-500/50 hover:shadow-md">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <Avatar className="w-14 h-14 ring-2 ring-purple-500/20">
            <AvatarImage src={avatar ? imageUrlOr(avatar) : ""} alt={displayName} className="object-cover" />
            <AvatarFallback className="bg-gradient-to-br from-purple-500/20 to-blue-500/20 text-purple-600 dark:text-purple-400">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 min-w-0 pr-8">
            <h3 className="font-semibold text-sm text-gray-900 dark:text-white truncate mb-1">{displayName}</h3>
            {kol.x_handle && <p className="text-xs text-purple-600 dark:text-purple-400 mb-1">{kol.x_handle}</p>}
            <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-2">{kol.bio || "No bio available"}</p>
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
                handleClick={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  await toggleFavorite();
                  onFavoriteToggle();
                }}
                isLoading={isLoading}
                isFavorited={isFavorited}
              />
            </TooltipProvider>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function SpeakerCardSkeleton() {
  return (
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
}

function SpeakerSection({ speakers, loading, error, onFavoriteToggle }: { speakers: KOL[]; loading: boolean; error: string | null; onFavoriteToggle: () => void }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <SpeakerCardSkeleton key={index} />
        ))}
      </div>
    );
  }
  if (error || speakers.length === 0) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-purple-500/10 to-blue-500/10 flex items-center justify-center">
          <Users className="w-8 h-8 text-purple-500/50" />
        </div>
        <p className="text-gray-500 dark:text-gray-400">{error ? "Error loading speakers. Please try again." : "No speakers found."}</p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {speakers.slice(0, 8).map((speaker) => (
        <SpeakerCard key={speaker.x_handle} kol={speaker} onFavoriteToggle={onFavoriteToggle} />
      ))}
    </div>
  );
}

const TAB_TRIGGER =
  "flex items-center gap-1.5 text-xs sm:text-sm rounded-lg data-[state=active]:bg-purple-600 data-[state=active]:text-white data-[state=inactive]:text-gray-600 dark:data-[state=inactive]:text-gray-400";

/** Search results as KOLs, ordered for the tab (`getSortedSearchResults`). */
function sortedResults(results: Profile[], tab: SpeakerTab): KOL[] {
  const kols: KOL[] = results.map((profile) => ({ ...profile, pledge_amount: 0, votes_count: 0, podcasts_count: 0 }) as KOL);
  switch (tab) {
    case "trending":
      return kols.sort((a, b) => (b.x_follower_count || 0) - (a.x_follower_count || 0));
    case "nominated":
      return kols.sort((a, b) => (b.podcasts_count || 0) - (a.podcasts_count || 0));
    case "newest":
      return kols.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  }
}

export function AddSpeakerDialog({ onClose }: DialogProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SpeakerTab>("trending");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchName, setSearchName] = useState("");
  const debounceRef = useRef<number | null>(null);

  // The three tabs' lists are read when the dialog opens (`SpeakerChoices`; "New" is the audience list, as in the original).
  const search = useEnvelope<Profile[]>(
    searchName ? `/api/v2/profiles/search?${new URLSearchParams({ name: searchName, is_kol: "true" }).toString()}` : null,
    30_000,
  );
  const isSearchMode = searchName.length > 0;

  const refresh = () => refreshPage(router);
  // Closing refreshes too (the original's `onFavoriteAdded` on close).
  const handleClose = () => {
    refreshPage(router);
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      refreshPage(router);
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router, onClose]);

  useEffect(() => {
    const scrollY = window.scrollY;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const body = document.body.style;
    body.position = "fixed";
    body.top = `-${scrollY}px`;
    body.width = "100%";
    body.paddingRight = `${scrollbarWidth}px`;
    body.overflow = "hidden";
    return () => {
      body.position = "";
      body.top = "";
      body.width = "";
      body.paddingRight = "";
      body.overflow = "";
      window.scrollTo(0, scrollY);
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, []);

  const onSearchChange = (value: string) => {
    setSearchQuery(value);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => setSearchName(value.trim()), 300);
  };
  const clearSearch = () => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    setSearchQuery("");
    setSearchName("");
  };

  const section = (tab: "trending" | "nominated") =>
    isSearchMode ? (
      <SpeakerSection
        speakers={sortedResults(search.data ?? [], activeTab)}
        loading={search.isLoading}
        error={search.error?.message ?? null}
        onFavoriteToggle={refresh}
      />
    ) : (
      <Suspense fallback={<SpeakerSection speakers={[]} loading error={null} onFavoriteToggle={refresh} />}>
        <SpeakerChoices>
          {(lists) => <SpeakerSection speakers={lists?.[tab] ?? []} loading={false} error={lists ? null : "failed"} onFavoriteToggle={refresh} />}
        </SpeakerChoices>
      </Suspense>
    );

  const content = (
    <div className="flex flex-col h-full">
      <div className="relative mb-4 flex-shrink-0">
        <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-[#635a6e]" />
        <Input
          type="text"
          placeholder="Search speakers by name..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-11 pr-10 h-11 rounded-xl border-gray-200 dark:border-[#3a3152] bg-gray-50 dark:bg-[#0e0b16] text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-[#635a6e] focus:ring-purple-500/20 focus:border-purple-500/50"
        />
        {searchQuery && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearSearch}
            className="absolute right-2 top-1/2 transform -translate-y-1/2 h-8 w-8 p-0 hover:bg-gray-200 dark:hover:bg-[#251d3a]"
          >
            <X className="w-4 h-4 text-gray-500" />
          </Button>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SpeakerTab)} className="flex-1 min-h-0 flex flex-col">
        <TabsList className="grid w-full grid-cols-3 bg-gray-100 dark:bg-[#251d3a] p-1 rounded-xl flex-shrink-0">
          <TabsTrigger value="trending" className={TAB_TRIGGER}>
            <TrendingUp className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Trending</span>
            <span className="sm:hidden">Top</span>
          </TabsTrigger>
          <TabsTrigger value="nominated" className={TAB_TRIGGER}>
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Most Nominated</span>
            <span className="sm:hidden">Nominated</span>
          </TabsTrigger>
          <TabsTrigger value="newest" className={TAB_TRIGGER}>
            <Sparkles className="w-3.5 h-3.5" />
            <span>New</span>
          </TabsTrigger>
        </TabsList>

        <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 mt-4">
          <TabsContent value="trending" className="mt-0 h-full">
            {section("trending")}
          </TabsContent>
          <TabsContent value="nominated" className="mt-0 h-full">
            {section("nominated")}
          </TabsContent>
          <TabsContent value="newest" className="mt-0 h-full">
            {section("trending")}
          </TabsContent>
        </div>
      </Tabs>

      <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-gray-200 dark:border-[#251d3a] flex-shrink-0">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Don&rsquo;t see a speaker?{" "}
          <a
            href="https://tally.so/r/w20BZb"
            target="_blank"
            rel="noopener noreferrer"
            className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 underline"
          >
            Add them
          </a>
        </p>
        <Button onClick={handleClose} className="bg-purple-600 hover:bg-purple-700 text-white border-0">
          Done
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity" onClick={handleClose} />

      <TooltipProvider>
        <div className="hidden sm:flex fixed inset-0 z-50 items-center justify-center p-4">
          <div
            className="bg-white dark:bg-[#171226] rounded-2xl shadow-2xl max-w-2xl xl:max-w-4xl w-full h-[80vh] max-h-[600px] min-h-[400px] overflow-hidden flex flex-col border border-gray-200 dark:border-[#251d3a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-[#251d3a] flex-shrink-0">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">Add Favorite Speakers</h2>
              <button
                onClick={handleClose}
                className="p-2 rounded-lg text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-900 dark:hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 flex-1 min-h-0 overflow-hidden">{content}</div>
          </div>
        </div>

        <div className="sm:hidden fixed inset-x-0 bottom-0 z-50 bg-white dark:bg-[#171226] rounded-t-3xl shadow-2xl animate-in slide-in-from-bottom duration-300 flex flex-col h-[85vh] max-h-[85vh] border-t border-gray-200 dark:border-[#251d3a]">
          <div className="flex justify-center pt-3 pb-2 flex-shrink-0">
            <div className="w-10 h-1 bg-gray-300 dark:bg-[#3a3152] rounded-full"></div>
          </div>
          <div className="flex items-center justify-between px-4 pb-4 flex-shrink-0">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Add Favorite Speakers</h2>
            <button onClick={handleClose} className="p-2 rounded-lg text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="px-4 pb-6 flex-1 min-h-0 overflow-hidden">{content}</div>
        </div>
      </TooltipProvider>
      <LazyToaster />
    </>
  );
}
