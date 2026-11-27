"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Search } from "lucide-react";
import { GlassCard, GoldRingAvatar } from "@/components/v3";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { useEpisodePlayer } from "./playerContext";
import {
  useEpisodeTranscript,
  type TranscriptSegment,
} from "@/hooks/queries/useEpisodeTranscript";
import { useSpeakerAvatar } from "@/hooks/queries/useSpeakerAvatar";
import { formatMs } from "@/lib/episodes/time";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";

interface EpisodeTranscriptSectionProps {
  episodeId: string;
}

/** A run of consecutive segments spoken by the same speaker. */
interface SpeakerBlock {
  speaker: string | null;
  segments: TranscriptSegment[];
}

/** Group consecutive same-speaker segments into one visual block (prototype parity). */
function groupBySpeaker(segments: TranscriptSegment[]): SpeakerBlock[] {
  const blocks: SpeakerBlock[] = [];
  for (const seg of segments) {
    const last = blocks[blocks.length - 1];
    if (last && last.speaker === seg.speaker) {
      last.segments.push(seg);
    } else {
      blocks.push({ speaker: seg.speaker, segments: [seg] });
    }
  }
  return blocks;
}

/** One segment = one paragraph with a leading timestamp (never mid-block). */
function SegmentLine({
  seg,
  active,
  onSeek,
}: {
  seg: TranscriptSegment;
  active: boolean;
  onSeek: (startMs: number) => void;
}) {
  return (
    <p
      className={`text-sm leading-relaxed [text-wrap:pretty] transition-colors ${
        active ? "-mx-1 rounded bg-dld-violet/[0.08] px-1" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onSeek(seg.start_ms)}
        className="mr-1.5 align-baseline font-mono text-[10px] tabular-nums text-gray-400 transition-colors hover:text-dld-violet"
        aria-label={`Jump to ${formatMs(seg.start_ms)}`}
      >
        [{formatMs(seg.start_ms)}]
      </button>
      <span
        className={
          active
            ? "text-gray-900 dark:text-white"
            : "text-gray-700 dark:text-gray-300"
        }
      >
        {seg.text}
      </span>
    </p>
  );
}

function SpeakerBlockView({
  block,
  activeIdx,
  onSeek,
}: {
  block: SpeakerBlock;
  activeIdx: number | null;
  onSeek: (startMs: number) => void;
}) {
  const name = block.speaker ?? "Speaker";
  // Resolve the speaker's real profile photo via profiles search (cached per
  // name, so repeated blocks for the same speaker share one lookup); falls
  // back to initials when there's no confident match.
  const avatarUrl = useSpeakerAvatar(block.speaker);
  return (
    <div className="flex gap-3 rounded-lg px-3 py-3">
      <div className="flex-shrink-0">
        <GoldRingAvatar name={name} imageUrl={avatarUrl} size="sm" />
      </div>
      <div className="min-w-0 flex-1">
        {block.speaker && (
          <div className="mb-1 text-xs font-bold text-gray-900 dark:text-white">
            {name}
          </div>
        )}
        <div className="space-y-1.5">
          {block.segments.map((seg) => (
            <SegmentLine
              key={seg.idx}
              seg={seg}
              active={seg.idx === activeIdx}
              onSeek={onSeek}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function EpisodeTranscriptSection({
  episodeId,
}: EpisodeTranscriptSectionProps) {
  const { seekTo, getCurrentSeconds } = useEpisodePlayer();
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [loadingAll, setLoadingAll] = useState(false);

  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useEpisodeTranscript(episodeId, expanded);

  // The section header's chevron is the ONE collapse control. Mirror its open
  // state into `expanded` (which gates the fetch and the rAF highlight loop) and
  // fire first-expand analytics exactly once, on the first open.
  const analyticsFiredRef = useRef(false);
  const handleOpenChange = useCallback(
    (open: boolean) => {
      setExpanded(open);
      if (open && !analyticsFiredRef.current) {
        analyticsFiredRef.current = true;
        captureEvent(ANALYTICS_EVENTS.episode.transcriptExpanded, {
          episode_id: episodeId,
        });
      }
    },
    [episodeId]
  );

  const segments = useMemo<TranscriptSegment[]>(
    () => data?.pages.flatMap((p) => p.segments) ?? [],
    [data]
  );
  const total = data?.pages[0]?.total ?? 0;

  const handleSeek = useCallback(
    (startMs: number) => seekTo(startMs / 1000),
    [seekTo]
  );

  // "Load all" — loop fetchNextPage until the transcript is exhausted. Guard
  // against overlapping runs; each iteration re-reads the freshest hasNextPage.
  const handleLoadAll = useCallback(async () => {
    if (loadingAll) return;
    setLoadingAll(true);
    try {
      let result = await fetchNextPage();
      while (result.hasNextPage) {
        result = await fetchNextPage();
      }
    } finally {
      setLoadingAll(false);
    }
  }, [fetchNextPage, loadingAll]);

  // Active-segment highlight. The player context exposes no reactive clock, so
  // poll getCurrentSeconds while expanded and resolve the segment whose window
  // [start_ms, next.start_ms) contains the current time.
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  useEffect(() => {
    if (!expanded || segments.length === 0) {
      setActiveIdx(null);
      return;
    }
    let raf = 0;
    let last = -1;
    const tick = () => {
      const ms = getCurrentSeconds() * 1000;
      let found: number | null = null;
      // segments are idx-ordered; linear scan is fine (≈900 max, once/frame).
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        const next = segments[i + 1];
        if (seg.start_ms <= ms && (!next || ms < next.start_ms)) {
          found = seg.idx;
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
  }, [expanded, segments, getCurrentSeconds]);

  const trimmedQuery = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!trimmedQuery) return segments;
    return segments.filter((s) => s.text.toLowerCase().includes(trimmedQuery));
  }, [segments, trimmedQuery]);

  const blocks = useMemo(() => groupBySpeaker(filtered), [filtered]);

  return (
    <section id="transcript" className="scroll-mt-28">
      <EpisodeSectionHeader
        title="Full transcript"
        defaultOpen={false}
        onOpenChange={handleOpenChange}
        subtitle={
          expanded
            ? `${total.toLocaleString()} segments — click any timestamp to jump.`
            : "Read along with the full conversation."
        }
      >
        <div>
          {/* Search */}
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
          {hasNextPage && (
            <p className="mb-3 text-[11px] text-gray-400">
              Search covers the {segments.length.toLocaleString()} loaded
              segment{segments.length === 1 ? "" : "s"} — load more below to
              search the rest.
            </p>
          )}

          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-16 animate-pulse rounded-xl bg-gray-100 dark:bg-dld-white/[0.04]"
                />
              ))}
            </div>
          ) : isError ? (
            <p className="text-sm text-gray-500">
              Couldn&apos;t load the transcript. Please try again.
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-gray-500">
              {trimmedQuery
                ? "No matches in the loaded transcript."
                : "No transcript available."}
            </p>
          ) : (
            <GlassCard hover={false} className="p-2">
              {blocks.map((block, i) => (
                <SpeakerBlockView
                  key={`${block.speaker ?? "s"}-${block.segments[0]?.idx ?? i}`}
                  block={block}
                  activeIdx={activeIdx}
                  onSeek={handleSeek}
                />
              ))}
            </GlassCard>
          )}

          {hasNextPage && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage || loadingAll}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 transition hover:border-dld-violet/40 hover:text-dld-violet disabled:opacity-50 dark:border-dld-white/10 dark:text-gray-200"
              >
                {isFetchingNextPage
                  ? "Loading…"
                  : `Load more (${segments.length.toLocaleString()} of ${total.toLocaleString()})`}
              </button>
              <button
                type="button"
                onClick={() => void handleLoadAll()}
                disabled={loadingAll || isFetchingNextPage}
                className="text-xs font-semibold text-dld-violet transition hover:underline disabled:opacity-50"
              >
                {loadingAll ? "Loading all…" : "Load all"}
              </button>
            </div>
          )}
        </div>
      </EpisodeSectionHeader>
    </section>
  );
}
