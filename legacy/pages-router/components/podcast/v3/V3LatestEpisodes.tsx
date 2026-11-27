"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Play, Pause, Square, Clock, Calendar, Share2, Star, Sparkles, ChevronDown } from "lucide-react";
import type { RssEpisode } from "@/interfaces/podcast";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import type { V3Episode } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { mapRssToV3Episodes } from "./v3DataMappers";
import { EpisodeSaveButton } from "@/components/episode/EpisodeSaveButton";
import { episodeKeys } from "@/lib/queryKeys";

import Image from "next/image";
const PROCESSED_LIMIT = 6;

const PAGE_SIZE = 6;

interface V3LatestEpisodesProps {
  podcastId: string;
  /** Podcast page slug — required for cards to link through to episode pages. */
  podcastSlug?: string;
  feedUrl?: string | null;
  featuredGuids?: string[];
  podcastImage?: string;
  /** Pre-fetched RSS episodes from the parent — avoids a duplicate fetch on mount. */
  initialEpisodes?: RssEpisode[];
  onShare?: (context: ShareContext) => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
}

export function V3LatestEpisodes({ podcastId, podcastSlug, feedUrl, featuredGuids = [], podcastImage, initialEpisodes, onShare, titleOverride, subtitleOverride }: V3LatestEpisodesProps) {
  // Lazy initializers (not an effect): SSR (getServerSideProps -> renderToString)
  // never runs effects, so seeding `episodes` only inside the "seed from parent
  // data" effect below rendered an empty grid in the actual SSR HTML — a real
  // crawler/SEO regression, since the whole point of `initialEpisodes` is to put
  // real episode titles in the first response. Seeding here makes first render
  // (server AND client) already carry them; the effect still exists below for
  // the identity-changes-later case (podcastId/feedUrl change) and simply
  // reconfirms the same data on mount otherwise.
  const [episodes, setEpisodes] = useState<V3Episode[]>(() =>
    initialEpisodes && initialEpisodes.length > 0
      ? mapRssToV3Episodes(initialEpisodes.slice(0, PAGE_SIZE)).map((ep) => ({
          ...ep,
          isFeatured: featuredGuids.includes(ep.id),
        }))
      : []
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(() =>
    initialEpisodes ? initialEpisodes.length > PAGE_SIZE : false
  );
  const [isInitialLoading, setIsInitialLoading] = useState(!initialEpisodes);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Processed episodes (transcript ready + AI breakdown) fetched once. Their
  // guids auto-feature matching cards in the page grid, even if the admin never
  // manually featured them. TanStack — the page fetch stays on plain fetch.
  const { data: processedEpisodes } = useQuery({
    queryKey: episodeKeys.podcastProcessed(podcastId),
    queryFn: async (): Promise<RssEpisode[]> => {
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/episodes-rss?processed=1&limit=${PROCESSED_LIMIT}`
      );
      if (!res.ok) return [];
      const json = await res.json();
      return (json?.data?.episodes ?? []) as RssEpisode[];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const manualGuids = useMemo(() => new Set(featuredGuids), [featuredGuids]);
  const processedGuids = useMemo(
    () => new Set((processedEpisodes ?? []).map((e) => e.guid)),
    [processedEpisodes]
  );

  function mapAndMark(rss: RssEpisode[]): V3Episode[] {
    // Manual-featured only here; auto-feature (processed) is layered at render
    // so it reacts to the async processed fetch without re-fetching pages.
    return mapRssToV3Episodes(rss).map((ep) => ({ ...ep, isFeatured: manualGuids.has(ep.id) }));
  }

  async function fetchPage(pageNum: number) {
    const res = await fetch(`/api/v2/podcasts/${podcastId}/episodes-rss?page=${pageNum}&limit=${PAGE_SIZE}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.data as { episodes: RssEpisode[]; pagination: { has_more: boolean } };
  }

  // Seed from parent data when available, otherwise fetch
  useEffect(() => {
    if (initialEpisodes && initialEpisodes.length > 0) {
      const mapped = mapAndMark(initialEpisodes.slice(0, PAGE_SIZE));
      setEpisodes(mapped);
      setHasMore(initialEpisodes.length > PAGE_SIZE);
      setIsInitialLoading(false);
      return;
    }
    if (!feedUrl) { setIsInitialLoading(false); return; }
    let cancelled = false;
    setIsInitialLoading(true);
    fetchPage(1).then((data) => {
      if (cancelled) return;
      if (data) {
        setEpisodes(mapAndMark(data.episodes));
        setHasMore(data.pagination.has_more);
        setPage(1);
      }
      setIsInitialLoading(false);
    }).catch(() => { if (!cancelled) setIsInitialLoading(false); });
    return () => { cancelled = true; };
  }, [podcastId, feedUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadMore() {
    setIsLoadingMore(true);
    const nextPage = page + 1;
    const data = await fetchPage(nextPage).catch(() => null);
    if (data) {
      setEpisodes((prev) => [...prev, ...mapAndMark(data.episodes)]);
      setHasMore(data.pagination.has_more);
      setPage(nextPage);
    }
    setIsLoadingMore(false);
  }

  // Audio cleanup
  useEffect(() => { return () => { audioRef.current?.pause(); }; }, []);

  function handlePlay(ep: V3Episode) {
    if (!ep.listenUrl) return;
    if (playingId === ep.id) { audioRef.current?.pause(); setPlayingId(null); return; }
    audioRef.current?.pause();
    setPlayingId(null);
    setLoadingId(ep.id);
    const audio = new Audio(ep.listenUrl);
    audioRef.current = audio;
    audio.addEventListener("canplay", () => {
      setLoadingId(null);
      setPlayingId(ep.id);
      audio.play().catch(() => setPlayingId(null));
    }, { once: true });
    audio.addEventListener("ended", () => setPlayingId(null));
    audio.addEventListener("error", () => { setLoadingId(null); setPlayingId(null); });
    audio.load();
  }

  function handleStop() {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlayingId(null);
    setLoadingId(null);
  }

  // Featured-first ordering, applied only to what's currently rendered so
  // pagination is untouched. Stable: preserves incoming order within the
  // featured and non-featured groups (Array.prototype.sort is stable).
  const sortedEpisodes = useMemo(() => {
    const isFeat = (ep: V3Episode) => manualGuids.has(ep.id) || processedGuids.has(ep.id);
    return [...episodes].sort((a, b) => Number(isFeat(b)) - Number(isFeat(a)));
  }, [episodes, manualGuids, processedGuids]);

  // ── Skeleton ──
  if (isInitialLoading) {
    return (
      <V3SectionHeader title={titleOverride ?? "Latest Episodes"} subtitle={subtitleOverride ?? undefined} rightContent={<div />}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: PAGE_SIZE }).map((_, i) => (
            <div key={i} className="rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden animate-pulse">
              <div className="aspect-square bg-gray-100 dark:bg-dld-white/[0.05]" />
              <div className="p-4 space-y-2">
                <div className="h-3 bg-gray-100 dark:bg-dld-white/[0.05] rounded w-4/5" />
                <div className="h-3 bg-gray-100 dark:bg-dld-white/[0.05] rounded w-2/5" />
                <div className="h-3 bg-gray-100 dark:bg-dld-white/[0.05] rounded w-3/5 mt-2" />
              </div>
            </div>
          ))}
        </div>
      </V3SectionHeader>
    );
  }

  return (
    <V3SectionHeader
      title={titleOverride ?? "Latest Episodes"}
      subtitle={subtitleOverride ?? undefined}
      rightContent={
        <div className="flex items-center gap-2">
{/* <button className="text-xs text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button> */}
        </div>
      }
    >
      <div>
        <style>{`
          @keyframes epShimmer {
            0% { transform: translateX(-100%); }
            100% { transform: translateX(400%); }
          }
        `}</style>

        <div className="relative">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedEpisodes.map((ep) => {
            const isPlaying = playingId === ep.id;
            const isLoading = loadingId === ep.id;
            const episodeHref =
              podcastSlug && ep.slug ? `/podcasts/${podcastSlug}/episodes/${ep.slug}` : null;
            // Manual (amber "Featured") wins the badge; a processed-only episode
            // gets the violet "AI breakdown" badge. Either counts as featured
            // for the card ring + featured-first ordering.
            const isManualFeatured = manualGuids.has(ep.id);
            const isAutoFeatured = processedGuids.has(ep.id);
            const isFeatured = isManualFeatured || isAutoFeatured;
            return (
              <div
                key={ep.id}
                className={`relative rounded-xl dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] border shadow-sm dark:shadow-none overflow-hidden hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors group ${isFeatured ? "border-amber-300 dark:border-amber-600/40 ring-1 ring-amber-200/50 dark:ring-amber-700/30" : "border-gray-200 dark:border-dld-white/10"} ${episodeHref ? "cursor-pointer" : ""}`}
              >
                {/* Whole-card click-through to the episode page; interactive controls
                    (play/pause, save, share, title) sit at z-10+ so they stay clickable
                    above this. Duplicate of the title link, so hidden from the a11y tree. */}
                {episodeHref && (
                  <Link
                    href={episodeHref}
                    className="absolute inset-0 z-[1]"
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                )}
                {/* Thumbnail / Play area */}
                <div className="relative aspect-square bg-gradient-to-br from-dld-violet/20 to-dld-violet/5 flex items-center justify-center overflow-hidden">
                  {/* Episode artwork: RSS image or podcast image fallback, full-width, vertically centered */}
                  {(ep.artworkUrl || podcastImage) && (
                    <Image
                      src={ep.artworkUrl || podcastImage || ""}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 280px, 45vw"
                      className="object-cover"
                    />
                  )}
                  {/* Dim overlay so controls stay visible */}
                  <div className="absolute inset-0 bg-black/30" />
                  {isManualFeatured ? (
                    <div className="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/90 text-white text-[10px] font-medium">
                      <Star className="w-2.5 h-2.5 fill-white" />
                      Featured
                    </div>
                  ) : isAutoFeatured ? (
                    <div className="absolute top-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-dld-violet/90 text-white text-[10px] font-medium">
                      <Sparkles className="w-2.5 h-2.5 fill-white" />
                      AI breakdown
                    </div>
                  ) : null}
                  {ep.dbId && (
                    <div className="absolute top-2 right-2 z-10">
                      <EpisodeSaveButton
                        episodeId={ep.dbId}
                        kind="favorite"
                        surface="episode_card"
                      />
                    </div>
                  )}

                  {/* Shimmer loader */}
                  {isLoading && (
                    <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
                      <div
                        className="absolute inset-y-0 w-1/3"
                        style={{
                          background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.15) 50%, transparent 100%)",
                          animation: "epShimmer 1.8s ease-in-out infinite",
                        }}
                      />
                    </div>
                  )}

                  {/* Controls */}
                  {isPlaying ? (
                    <div className="relative flex items-center gap-2 z-10">
                      <button
                        onClick={() => { audioRef.current?.pause(); setPlayingId(null); }}
                        className="w-12 h-12 rounded-full bg-white/80 dark:bg-dld-white/10 dark:backdrop-blur flex items-center justify-center text-gray-900 dark:text-white hover:bg-white dark:hover:bg-dld-white/20 transition-colors"
                        title="Pause"
                      >
                        <Pause className="w-5 h-5" />
                      </button>
                      <button
                        onClick={handleStop}
                        className="w-8 h-8 rounded-full bg-white/60 dark:bg-dld-white/10 flex items-center justify-center text-gray-700 dark:text-white/70 hover:bg-white dark:hover:bg-dld-white/20 transition-colors"
                        title="Stop"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => handlePlay(ep)}
                      disabled={isLoading}
                      className="relative w-12 h-12 rounded-full bg-white/80 dark:bg-dld-white/10 dark:backdrop-blur flex items-center justify-center text-gray-900 dark:text-white hover:bg-white dark:hover:bg-dld-white/20 transition-colors group-hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed z-10"
                    >
                      {isLoading ? (
                        <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                      ) : (
                        <Play className="w-5 h-5 ml-0.5" />
                      )}
                    </button>
                  )}
                </div>

                {/* Info */}
                <div className="p-4">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2 mb-1">
                    {episodeHref ? (
                      <Link href={episodeHref} className="relative z-10 hover:text-dld-violet transition-colors">
                        {ep.title}
                      </Link>
                    ) : (
                      ep.title
                    )}
                  </p>
                  <p className="text-xs text-dld-violet mb-2">with {ep.guestName}</p>
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{ep.date}</span>
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{ep.duration}</span>
                    {/* Seeded per-episode taxonomy. Renders nothing when absent, which is
                        the normal case for an episode that was never DB-synced. Text variant
                        so it sits on the existing meta line instead of adding a row. */}
                    <TaxonomyChips categories={ep.categories} tags={ep.tags} max={2} variant="text" />
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <p className="text-xs text-gray-500 line-clamp-1 flex-1">{ep.description}</p>
                    <button
                      onClick={() => onShare?.({ type: "episode", title: ep.title, guestName: ep.guestName, date: ep.date, duration: ep.duration })}
                      className="relative z-10 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1 flex-shrink-0 ml-2"
                      title="Share"
                    >
                      <Share2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
          {hasMore && (
            <div className="absolute bottom-0 inset-x-0 h-14 bg-gradient-to-t from-white via-white/60 dark:from-[#0e0b16] dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
          )}
        </div>

        {/* Show more */}
        {hasMore && (
          <div className="flex justify-center mt-10 mb-8 relative z-10">
            <button
              onClick={loadMore}
              disabled={isLoadingMore}
              className="flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all disabled:opacity-60"
            >
              {isLoadingMore ? (
                <>
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  Loading...
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4" />
                  More
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </V3SectionHeader>
  );
}
