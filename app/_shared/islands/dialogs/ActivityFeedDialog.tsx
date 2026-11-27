"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { GlobalActivity } from "@/lib/activity/types";
import { cn } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import { loadActivityFeed } from "./dialogActions";

/**
 * "View all activity" — the App Router copy of `components/explore/ActivityModal.tsx`
 * (same markup, classes, copy, tabs and infinite scroll), for the podcast and
 * nomination pages. Mounted open by a page's `ActionHost`; closing unmounts it.
 *
 * What changed: no SWR. The feed is `loadActivityFeed` (a Server Action over
 * `services/discovery`'s activity feeds, with its per-visitor rate limit), 30
 * rows at a time: re-read from the top when the tab changes, one page further
 * (its cursor) when the sentinel scrolls into view.
 */

function formatTimeAgo(isoString: string): string {
  const diffSec = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatMoneyAmount(cents: number): string {
  const dollars = cents / 100;
  // Drop the trailing ".00" for whole-dollar amounts.
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString()}`
    : `$${dollars.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Gold is a pledge, blue is a boost — the two pills are structural twins; only the hue differs. */
const PLEDGE_AMOUNT_CLASS =
  "text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-[rgba(148,120,69,0.4)] bg-[#F5EAD0] text-[#7f5a24] dark:border-[rgba(227,189,106,0.3)] dark:bg-[rgba(255,204,95,0.14)] dark:text-[#e3bd6a] tabular-nums";
const BOOST_AMOUNT_CLASS =
  "text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-[rgba(2,132,199,0.28)] bg-[#E3EEF7] text-[#215D86] dark:border-[rgba(56,189,248,0.3)] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0] tabular-nums";
const BOOST_BADGE_CLASS = "text-[#215D86] bg-sky-500/[0.12] dark:text-[#8FCDF0]";

/** Topic, question and comment are metadata, not actions on the pot: one muted chip. */
const META_BADGE_CLASS = "text-gray-500 bg-gray-500/[0.08]";

const TYPE_CONFIG: Record<GlobalActivity["type"], { label: string; verb: string; badgeClass: string }> = {
  vote: { label: "Vote", verb: "voted for", badgeClass: "text-dld-violet bg-dld-violet/10" },
  pledge: { label: "Pledge", verb: "pledged for", badgeClass: "text-dld-goldInk bg-dld-gold2/[0.08]" },
  topic: { label: "Topic", verb: "suggested", badgeClass: META_BADGE_CLASS },
  question: { label: "Question", verb: "asked", badgeClass: META_BADGE_CLASS },
  comment: { label: "Comment", verb: "commented on", badgeClass: META_BADGE_CLASS },
};

/** "Pledged" and "Boosted" are client-only tabs over the rows the page injected — never fetched. */
const PLEDGED_FILTER = "pledged";
const BOOSTED_FILTER = "boosted";

const FILTER_TABS = [
  { value: undefined, label: "All" },
  { value: "vote", label: "Votes" },
  { value: "topic", label: "Topics" },
  { value: "question", label: "Questions" },
  { value: PLEDGED_FILTER, label: "Pledged" },
  { value: BOOSTED_FILTER, label: "Boosted" },
] as const;

const PAGE_SIZE = 30;

const byRecency = (a: GlobalActivity, b: GlobalActivity) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

function ActivityRow({ item }: { item: GlobalActivity }) {
  const baseConfig = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.vote;
  const isBoost = !!item.boosted;
  const config = isBoost ? { label: "Boosted", verb: "boosted", badgeClass: BOOST_BADGE_CLASS } : baseConfig;
  const isPledge = !isBoost && item.type === "pledge";
  // A boost reads its own amount and a pledge its own; an amount we weren't given renders as nothing, never $0.
  const amountCents = isBoost ? item.boost_amount_cents : isPledge ? item.pledge_amount_cents : undefined;
  const amountLabel = typeof amountCents === "number" && amountCents > 0 ? formatMoneyAmount(amountCents) : null;
  const handle = item.target_handle || "";
  const href =
    item.podcast_slug && handle
      ? `/podcasts/${item.podcast_slug}/guests/${handle}`
      : item.podcast_slug
        ? `/podcasts/${item.podcast_slug}`
        : "#";

  return (
    <a href={href} className="flex items-start gap-3 px-5 py-3.5 hover:bg-gray-100/50 dark:hover:bg-dld-white/[0.03] transition-colors cursor-pointer">
      <HexagonVoterAvatar
        src={item.actor.image_url ? imageUrlOr(item.actor.image_url) || item.actor.image_url : undefined}
        alt={item.actor.name}
        initials={item.actor.name.charAt(0).toUpperCase()}
        size="sm"
        variant={isBoost ? "blue" : isPledge ? "gold" : "teal"}
      />

      <div className="flex-1 min-w-0">
        <div className="text-sm leading-snug">
          <span className="font-semibold text-gray-800 dark:text-gray-200">{item.actor.name}</span>{" "}
          <span className="text-gray-500 dark:text-gray-400">{config.verb}</span>{" "}
          {item.target && <span className="font-medium text-gray-800 dark:text-gray-200">{item.target}</span>}
          {item.podcast_name && (
            <>
              <span className="text-gray-500 dark:text-gray-400">{item.type === "vote" || isBoost || isPledge ? " on " : " · "}</span>
              <span className="font-medium text-gray-800 dark:text-gray-200">{item.podcast_name}</span>
            </>
          )}
        </div>

        {item.detail && (item.type === "topic" || item.type === "question") && (
          <p className="text-xs text-gray-400 dark:text-gray-500 italic mt-1 line-clamp-2">&ldquo;{item.detail}&rdquo;</p>
        )}

        <div className="flex items-center gap-2 mt-1.5">
          <span className={cn("text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full", config.badgeClass)}>{config.label}</span>
          {amountLabel && <span className={isBoost ? BOOST_AMOUNT_CLASS : PLEDGE_AMOUNT_CLASS}>{amountLabel}</span>}
          <span className="text-[11px] text-gray-400 dark:text-gray-600">{formatTimeAgo(item.created_at)}</span>
        </div>
      </div>
    </a>
  );
}

type FeedPage = { activities: GlobalActivity[]; has_more: boolean; next_cursor: string | null };

async function fetchFeed(cursor: string | null, typeFilter: string | undefined, podcastId: string | undefined): Promise<FeedPage> {
  const result = await loadActivityFeed({ limit: PAGE_SIZE, cursor, type: typeFilter, podcastId });
  if (!result.success) throw new Error(result.message ?? "Failed to load activity");
  return result.data;
}

export interface ActivityFeedDialogProps {
  onClose: () => void;
  /** Scope the feed to one podcast; the header then names it. */
  podcastId?: string;
  podcastName?: string;
  /** With `podcastName`: "Live activity for {guestName} on {podcastName}". */
  guestName?: string;
  /** Injected boost rows (not in the feed): merged into "All", and the "Boosted" tab. */
  boostActivities?: GlobalActivity[];
  /** Injected, nominee-scoped pledge rows: merged into "All" (they win a dedupe), and the "Pledged" tab. */
  pledgeActivities?: GlobalActivity[];
}

export function ActivityFeedDialog({ onClose, podcastId, podcastName, guestName, boostActivities, pledgeActivities }: ActivityFeedDialogProps) {
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const [feed, setFeed] = useState<{ key: string; rows: GlobalActivity[]; hasMore: boolean; cursor: string | null } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const isBoostedTab = typeFilter === BOOSTED_FILTER;
  const isPledgedTab = typeFilter === PLEDGED_FILTER;
  const isClientTab = isBoostedTab || isPledgedTab;
  const feedKey = `${typeFilter ?? ""}|${podcastId ?? ""}`;

  const sortedBoosts = useMemo(() => [...(boostActivities ?? [])].sort(byRecency), [boostActivities]);
  const sortedPledges = useMemo(() => [...(pledgeActivities ?? [])].sort(byRecency), [pledgeActivities]);

  // First page of the current tab. A stale response (the tab changed meanwhile) is dropped.
  useEffect(() => {
    if (isClientTab) return undefined;
    let live = true;
    fetchFeed(null, typeFilter, podcastId).then(
      (page) => live && setFeed({ key: feedKey, rows: page.activities, hasMore: page.has_more, cursor: page.next_cursor }),
      (error) => {
        console.error("[activity-dialog] feed failed", error);
        if (live) setFeed({ key: feedKey, rows: [], hasMore: false, cursor: null });
      },
    );
    return () => {
      live = false;
    };
  }, [feedKey, typeFilter, podcastId, isClientTab]);

  const current = feed?.key === feedKey ? feed : null;
  const isLoading = !isClientTab && current === null;
  const hasMore = current?.hasMore ?? true;
  const fetched = useMemo(() => current?.rows ?? [], [current]);

  const loadMore = useCallback(async () => {
    if (!current || !current.hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await fetchFeed(current.cursor, typeFilter, podcastId);
      setFeed((prev) =>
        prev && prev.key === current.key ? { key: prev.key, rows: [...prev.rows, ...page.activities], hasMore: page.has_more, cursor: page.next_cursor } : prev,
      );
    } catch (error) {
      console.error("[activity-dialog] next page failed", error);
    } finally {
      setIsLoadingMore(false);
    }
  }, [current, isLoadingMore, typeFilter, podcastId]);

  // "All" leads with this nomination's pledges, then its boosts; dedupe by id keeps the specific rows.
  const injected = useMemo(() => [...sortedPledges, ...sortedBoosts], [sortedPledges, sortedBoosts]);
  const activities = isBoostedTab
    ? sortedBoosts
    : isPledgedTab
      ? sortedPledges
      : !typeFilter && injected.length > 0
        ? [...injected, ...fetched].filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i).sort(byRecency)
        : fetched;

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [typeFilter]);

  // Infinite scroll; the client-only tabs are finite lists.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || isClientTab) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) void loadMore();
      },
      { root: scrollRef.current, threshold: 0.1 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loadMore, isClientTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-2xl max-h-[80vh] flex flex-col rounded-2xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#0d0d0d] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200/50 dark:border-dld-white/5 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500" />
            </span>
            <h2 className="text-sm font-bold text-gray-800 dark:text-white">
              {podcastName
                ? guestName
                  ? `Live activity for ${guestName} on ${podcastName}`
                  : `Live activity on ${podcastName}`
                : "Live activity across dLogos"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] transition-colors text-gray-500 dark:text-gray-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* "Boosted" only where boosts are wired in; "Pledged" only when there are pledge rows. */}
        <div className="flex gap-1.5 px-5 py-3 border-b border-gray-200/50 dark:border-dld-white/5 flex-shrink-0">
          {FILTER_TABS.filter((tab) => {
            if (tab.value === BOOSTED_FILTER) return boostActivities !== undefined;
            if (tab.value === PLEDGED_FILTER) return sortedPledges.length > 0;
            return true;
          }).map((tab) => (
            <button
              key={tab.label}
              onClick={() => setTypeFilter(tab.value)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                typeFilter === tab.value ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain divide-y divide-gray-100 dark:divide-dld-white/[0.04]">
          {isLoading ? (
            <div className="flex flex-col gap-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-3.5 animate-pulse">
                  <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                    <div className="h-3 w-1/3 rounded bg-gray-200 dark:bg-gray-700" />
                  </div>
                </div>
              ))}
            </div>
          ) : activities.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400 dark:text-gray-600">
              <p className="text-sm">{isBoostedTab ? "No boosts yet" : isPledgedTab ? "No pledges yet" : "No activity yet"}</p>
            </div>
          ) : (
            <>
              {activities.map((item, idx) => (
                <ActivityRow key={`${item.id}-${idx}`} item={item} />
              ))}

              <div ref={sentinelRef} className="h-1" />

              {!isClientTab && isLoadingMore && (
                <div className="flex justify-center py-4">
                  <div className="w-5 h-5 border-2 border-dld-violet/30 border-t-dld-violet rounded-full animate-spin" />
                </div>
              )}

              {(isClientTab || !hasMore) && activities.length > 0 && (
                <div className="text-center py-4 text-xs text-gray-400 dark:text-gray-600">You&apos;ve seen it all</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
