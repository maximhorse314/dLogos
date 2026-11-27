"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, X } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { SourceBadge, type VoteSource } from "@/components/ui/atoms/badges/SourceBadge";
import { getHighResTwitterAvatar } from "@/utils/utils";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { DialogProps } from "./types";
import { imageUrlOr } from "@/lib/images/renderable";
import { loadNomineeVoters, type NomineeVoter } from "../../../_lib/actions";

/**
 * A nominee's full fan list — the App Router copy of the leaderboard's
 * `components/podcast/v3/VotersModal.tsx` (same markup, classes and copy).
 *
 * What changed: no SWR (`useNomineeVoters`). The list is `loadNomineeVoters` (a
 * Server Action over `services/votes`: public rows, 30 a page, keyset paged), the
 * first page on open and the next when the sentinel scrolls into view. "View
 * nomination" goes through `SiteLink` (the App Router nomination page).
 */

type Voter = NomineeVoter;

type VotersPage = { voters: Voter[]; nextCursor: string | null; total?: number };

function formatTimeAgo(isoString: string | null): string {
  if (!isoString) return "";
  const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 4) return `${diffWk}w ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffDay / 365)}y ago`;
}

function voterName(v: Voter): string {
  return v.displayName || "Anonymous";
}

function voterHandle(v: Voter): string | null {
  const h = v.signer?.xHandle;
  if (!h) return null;
  return h.startsWith("@") ? h : `@${h}`;
}

function voterAvatar(v: Voter): string | undefined {
  const raw = v.signer?.imageUrl;
  if (!raw) return undefined;
  const highRes = getHighResTwitterAvatar(raw) || raw;
  return imageUrlOr(highRes) || highRes;
}

function VoterRow({ voter }: { voter: Voter }) {
  const name = voterName(voter);
  const handle = voterHandle(voter);
  return (
    <div className="flex items-start gap-3 px-5 py-3.5">
      <div className="relative flex-shrink-0">
        <HexagonVoterAvatar src={voterAvatar(voter)} alt={name} initials={name.charAt(0).toUpperCase()} size="sm" />
        <span className="absolute -bottom-0.5 -right-0.5">
          <SourceBadge size="xs" source={voter.source as VoteSource} contentUrl={voter.contentUrl} handle={handle} />
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">{name}</span>
          {handle && <span className="text-xs text-gray-500 dark:text-gray-500 truncate">{handle}</span>}
        </div>
        {voter.comment && <p className="text-xs text-gray-500 dark:text-gray-400 italic mt-0.5 line-clamp-2">&ldquo;{voter.comment}&rdquo;</p>}
        <div className="flex items-center gap-2 mt-1">
          <span className="text-[11px] text-gray-400 dark:text-gray-600">{formatTimeAgo(voter.createdAt)}</span>
        </div>
      </div>

      <div className="flex-shrink-0 pt-0.5">
        <SourceBadge size="sm" source={voter.source as VoteSource} contentUrl={voter.contentUrl} handle={handle} />
      </div>
    </div>
  );
}

async function fetchVoters(podcastId: string, handle: string, cursor: string | null): Promise<VotersPage | null> {
  const result = await loadNomineeVoters({ podcastId, handle, cursor });
  return result.success ? result.data : null;
}

export default function VotersDialog({ data, ctx, onClose }: DialogProps) {
  const name = data.name ?? "";
  const cleanHandle = (data.xHandle ?? "").replace(/^@/, "");
  const podcastId = ctx.podcast.id;

  // No nominee to read (the original's disabled fetch): the empty state, not a skeleton.
  const [voters, setVoters] = useState<Voter[] | null>(() => (podcastId && cleanHandle ? null : []));
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!podcastId || !cleanHandle) return undefined;
    let live = true;
    fetchVoters(podcastId, cleanHandle, null).then(
      (page) => {
        if (!live) return;
        setVoters(page?.voters ?? []);
        setCursor(page?.nextCursor ?? null);
        setHasMore(Boolean(page?.nextCursor));
        setTotal(page?.total ?? 0);
      },
      (error) => {
        console.error("[podcast] voters failed", error);
        if (live) setVoters([]);
      },
    );
    return () => {
      live = false;
    };
  }, [podcastId, cleanHandle]);

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoadingMore || !cursor) return;
    setIsLoadingMore(true);
    try {
      const page = await fetchVoters(podcastId, cleanHandle, cursor);
      if (page) {
        setVoters((prev) => [...(prev ?? []), ...page.voters]);
        setCursor(page.nextCursor);
        setHasMore(Boolean(page.nextCursor));
      }
    } catch (error) {
      console.error("[podcast] voters page failed", error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [hasMore, isLoadingMore, podcastId, cleanHandle, cursor]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) void loadMore();
      },
      { root: scrollRef.current, threshold: 0.1 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loadMore, voters]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const displayVoteCount = total > 0 ? total : Number(data.voteCount) || 0;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`All fans who voted for ${name}`}
        className="relative w-full sm:max-w-2xl sm:max-h-[80vh] max-h-[92vh] h-[92vh] sm:h-auto flex flex-col sm:rounded-2xl rounded-t-2xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#0d0d0d] shadow-2xl overflow-hidden mt-auto sm:mt-0"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200/50 dark:border-dld-white/5 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-gray-800 dark:text-white truncate">Fans backing {name}</h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-500 mt-0.5">
              {displayVoteCount} {displayVoteCount === 1 ? "vote" : "votes"} · <span className="text-gray-400 dark:text-gray-600">@{cleanHandle}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] transition-colors text-gray-500 dark:text-gray-400 flex-shrink-0 ml-3"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain divide-y divide-gray-100 dark:divide-dld-white/[0.04]">
          {voters === null ? (
            <div className="flex flex-col">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-3.5 animate-pulse">
                  <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                    <div className="h-3 w-1/3 rounded bg-gray-200 dark:bg-gray-700" />
                  </div>
                </div>
              ))}
            </div>
          ) : voters.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400 dark:text-gray-600">
              <p className="text-sm">No voters to show yet</p>
            </div>
          ) : (
            <>
              {voters.map((v) => (
                <VoterRow key={v.id} voter={v} />
              ))}

              <div ref={sentinelRef} className="h-1" />

              {isLoadingMore && (
                <div className="flex justify-center py-4">
                  <div className="w-5 h-5 border-2 border-dld-violet/30 border-t-dld-violet rounded-full animate-spin" />
                </div>
              )}

              {!hasMore && <div className="text-center py-4 text-xs text-gray-400 dark:text-gray-600">You&apos;ve seen it all</div>}
            </>
          )}
        </div>

        <div className="flex-shrink-0 border-t border-gray-200/50 dark:border-dld-white/5 bg-white dark:bg-[#0d0d0d] px-5 py-3">
          <SiteLink
            href={`/podcasts/${ctx.podcast.slug}/guests/${cleanHandle}`}
            onClick={onClose}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg bg-dld-violet text-white text-sm font-semibold hover:bg-dld-violet/90 transition-colors"
          >
            View nomination
            <ChevronRight className="w-4 h-4" />
          </SiteLink>
        </div>
      </div>
    </div>,
    document.body,
  );
}
