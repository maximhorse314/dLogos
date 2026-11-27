"use client";

import React, { useEffect, useRef, useState } from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { useGlobalActivity, GlobalActivity } from "@/hooks/useGlobalActivity";
import { imageUrlOr } from "@/lib/images/renderable";
import { ActivityModal } from "./ActivityModal";

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatTimeAgo(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d`;
}

// ─── Badge config ──────────────────────────────────────────────────────────

const TYPE_CONFIG: Record<
  GlobalActivity["type"],
  { label: string; verb: string; badgeClass: string }
> = {
  vote: {
    label: "Vote",
    verb: "voted for",
    badgeClass: "text-dld-violet bg-dld-violet/10",
  },
  pledge: {
    label: "Pledge",
    verb: "pledged for",
    badgeClass: "text-dld-goldInk bg-dld-gold2/[0.08]",
  },
  topic: {
    label: "Topic",
    verb: "suggested",
    badgeClass: "text-blue-500 bg-blue-500/[0.08]",
  },
  question: {
    label: "Question",
    verb: "asked",
    badgeClass: "text-cyan-500 bg-cyan-500/[0.08]",
  },
  comment: {
    label: "Comment",
    verb: "commented on",
    badgeClass: "text-orange-500 bg-orange-500/[0.08]",
  },
};

// ─── Activity row ──────────────────────────────────────────────────────────

function ActivityRow({ item }: { item: GlobalActivity }) {
  const config = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.vote;
  const handle = item.target_handle || "";
  const href = item.podcast_slug && handle
    ? `/podcasts/${item.podcast_slug}/guests/${handle}`
    : item.podcast_slug
      ? `/podcasts/${item.podcast_slug}`
      : "#";

  return (
    <a href={href} className="flex items-center gap-3 px-5 py-3 min-h-[48px] flex-shrink-0 hover:bg-gray-100/50 dark:hover:bg-dld-white/[0.03] transition-colors cursor-pointer pointer-events-auto">
      {/* Avatar */}
      <HexagonVoterAvatar
        src={item.actor.image_url ? (imageUrlOr(item.actor.image_url) || item.actor.image_url) : undefined}
        alt={item.actor.name}
        initials={item.actor.name.charAt(0).toUpperCase()}
        size="xs"
      />

      {/* Text */}
      <div className="flex-1 min-w-0 text-[12px] truncate">
        <span className="font-semibold text-gray-800 dark:text-gray-200">
          {item.actor.name}
        </span>
        {" "}
        <span className="text-gray-500 dark:text-gray-400">
          {config.verb}
        </span>
        {" "}
        {item.target && (
          <span className="font-bold bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
            {item.target}
          </span>
        )}
        {/* Everything after speaker name hidden on mobile */}
        {item.detail && (item.type === "topic" || item.type === "question") && (
          <span className="hidden md:inline">
            {item.type === "topic" ? (
              <span className="text-gray-500 dark:text-gray-400">{" "}· discuss </span>
            ) : (
              <span className="text-gray-500 dark:text-gray-400">{" "}· </span>
            )}
            <span className="text-gray-400 dark:text-gray-500 italic">
              &ldquo;{item.detail.length > 80 ? item.detail.slice(0, 80) + "…" : item.detail}&rdquo;
            </span>
          </span>
        )}
        {item.podcast_name && (
          <span className="hidden md:inline">
            {item.type === "vote" ? (
              <span className="text-gray-500 dark:text-gray-400">{" "}on </span>
            ) : (
              <span className="text-gray-500 dark:text-gray-400">{" "}· </span>
            )}
            <span
              className="font-bold bg-clip-text text-transparent"
              style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
            >
              {item.podcast_name}
            </span>
          </span>
        )}
      </div>

      {/* Right side: badge + timestamp */}
      <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto">
        <span
          className={`text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${config.badgeClass}`}
        >
          {config.label}
        </span>
        <span className="text-[10px] text-gray-400 dark:text-gray-600 tabular-nums w-6 text-right">
          {formatTimeAgo(item.created_at)}
        </span>
      </div>
    </a>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

const SPEED = 30; // px/s

interface GlobalActivityTickerProps {
  /** Scope the ticker + modal to a single podcast. Omit to show global activity. */
  podcastId?: string;
  /** Name shown in the widget header + modal title when scoped to a podcast. */
  podcastName?: string;
}

export function GlobalActivityTicker({ podcastId, podcastName }: GlobalActivityTickerProps = {}) {
  const { activities, isLoading } = useGlobalActivity({ limit: 30, podcastId });
  const [modalOpen, setModalOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollPositionRef = useRef(0);
  const animationRef = useRef<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);

  // Keep the ref in sync so the rAF closure always sees the latest value without
  // needing to be re-created on every pause toggle.
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // Duplicate 3× for seamless loop
  const duplicated =
    activities.length >= 3
      ? [...activities, ...activities, ...activities]
      : activities;

  useEffect(() => {
    if (isLoading || activities.length === 0) return;

    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    let lastTime = 0;

    const animate = (currentTime: number) => {
      if (lastTime === 0) lastTime = currentTime;
      const delta = currentTime - lastTime;
      lastTime = currentTime;

      if (!isPausedRef.current) {
        // Height of one original set (1/3 of total height since we triplicated)
        const singleSetHeight = scrollEl.scrollHeight / 3;

        scrollPositionRef.current += (SPEED * delta) / 1000;

        if (scrollPositionRef.current >= singleSetHeight) {
          scrollPositionRef.current -= singleSetHeight;
        }

        scrollEl.style.transform = `translateY(-${scrollPositionRef.current}px)`;
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
  }, [isLoading, activities.length]);

  if (isLoading || activities.length === 0) return null;

  return (
    <div className="rounded-xl border border-gray-200 dark:border-dld-gold2/20 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.02] overflow-hidden mt-2 mb-10">
      {/* Gold racing line — matches Frontrunners pattern */}
      <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-200/50 dark:border-dld-gold2/10">
        <div className="flex items-center gap-2">
          {/* Green pulse dot */}
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500" />
          </span>
          <span className="text-sm font-bold text-gray-800 dark:text-white">
            {podcastName ? `Recent activity on ${podcastName}` : "Live activity"}
          </span>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="text-[11px] font-mono text-dld-violet hover:text-dld-violet/80 transition-colors cursor-pointer"
        >
          View all
        </button>
      </div>

      {/* Scroll container */}
      <div
        className="max-h-[220px] overflow-hidden relative"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        {/* Top fade */}
        <div className="absolute top-0 left-0 right-0 h-6 bg-gradient-to-b from-white dark:from-[#0e0b16] to-transparent z-10 pointer-events-none" />
        {/* Bottom fade */}
        <div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-white dark:from-[#0e0b16] to-transparent z-10 pointer-events-none" />

        {/* Scrolling list */}
        <div
          ref={scrollRef}
          className="flex flex-col divide-y divide-gray-100 dark:divide-dld-white/[0.04]"
          style={{ willChange: "transform" }}
        >
          {duplicated.map((activity, idx) => (
            <ActivityRow key={`${activity.id}-${idx}`} item={activity} />
          ))}
        </div>
      </div>

      <ActivityModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialActivities={activities}
        podcastId={podcastId}
        podcastName={podcastName}
      />
    </div>
  );
}

export default GlobalActivityTicker;
