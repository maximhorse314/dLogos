"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X, ChevronRight } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { SourceBadge } from "@/components/ui/atoms/badges/SourceBadge";
import { useNomineeVoters, type NomineeVoter } from "@/hooks/useNomineeVoters";
import { getHighResTwitterAvatar } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

function formatTimeAgo(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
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
  const diffYr = Math.floor(diffDay / 365);
  return `${diffYr}y ago`;
}

function getVoterDisplayName(v: NomineeVoter): string {
  if (v.display_name) return v.display_name;
  const parts = [v.first_name, v.last_name].filter(Boolean);
  if (parts.length > 0) return parts.join(" ");
  return "Anonymous";
}

function getVoterHandle(v: NomineeVoter): string | null {
  const h = v.signer?.x_handle;
  if (!h) return null;
  return h.startsWith("@") ? h : `@${h}`;
}

function getVoterAvatarUrl(v: NomineeVoter): string | undefined {
  const raw = v.signer?.avatar_url;
  if (!raw) return undefined;
  const highRes = getHighResTwitterAvatar(raw) || raw;
  return imageUrlOr(highRes) || highRes;
}

function VoterRow({ voter }: { voter: NomineeVoter }) {
  const name = getVoterDisplayName(voter);
  const handle = getVoterHandle(voter);
  const avatar = getVoterAvatarUrl(voter);

  return (
    <div className="flex items-start gap-3 px-5 py-3.5">
      <div className="relative flex-shrink-0">
        <HexagonVoterAvatar
          src={avatar}
          alt={name}
          initials={name.charAt(0).toUpperCase()}
          size="sm"
        />
        <span className="absolute -bottom-0.5 -right-0.5">
          <SourceBadge
            size="xs"
            source={voter.source}
            contentUrl={voter.content_url}
            handle={handle}
          />
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-200 truncate">
            {name}
          </span>
          {handle && (
            <span className="text-xs text-gray-500 dark:text-gray-500 truncate">{handle}</span>
          )}
        </div>

        {voter.comment && (
          <p className="text-xs text-gray-500 dark:text-gray-400 italic mt-0.5 line-clamp-2">
            &ldquo;{voter.comment}&rdquo;
          </p>
        )}

        <div className="flex items-center gap-2 mt-1">
          <span className="text-[11px] text-gray-400 dark:text-gray-600">
            {formatTimeAgo(voter.created_at)}
          </span>
        </div>
      </div>

      <div className="flex-shrink-0 pt-0.5">
        <SourceBadge
          size="sm"
          source={voter.source}
          contentUrl={voter.content_url}
          handle={handle}
        />
      </div>
    </div>
  );
}

export interface VotersModalProps {
  open: boolean;
  onClose: () => void;
  podcastId: string;
  podcastSlug: string;
  nominee: { name: string; xHandle: string; voteCount: number } | null;
}

export function VotersModal({ open, onClose, podcastId, podcastSlug, nominee }: VotersModalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { voters, hasMore, isLoading, isLoadingMore, loadMore, total } = useNomineeVoters({
    podcastId,
    xHandle: nominee?.xHandle ?? "",
    limit: 30,
    enabled: open && nominee !== null,
  });

  // Infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !open) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          loadMore();
        }
      },
      { root: scrollRef.current, threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [open, hasMore, isLoadingMore, loadMore]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
  }, [open]);

  if (!open || !nominee) return null;

  const cleanHandle = nominee.xHandle.replace(/^@/, "");
  const guestHref = `/podcasts/${podcastSlug}/guests/${cleanHandle}`;
  const displayVoteCount = total > 0 ? total : nominee.voteCount;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center sm:p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal / bottom sheet */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`All fans who voted for ${nominee.name}`}
        className="relative w-full sm:max-w-2xl sm:max-h-[80vh] max-h-[92vh] h-[92vh] sm:h-auto flex flex-col sm:rounded-2xl rounded-t-2xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#0d0d0d] shadow-2xl overflow-hidden mt-auto sm:mt-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200/50 dark:border-dld-white/5 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-gray-800 dark:text-white truncate">
              Fans backing {nominee.name}
            </h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-500 mt-0.5">
              {displayVoteCount} {displayVoteCount === 1 ? "vote" : "votes"} ·{" "}
              <span className="text-gray-400 dark:text-gray-600">@{cleanHandle}</span>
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

        {/* Scrollable list */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain divide-y divide-gray-100 dark:divide-dld-white/[0.04]"
        >
          {isLoading ? (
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

              {!hasMore && voters.length > 0 && (
                <div className="text-center py-4 text-xs text-gray-400 dark:text-gray-600">
                  You&apos;ve seen it all
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky footer with View nomination CTA */}
        <div className="flex-shrink-0 border-t border-gray-200/50 dark:border-dld-white/5 bg-white dark:bg-[#0d0d0d] px-5 py-3">
          <Link
            href={guestHref}
            onClick={onClose}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg bg-dld-violet text-white text-sm font-semibold hover:bg-dld-violet/90 transition-colors"
          >
            View nomination
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default VotersModal;
