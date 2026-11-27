"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { usePaginatedActivity, GlobalActivity } from "@/hooks/useGlobalActivity";
import { imageUrlOr } from "@/lib/images/renderable";
import { cn } from "@/utils/utils";

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatTimeAgo(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function formatMoneyAmount(cents: number): string {
  const dollars = cents / 100;
  // Drop the trailing ".00" for whole-dollar amounts.
  return Number.isInteger(dollars)
    ? `$${dollars.toLocaleString()}`
    : `$${dollars.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Gold is a pledge, blue is a boost — the pairing the backing buttons, the
 *  supporters rail and the activity ticker all use. The two pills are
 *  structural twins (solid fill, same border weight) so neither shouts over the
 *  other; only the hue distinguishes them. */
const PLEDGE_AMOUNT_CLASS =
  "text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-[rgba(148,120,69,0.4)] bg-[#F5EAD0] text-[#7f5a24] dark:border-[rgba(227,189,106,0.3)] dark:bg-[rgba(255,204,95,0.14)] dark:text-[#e3bd6a] tabular-nums";
const BOOST_AMOUNT_CLASS =
  "text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-[rgba(2,132,199,0.28)] bg-[#E3EEF7] text-[#215D86] dark:border-[rgba(56,189,248,0.3)] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0] tabular-nums";
const BOOST_BADGE_CLASS = "text-[#215D86] bg-sky-500/[0.12] dark:text-[#8FCDF0]";

/** Topic, question and comment are metadata, not actions taken on the pot, so
 *  they share one muted chip. Only the three that move something — vote, pledge,
 *  boost — keep a colour, which leaves every row carrying exactly one cue. */
const META_BADGE_CLASS = "text-gray-500 bg-gray-500/[0.08]";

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
    badgeClass: META_BADGE_CLASS,
  },
  question: {
    label: "Question",
    verb: "asked",
    badgeClass: META_BADGE_CLASS,
  },
  comment: {
    label: "Comment",
    verb: "commented on",
    badgeClass: META_BADGE_CLASS,
  },
};

const FILTER_TABS = [
  { value: undefined, label: "All" },
  { value: "vote", label: "Votes" },
  { value: "topic", label: "Topics" },
  { value: "question", label: "Questions" },
  { value: "pledged", label: "Pledged" },
  { value: "boosted", label: "Boosted" },
] as const;

/** Sentinel filter values for the client-only "Pledged" and "Boosted" tabs.
 *  Neither is a real server activity type — "pledge" rows for THIS nomination
 *  are injected by the page, not paginated — so the server fetch is disabled
 *  while either is active. Gold before blue, matching the backing row's order. */
const PLEDGED_FILTER = "pledged";
const BOOSTED_FILTER = "boosted";

// ─── Activity row ──────────────────────────────────────────────────────────

function ModalActivityRow({ item }: { item: GlobalActivity }) {
  const baseConfig = TYPE_CONFIG[item.type] ?? TYPE_CONFIG.vote;
  const isBoost = !!item.boosted;
  const config = isBoost
    ? { label: "Boosted", verb: "boosted", badgeClass: BOOST_BADGE_CLASS }
    : baseConfig;
  const isPledge = !isBoost && item.type === "pledge";
  /**
   * The money on the row. A boost reads its own field and a pledge reads its own
   * — the two are separate on `GlobalActivity` precisely so a boost row and a
   * pledge row can never be mistaken for each other. An amount we were not given
   * renders as nothing rather than as $0.
   */
  const amountCents = isBoost
    ? item.boost_amount_cents
    : isPledge
      ? item.pledge_amount_cents
      : undefined;
  const amountLabel =
    typeof amountCents === "number" && amountCents > 0 ? formatMoneyAmount(amountCents) : null;
  const handle = item.target_handle || "";
  const href =
    item.podcast_slug && handle
      ? `/podcasts/${item.podcast_slug}/guests/${handle}`
      : item.podcast_slug
        ? `/podcasts/${item.podcast_slug}`
        : "#";

  return (
    <a
      href={href}
      className="flex items-start gap-3 px-5 py-3.5 hover:bg-gray-100/50 dark:hover:bg-dld-white/[0.03] transition-colors cursor-pointer"
    >
      <HexagonVoterAvatar
        src={
          item.actor.image_url
            ? imageUrlOr(item.actor.image_url) || item.actor.image_url
            : undefined
        }
        alt={item.actor.name}
        initials={item.actor.name.charAt(0).toUpperCase()}
        size="sm"
        variant={isBoost ? "blue" : isPledge ? "gold" : "teal"}
      />

      <div className="flex-1 min-w-0">
        <div className="text-sm leading-snug">
          <span className="font-semibold text-gray-800 dark:text-gray-200">
            {item.actor.name}
          </span>{" "}
          <span className="text-gray-500 dark:text-gray-400">
            {config.verb}
          </span>{" "}
          {/* The guest and the show carry no gradient: on a list where every row
              names both, two gradients per row is what made the feed read as
              noise. The actor keeps the only emphasis on the line. */}
          {item.target && (
            <span className="font-medium text-gray-800 dark:text-gray-200">
              {item.target}
            </span>
          )}
          {item.podcast_name && (
            <>
              <span className="text-gray-500 dark:text-gray-400">
                {item.type === "vote" || isBoost || isPledge ? " on " : " · "}
              </span>
              <span className="font-medium text-gray-800 dark:text-gray-200">
                {item.podcast_name}
              </span>
            </>
          )}
        </div>

        {item.detail &&
          (item.type === "topic" || item.type === "question") && (
            <p className="text-xs text-gray-400 dark:text-gray-500 italic mt-1 line-clamp-2">
              &ldquo;{item.detail}&rdquo;
            </p>
          )}

        <div className="flex items-center gap-2 mt-1.5">
          <span
            className={cn(
              "text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full",
              config.badgeClass
            )}
          >
            {config.label}
          </span>
          {amountLabel && (
            <span className={isBoost ? BOOST_AMOUNT_CLASS : PLEDGE_AMOUNT_CLASS}>
              {amountLabel}
            </span>
          )}
          <span className="text-[11px] text-gray-400 dark:text-gray-600">
            {formatTimeAgo(item.created_at)}
          </span>
        </div>
      </div>
    </a>
  );
}

// ─── Modal ─────────────────────────────────────────────────────────────────

interface ActivityModalProps {
  open: boolean;
  onClose: () => void;
  initialActivities?: GlobalActivity[];
  /** Scope the modal to a single podcast. When set, the header swaps to reflect it. */
  podcastId?: string;
  podcastName?: string;
  /** Nominee/guest name. When set alongside podcastName, the header reads
   *  "Live activity for {guestName} on {podcastName}". */
  guestName?: string;
  /** Client-injected boost activity (not in the global feed) merged into the
   *  unfiltered list and powering the dedicated "Boosted" tab. */
  boostActivities?: GlobalActivity[];
  /**
   * Client-injected REAL pledge activity for THIS nomination (P6a U5).
   *
   * A separate prop from `boostActivities`, not a merge, for two reasons: the
   * "Boosted" tab must keep listing boosts ONLY, and the two carry different
   * discriminators (`boosted: true` versus absent) that drive different configs
   * in the renderer. These rows are nominee-scoped; the paginated feed's own
   * pledge rows are show-scoped, so the merge below dedupes by id and the more
   * specific set wins by arriving first.
   */
  pledgeActivities?: GlobalActivity[];
}

export function ActivityModal({ open, onClose, initialActivities = [], podcastId, podcastName, guestName, boostActivities, pledgeActivities }: ActivityModalProps) {
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // The "Pledged" and "Boosted" tabs are client-only: each lists its own
  // injected activity rather than hitting the server, so the paginated fetch is
  // disabled while either is active.
  const isBoostedTab = typeFilter === BOOSTED_FILTER;
  const isPledgedTab = typeFilter === PLEDGED_FILTER;
  const isClientTab = isBoostedTab || isPledgedTab;

  const sortedBoosts = useMemo(
    () =>
      [...(boostActivities ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [boostActivities],
  );

  const sortedPledges = useMemo(
    () =>
      [...(pledgeActivities ?? [])].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      ),
    [pledgeActivities],
  );

  const { activities: fetchedActivities, hasMore, isLoading, isLoadingMore, loadMore } =
    usePaginatedActivity({
      limit: 30,
      typeFilter,
      enabled: open && !isClientTab,
      podcastId,
    });

  // Use initial data while the paginated fetch is loading (only for unfiltered view)
  const baseActivities = isLoading && !typeFilter && initialActivities.length > 0
    ? initialActivities
    : fetchedActivities;

  // Merge client-injected boosts into the unfiltered ("All") view only, sorted
  // by recency and deduped. Filtered tabs (Votes/Topics/Questions) come from
  // the server stream and don't include boosts. The "Boosted" tab shows only
  // the boost activity.
  // Injected rows for the unfiltered view: this nomination's pledges first, then
  // its boosts. Pledges lead because they are nominee-scoped and the feed's own
  // pledge rows are show-scoped, so dedupe-by-id keeps the specific ones.
  const injected = useMemo(
    () => [...sortedPledges, ...sortedBoosts],
    [sortedPledges, sortedBoosts],
  );

  const activities = isBoostedTab
    ? sortedBoosts
    : isPledgedTab
      ? sortedPledges
      : !typeFilter && injected.length > 0
        ? [...injected, ...baseActivities]
            .filter((a, i, arr) => arr.findIndex((x) => x.id === a.id) === i)
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        : baseActivities;

  // Reset scroll on filter change
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
  }, [typeFilter]);

  // Infinite scroll via IntersectionObserver. The "Pledged" and "Boosted" tabs
  // are finite client-side lists, so they opt out of pagination entirely.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !open || isClientTab) return;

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
  }, [open, hasMore, isLoadingMore, loadMore, isClientTab]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  // Lock body scroll
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = ""; };
    }
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl max-h-[80vh] flex flex-col rounded-2xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-[#0d0d0d] shadow-2xl overflow-hidden">
        {/* Header */}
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

        {/* Filter tabs — the "Boosted" tab only surfaces where boost activity
            is wired in (the nomination page passes `boostActivities`).
            "Pledged" gates on the ROWS rather than on the prop, because the
            prop is always an array: the query feeding it is gated on
            `usePledgingUiEnabled`, so with pledging off it is empty and the tab
            must not appear at all rather than open onto nothing. */}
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
                typeFilter === tab.value
                  ? "bg-dld-violet/15 text-dld-violet"
                  : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable list */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain divide-y divide-gray-100 dark:divide-dld-white/[0.04]"
        >
          {isLoading ? (
            <div className="flex flex-col gap-0">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 px-5 py-3.5 animate-pulse"
                >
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
              <p className="text-sm">
                {isBoostedTab
                  ? "No boosts yet"
                  : isPledgedTab
                    ? "No pledges yet"
                    : "No activity yet"}
              </p>
            </div>
          ) : (
            <>
              {activities.map((item, idx) => (
                <ModalActivityRow
                  key={`${item.id}-${idx}`}
                  item={item}
                />
              ))}

              {/* Sentinel for infinite scroll */}
              <div ref={sentinelRef} className="h-1" />

              {!isClientTab && isLoadingMore && (
                <div className="flex justify-center py-4">
                  <div className="w-5 h-5 border-2 border-dld-violet/30 border-t-dld-violet rounded-full animate-spin" />
                </div>
              )}

              {(isClientTab || !hasMore) && activities.length > 0 && (
                <div className="text-center py-4 text-xs text-gray-400 dark:text-gray-600">
                  You&apos;ve seen it all
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
