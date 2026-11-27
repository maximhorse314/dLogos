"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import { listPodcastEpisodesAction } from "@/app/_shared/admin/episodeActions";
import type { RssEpisode } from "@/interfaces/podcast";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 250;

interface Pagination {
  page: number;
  limit: number;
  total_count: number;
  total_pages: number;
  has_more: boolean;
}

export interface EpisodeSearchPickerProps {
  podcastId: string;
  selectedTitle: string;
  // Full RssEpisode is exposed (rather than just title/guid) so callers can
  // capture the snapshot needed for `featured_episode_snapshot` on save —
  // re-fetching the RSS feed at save time would be lossy because the modal's
  // search results are paginated.
  onSelect: (episode: RssEpisode) => void;
  disabled?: boolean;
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/**
 * Slick episode picker that pulls the podcast's episodes through
 * `listPodcastEpisodesAction` (synced rows, else the live feed). The search bar
 * opens a collapsed results section beneath itself; results are paginated
 * server-side. The typed query only resets the page: the list is not filtered by
 * it (docs/features/episodes/tech-debt.md).
 */
export function EpisodeSearchPicker(props: EpisodeSearchPickerProps) {
  const [open, setOpen] = useState(false);
  const [rawQuery, setRawQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ episodes: RssEpisode[]; pagination: Pagination } | null>(null);
  // The read in flight is the one whose key has not settled yet (no loading flag set in an effect).
  const requestKey = open && props.podcastId ? `${props.podcastId}:${page}:${debouncedQuery}` : null;
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const loading = requestKey !== null && settled?.key !== requestKey;
  const error = requestKey !== null && settled?.key === requestKey ? settled.error : null;
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Debounce the query — also reset to page 1 when the query changes.
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(rawQuery.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [rawQuery]);

  // Fetch episodes whenever the picker is open and (query OR page) changes.
  useEffect(() => {
    if (!requestKey || !props.podcastId) return;
    let cancelled = false;
    listPodcastEpisodesAction({ podcastId: props.podcastId, page, limit: PAGE_SIZE }).then((result) => {
      if (cancelled) return;
      if (result.success) setData(result.data);
      setSettled({ key: requestKey, error: result.success ? null : result.message });
    });
    return () => { cancelled = true; };
  }, [requestKey, page, props.podcastId]);

  // Click-outside to collapse the results.
  useEffect(() => {
    if (!open) return;
    const handler = (ev: MouseEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const totalPages = data?.pagination.total_pages ?? 0;
  const showPagination = open && totalPages > 1;

  const inputValue = open ? rawQuery : (props.selectedTitle || rawQuery);

  return (
    <div ref={containerRef} className="space-y-2">
      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={inputValue}
          onChange={(ev) => { setRawQuery(ev.target.value); if (!open) setOpen(true); }}
          onFocus={() => setOpen(true)}
          disabled={props.disabled}
          placeholder={props.selectedTitle ? props.selectedTitle : "Search the podcast feed for an episode…"}
          className="h-10 w-full rounded-lg border bg-background pl-10 pr-20 text-sm transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-ring placeholder:text-muted-foreground/70 disabled:opacity-60"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {rawQuery && (
            <button
              type="button"
              onClick={() => { setRawQuery(""); }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              aria-label="Clear search"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            disabled={props.disabled}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            aria-label={open ? "Collapse results" : "Expand results"}
            title={open ? "Collapse results" : "Expand results"}
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Results */}
      {open && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          {/* Body */}
          <div className="max-h-[320px] overflow-y-auto divide-y [scrollbar-width:thin] [scrollbar-color:hsl(var(--border))_transparent] [&::-webkit-scrollbar]:w-2.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:rounded-full">
            {loading && !data && (
              <div className="flex items-center justify-center gap-2 px-5 py-10 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading episodes…
              </div>
            )}
            {error && (
              <div className="px-5 py-6 text-xs text-destructive whitespace-pre-wrap break-words">{error}</div>
            )}
            {!loading && !error && data && data.episodes.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                {debouncedQuery
                  ? `No episodes match "${debouncedQuery}".`
                  : "No episodes found in the feed."}
              </div>
            )}
            {data && data.episodes.length > 0 && data.episodes.map((ep) => {
              const isSelected = ep.title === props.selectedTitle;
              return (
                <button
                  key={ep.guid}
                  type="button"
                  onClick={() => {
                    props.onSelect(ep);
                    setOpen(false);
                    setRawQuery("");
                  }}
                  disabled={props.disabled}
                  className={`group flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-muted/40 ${
                    isSelected ? "bg-muted/30" : ""
                  }`}
                >
                  <span className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-full shrink-0 ${
                    isSelected ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground/40"
                  }`}>
                    {isSelected && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <span className="flex-1 min-w-0 space-y-0.5">
                    <span className="block text-sm font-medium truncate">{ep.title}</span>
                    {ep.date_published && (
                      <span className="block text-[11px] text-muted-foreground">{formatDate(ep.date_published)}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Pagination footer */}
          {showPagination && (
            <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-5 py-2.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                Prev
              </button>
              <span className="text-muted-foreground tabular-nums">
                Page {page} of {totalPages}
                {data && (
                  <span className="ml-2 text-muted-foreground/60">· {data.pagination.total_count} total</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={!data?.pagination.has_more || loading}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
