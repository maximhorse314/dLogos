"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { formatMs } from "@/lib/episodes/time";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { GLASS, HEADER_CLASSES } from "../sectionHeader";
import { seek } from "../primitives/delegated";
import { GuestAvatar } from "./GuestAvatar";
import { getCurrentSeconds } from "@/app/_shared/sections/episode/islands/player";
import { loadTranscriptPage } from "../../_lib/actions";

/**
 * "Full transcript" — `components/episode/EpisodeTranscriptSection.tsx` as one
 * island: it is genuinely client-owned state (read on first open, search as
 * you type over the loaded pages, load more / load all, the playhead
 * highlight). Collapsed by default, like the original; opening it reads page
 * 0 through `loadTranscriptPage` (a Server Action over `services/episodes`) and
 * fires `episode_v1:transcript_expanded` once. Pages are the action + state (the
 * original's `useInfiniteQuery`; no client cache library on the App Router pages).
 * Timestamps are `data-seek` controls for the page's ActionHost.
 */

interface Segment {
  idx: number;
  start_ms: number;
  end_ms: number | null;
  speaker: string | null;
  text: string;
}

interface Page {
  segments: Segment[];
  total: number;
  page: number;
  has_more: boolean;
}

async function fetchPage(episodeId: string, page: number): Promise<Page> {
  const result = await loadTranscriptPage({ episodeId, page });
  if (!result.success) throw new Error(result.message);
  return result.data;
}

function groupBySpeaker(segments: Segment[]) {
  const blocks: { speaker: string | null; segments: Segment[] }[] = [];
  for (const seg of segments) {
    const last = blocks[blocks.length - 1];
    if (last && last.speaker === seg.speaker) last.segments.push(seg);
    else blocks.push({ speaker: seg.speaker, segments: [seg] });
  }
  return blocks;
}

export function Transcript({ episodeId }: { episodeId: string }) {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<Page[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [fetchingMore, setFetchingMore] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const fired = useRef(false);

  const segments = useMemo(() => pages.flatMap((p) => p.segments), [pages]);
  const total = pages[0]?.total ?? 0;
  const hasMore = pages.length > 0 && pages[pages.length - 1].has_more;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    if (!fired.current) {
      fired.current = true;
      void import("@/utils/analytics").then(({ captureEvent }) =>
        captureEvent(ANALYTICS_EVENTS.episode.transcriptExpanded, { episode_id: episodeId }),
      );
    }
    if (pages.length === 0 && status !== "loading") {
      setStatus("loading");
      fetchPage(episodeId, 0)
        .then((p) => {
          setPages([p]);
          setStatus("idle");
        })
        .catch(() => setStatus("error"));
    }
  };

  const loadNext = useCallback(async (from: Page[]): Promise<Page[]> => {
    const last = from[from.length - 1];
    const next = await fetchPage(episodeId, last.page + 1);
    const all = [...from, next];
    setPages(all);
    return all;
  }, [episodeId]);

  const loadMore = async () => {
    if (fetchingMore || loadingAll || !hasMore) return;
    setFetchingMore(true);
    try {
      await loadNext(pages);
    } catch {
      // The button stays; a retry is one more tap.
    } finally {
      setFetchingMore(false);
    }
  };

  const loadAll = async () => {
    if (loadingAll || fetchingMore) return;
    setLoadingAll(true);
    try {
      let all = pages;
      while (all.length > 0 && all[all.length - 1].has_more) all = await loadNext(all);
    } catch {
      // Keep what loaded.
    } finally {
      setLoadingAll(false);
    }
  };

  // Active-segment highlight: poll the playhead while open (the player store
  // has no reactive clock) and find the segment whose window contains it.
  useEffect(() => {
    if (!open || segments.length === 0) return;
    let raf = 0;
    let last = -1;
    const tick = () => {
      const ms = getCurrentSeconds() * 1000;
      let found: number | null = null;
      for (let i = 0; i < segments.length; i++) {
        const next = segments[i + 1];
        if (segments[i].start_ms <= ms && (!next || ms < next.start_ms)) {
          found = segments[i].idx;
          break;
        }
      }
      if (found !== last) {
        last = found ?? -1;
        setActiveIdx(found);
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [open, segments]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => (needle ? segments.filter((s) => s.text.toLowerCase().includes(needle)) : segments), [segments, needle]);
  const blocks = useMemo(() => groupBySpeaker(filtered), [filtered]);

  return (
    <div>
      <div className={HEADER_CLASSES.wrap}>
        <div className={HEADER_CLASSES.row}>
          <button type="button" onClick={toggle} aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} Full transcript`} className={HEADER_CLASSES.toggle}>
            <ChevronDown className={`${HEADER_CLASSES.chevron} ${open ? "" : "-rotate-90"}`} />
          </button>
          <h2 className={HEADER_CLASSES.title}>Full transcript</h2>
        </div>
        {open && (
          <p className={HEADER_CLASSES.subtitle}>
            {status === "idle" && pages.length > 0
              ? `${total.toLocaleString()} segments — click any timestamp to jump.`
              : "Read along with the full conversation."}
          </p>
        )}
      </div>

      {open && (
        <div>
          <div className="relative mb-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the transcript…"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-dld-violet/40 focus:outline-none dark:border-dld-white/10 dark:bg-transparent dark:text-white"
            />
          </div>
          {hasMore && (
            <p className="mb-3 text-[11px] text-gray-400">
              Search covers the {segments.length.toLocaleString()} loaded segment{segments.length === 1 ? "" : "s"} — load more below to
              search the rest.
            </p>
          )}

          {status === "loading" ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 animate-pulse rounded-xl bg-gray-100 dark:bg-dld-white/[0.04]" />
              ))}
            </div>
          ) : status === "error" ? (
            <p className="text-sm text-gray-500">Couldn&apos;t load the transcript. Please try again.</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-gray-500">{needle ? "No matches in the loaded transcript." : "No transcript available."}</p>
          ) : (
            <div className={`${GLASS} p-2`}>
              {blocks.map((block, i) => {
                const name = block.speaker ?? "Speaker";
                return (
                  <div key={`${block.speaker ?? "s"}-${block.segments[0]?.idx ?? i}`} className="flex gap-3 rounded-lg px-3 py-3">
                    <div className="flex-shrink-0">
                      <GuestAvatar name={name} size="sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {block.speaker && <div className="mb-1 text-xs font-bold text-gray-900 dark:text-white">{name}</div>}
                      <div className="space-y-1.5">
                        {block.segments.map((seg) => {
                          const active = open && seg.idx === activeIdx;
                          return (
                            <p
                              key={seg.idx}
                              className={`text-sm leading-relaxed [text-wrap:pretty] transition-colors ${active ? "-mx-1 rounded bg-dld-violet/[0.08] px-1" : ""}`}
                            >
                              <button
                                type="button"
                                {...seek(seg.start_ms / 1000)}
                                className="mr-1.5 align-baseline font-mono text-[10px] tabular-nums text-gray-400 transition-colors hover:text-dld-violet"
                                aria-label={`Jump to ${formatMs(seg.start_ms)}`}
                              >
                                [{formatMs(seg.start_ms)}]
                              </button>
                              <span className={active ? "text-gray-900 dark:text-white" : "text-gray-700 dark:text-gray-300"}>{seg.text}</span>
                            </p>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {hasMore && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={fetchingMore || loadingAll}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 transition hover:border-dld-violet/40 hover:text-dld-violet disabled:opacity-50 dark:border-dld-white/10 dark:text-gray-200"
              >
                {fetchingMore ? "Loading…" : `Load more (${segments.length.toLocaleString()} of ${total.toLocaleString()})`}
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={loadingAll || fetchingMore}
                className="text-xs font-semibold text-dld-violet transition hover:underline disabled:opacity-50"
              >
                {loadingAll ? "Loading all…" : "Load all"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
