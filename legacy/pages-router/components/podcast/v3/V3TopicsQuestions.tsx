"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronUp, Lightbulb, HelpCircle, Star, Share2, Search,
  Trophy, Flame, Clock, Pencil, Sparkles, ListFilter, ArrowDownWideNarrow, X, Check,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Topic } from "@/interfaces/podcast";
import type { V3Topic, V3Nominee } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { TopicRowSkeleton } from "./skeletons/TopicListSkeleton";
import { useTopicsInfinite } from "@/hooks/useTopicsInfinite";
import { mapTopicsToV3Topics } from "./v3DataMappers";
import { GoldRingAvatar } from "@/components/v3";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";

// Items fetched per server page
const PAGE_SIZE = 10;

// Sticky layer heights used to compute the scroll-back offset.
// TopNavbar:    fixed top-0,      h-14  = 56 px
// V3SectionNav: md:sticky top-0,  ~47 px (matches DESKTOP_NAV_HEIGHT in V3SectionHeader)
// SectionHeader sticky title row: ~37 px (collapsed state)
const TOP_NAVBAR_HEIGHT    = 56;
const SECTION_NAV_HEIGHT   = 47; // desktop only — on mobile the nav is fixed at the bottom
const SECTION_HDR_HEIGHT   = 37;
const SCROLL_OFFSET_DESKTOP = TOP_NAVBAR_HEIGHT + SECTION_NAV_HEIGHT + SECTION_HDR_HEIGHT; // 140
const SCROLL_OFFSET_MOBILE  = TOP_NAVBAR_HEIGHT + 8;

// If the community has fewer than this many topics in the active tab,
// always show the AI section. Otherwise only reveal it when the user has
// paginated through everything.
const AI_ALWAYS_SHOW_THRESHOLD = 11;

type TopicsFilter = "all" | "topics" | "questions" | "featured" | "ai";
type TopicsSort   = "most_upvoted" | "trending" | "most_recent";

const FILTERS: { id: TopicsFilter; label: string; icon?: React.ElementType }[] = [
  { id: "all",       label: "All"                                },
  { id: "topics",    label: "Topics",       icon: Lightbulb      },
  { id: "questions", label: "Questions",    icon: HelpCircle     },
  { id: "featured",  label: "Featured",     icon: Star           },
];

const SORT_OPTIONS: { id: TopicsSort; label: string; icon: React.ElementType }[] = [
  { id: "most_upvoted", label: "Top",      icon: Trophy },
  { id: "trending",     label: "Trending", icon: Flame  },
  { id: "most_recent",  label: "New",      icon: Clock  },
];

// ─── Props ───────────────────────────────────────────────────────────────────

interface V3TopicsQuestionsProps {
  podcastId: string;
  podcastName?: string;
  onShare?: (context: ShareContext) => void;
  onSuggestTopic?: () => void;
  isAdmin?: boolean;
  onBulkAdd?: () => void;
  /** Newly created topic to pin at top of the user list */
  pinnedTopic?: Topic | null;
  /** Increment to force-invalidate all topic caches (e.g. after bulk add) */
  refreshTrigger?: number;
  /** Called when total count changes (user + AI) so parent can update stats */
  onTotalCountChange?: (count: number) => void;
  /** Nominated guests available for filtering topics by speaker */
  nominees?: V3Nominee[];
}

// ─── Topic row ───────────────────────────────────────────────────────────────

function TopicRow({ topic, isVoted, onUpvote, onShare }: {
  topic: V3Topic;
  isVoted: boolean;
  onUpvote: (id: string) => void;
  onShare?: (context: ShareContext) => void;
}) {
  return (
    <div
      className={`relative flex gap-3 p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border transition-colors${
        topic.isNew
          ? " border-dld-violet/30 dark:border-dld-violet/30"
          : " border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20"
      }`}
    >
      {topic.isNew && (
        <span className="absolute top-3 left-3 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-dld-violet/15 text-dld-violet border border-dld-violet/30 leading-tight">
          New
        </span>
      )}
      <button
        onClick={() => onShare?.({ type: "topic", text: topic.text, topicType: topic.type, upvotes: topic.upvotes, submitter: topic.submitter.name, guestContext: topic.guestContext })}
        className="absolute top-3 right-3 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
        title="Share"
      >
        <Share2 className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => onUpvote(topic.id)}
        className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-xs font-semibold transition-all flex-shrink-0 self-start ${
          isVoted
            ? "bg-dld-violet/20 text-dld-violet border border-dld-violet/30"
            : "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
        }`}
      >
        <ChevronUp className={`w-4 h-4 ${isVoted ? "text-dld-violet" : ""}`} />
        {topic.upvotes + (isVoted ? 1 : 0)}
      </button>
      <div className="flex-1 min-w-0 pr-6">
        <div className="flex items-start gap-2 mb-1">
          {topic.type === "question"
            ? <HelpCircle className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
            : <Lightbulb  className="w-4 h-4 text-dld-goldInk flex-shrink-0 mt-0.5" />}
          <p className="text-sm text-gray-900 dark:text-white leading-snug">{topic.text}</p>
        </div>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          {/* <span className="text-xs text-gray-500">by {topic.submitter.name}</span> */}
          {topic.guestContext && <span className="text-xs text-dld-violet/80">{topic.guestContext}</span>}
          <TimeAgoDisplay timestamp={topic.createdAt} className="text-xs text-gray-400 dark:text-gray-600" />
          {topic.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
              {tag}
            </span>
          ))}
          {/* Seeded taxonomy for this topic. Separate from `topic.tags` above, which is a
              legacy free-string list — this is the same flattened chip row every other
              surface renders, so a category and a tag look identical to a reader. */}
          <TaxonomyChips chips={topic.taxonomy} max={2} />
        </div>
      </div>
    </div>
  );
}

// ─── Skeleton rows ───────────────────────────────────────────────────────────

function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-2 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <TopicRowSkeleton key={i} index={i} />
      ))}
    </div>
  );
}

// ─── Show more / show less buttons ──────────────────────────────────────────

function PaginationButtons({
  hasNextPage,
  isFetchingNextPage,
  onShowMore,
  onShowLess,
  canShowLess,
  borderHover = "hover:border-dld-violet/40",
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onShowMore: () => void;
  onShowLess?: () => void;
  canShowLess: boolean;
  borderHover?: string;
}) {
  if (!hasNextPage && !canShowLess) return null;

  const btnClass = `px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white ${borderHover} disabled:opacity-40 transition-all`;

  return (
    <div className="flex items-center justify-center gap-3 mt-4">
      {canShowLess && onShowLess && (
        <button onClick={onShowLess} className={btnClass}>
          Show less
        </button>
      )}
      {hasNextPage && (
        <button onClick={onShowMore} disabled={isFetchingNextPage} className={btnClass}>
          {isFetchingNextPage ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}

// ─── Topic list (shared between community and AI views) ──────────────────────

function TopicList({
  topics,
  votedIds,
  onUpvote,
  onShare,
}: {
  topics: V3Topic[];
  votedIds: Set<string>;
  onUpvote: (id: string) => void;
  onShare?: (context: ShareContext) => void;
}) {
  return (
    <div className="space-y-2">
      {topics.map((topic) => (
        <TopicRow
          key={topic.id}
          topic={topic}
          isVoted={votedIds.has(topic.id)}
          onUpvote={onUpvote}
          onShare={onShare}
        />
      ))}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

export function V3TopicsQuestions({
  podcastId,
  podcastName,
  onShare,
  onSuggestTopic,
  isAdmin,
  onBulkAdd,
  pinnedTopic,
  refreshTrigger = 0,
  onTotalCountChange,
  nominees = [],
}: V3TopicsQuestionsProps) {
  // ── Local UI state ─────────────────────────────────────────────────────────
  const [filter, setFilter]     = useState<TopicsFilter>("all");
  const [sortBy, setSortBy]     = useState<TopicsSort>("most_upvoted");
  const [search, setSearch]     = useState("");
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // ── Filter popover state (type chips + guest search) ──────────────────────
  // Stable per-nominee key. MUST NOT be xHandle: that is "" for every X-less
  // nominee, so selecting one selected them all and produced an empty API filter.
  const guestKey = (n: V3Nominee) => n.profileId || n.slug || n.xHandle;
  const [selectedGuests, setSelectedGuests] = useState<string[]>([]);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [guestSearch, setGuestSearch] = useState("");
  const guestSearchRef = useRef<HTMLInputElement>(null);

  // ── Derive API params from filter ──────────────────────────────────────────
  const typeForApi =
    filter === "topics"    ? "statement" as const :
    filter === "questions" ? "question"  as const :
    undefined;

  const aiFilterActive = filter === "ai";

  // When exactly one guest is selected, push the filter to the API.
  // Multiple guests are handled client-side after fetch.
  //
  // `selectedGuests` holds guest KEYS (see guestKey), not handles: an X-less
  // nominee's xHandle is "", so keying on the handle both collapsed every X-less
  // nominee into one entry AND sent `speaker_x_handle: ""` — falsy, so NO filter
  // reached the API and the list showed the whole podcast's topics while the UI
  // claimed it was filtered to one guest.
  const singleSelectedGuest =
    selectedGuests.length === 1
      ? nominees.find((n) => guestKey(n) === selectedGuests[0])
      : undefined;
  // Prefer the profile id; fall back to the handle for a nominee whose profile id
  // didn't come through. Never send both — they'd be ANDed by the RPC.
  const apiSpeakerProfileId = singleSelectedGuest?.profileId || undefined;
  const apiSpeakerHandle = apiSpeakerProfileId
    ? undefined
    : singleSelectedGuest?.xHandle || undefined;

  // ── Data fetching via TanStack Query ───────────────────────────────────────
  const userQuery = useTopicsInfinite({
    podcastId,
    source: "user",
    type: typeForApi,
    speakerXHandle: apiSpeakerHandle,
    speakerProfileId: apiSpeakerProfileId,
    sort: sortBy,
    limit: PAGE_SIZE,
    enabled: !aiFilterActive,  // skip user fetch when on AI tab
  });

  const aiQuery = useTopicsInfinite({
    podcastId,
    source: "ai",
    type: typeForApi,
    speakerXHandle: apiSpeakerHandle,
    speakerProfileId: apiSpeakerProfileId,
    sort: sortBy,
    limit: PAGE_SIZE,
  });

  // ── Refresh trigger — invalidate all topic caches for this podcast ─────────
  const queryClient = useQueryClient();
  const prevTrigger = useRef(refreshTrigger);
  useEffect(() => {
    if (refreshTrigger !== prevTrigger.current) {
      prevTrigger.current = refreshTrigger;
      queryClient.invalidateQueries({ queryKey: ["topics", podcastId] });
    }
  }, [refreshTrigger, podcastId, queryClient]);

  // ── Notify parent of total count changes ───────────────────────────────────
  const totalCount = (userQuery.totalCount ?? 0) + (aiQuery.totalCount ?? 0);
  useEffect(() => {
    onTotalCountChange?.(totalCount);
  }, [totalCount]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Map raw Topic[] → V3Topic[] ────────────────────────────────────────────
  const v3UserTopics = useMemo(() => {
    const mapped = mapTopicsToV3Topics(userQuery.topics);
    if (!pinnedTopic) return mapped;
    const pinnedV3 = { ...mapTopicsToV3Topics([pinnedTopic])[0], isNew: true };
    return [pinnedV3, ...mapped.filter((t) => t.id !== pinnedV3.id)];
  }, [userQuery.topics, pinnedTopic]);

  const v3AiTopics = useMemo(
    () => mapTopicsToV3Topics(aiQuery.topics),
    [aiQuery.topics],
  );

  // ── Client-side filters (featured threshold + search + multi-guest) ────────
  const applySearch = (list: V3Topic[]) => {
    if (!search) return list;
    const q = search.toLowerCase();
    return list.filter(
      (t) =>
        t.text.toLowerCase().includes(q) ||
        t.submitter.name.toLowerCase().includes(q),
    );
  };

  // Multi-guest client-side filter (active only when >1 guest selected; the
  // single-guest case is pushed to the API above).
  //
  // `selectedGuests` holds guest keys, but `guestContext` is a DISPLAY string
  // ("For @handle") built from topics.speaker_x_handle — so keys are resolved back
  // to handles here, keeping behaviour identical for handled nominees.
  //
  // KNOWN GAP: an X-less guest can't be matched on this path at all, because their
  // topics have `guestContext: undefined`. Fixing it needs speaker_profile_id added
  // to the get_topics_with_stats RETURNS TABLE so V3Topic can carry it — tracked in
  // docs/tech-debt.md. Selecting only X-less guests yields no handles, and we return
  // the list unfiltered rather than silently showing nothing.
  const applyGuestFilter = (list: V3Topic[]) => {
    if (selectedGuests.length <= 1) return list;
    const handles = selectedGuests
      .map((k) => nominees.find((n) => guestKey(n) === k)?.xHandle)
      .filter((h): h is string => !!h);
    if (handles.length === 0) return list;
    return list.filter((t) => handles.some((handle) => t.guestContext === `For ${handle}`));
  };

  const filteredUserTopics = useMemo(() => {
    let list = v3UserTopics;
    if (filter === "featured") list = list.filter((t) => t.upvotes > 120);
    list = applyGuestFilter(list);
    return applySearch(list);
  }, [v3UserTopics, filter, search, selectedGuests]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredAiTopics = useMemo(
    () => applySearch(applyGuestFilter(v3AiTopics)),
    [v3AiTopics, search, selectedGuests], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ── Collapse / expand state ─────────────────────────────────────────────────
  const [userCollapsed, setUserCollapsed] = useState(true);
  const [aiCollapsed, setAiCollapsed]     = useState(true);

  // Reset collapse state when filter changes so we start fresh each tab
  useEffect(() => {
    setUserCollapsed(true);
    setAiCollapsed(true);
  }, [filter]);

  // Auto-focus search input when it opens
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Clear guest search when filter popover closes
  useEffect(() => {
    if (!filterPopoverOpen) setGuestSearch("");
  }, [filterPopoverOpen]);

  // ── AI section visibility ──────────────────────────────────────────────────
  const effectiveUserTotal =
    filter === "featured"
      ? filteredUserTopics.length
      : (userQuery.totalCount ?? 0);

  // The user has reached the visual end of the community list: all pages are
  // loaded AND the list is fully expanded (not collapsed behind "Show more").
  const userAtEnd =
    !userQuery.hasNextPage &&
    !userQuery.isFetchingNextPage &&
    (!userCollapsed || filteredUserTopics.length <= PAGE_SIZE);

  // Not enough community topics to need pagination → promote AI suggestions
  const fewCommunityTopics = effectiveUserTotal < AI_ALWAYS_SHOW_THRESHOLD;

  const isFeaturedTab = filter === "featured";

  const showAiSection =
    !aiFilterActive &&
    !isFeaturedTab &&
    (aiQuery.topics.length > 0 || aiQuery.isLoading) &&
    (fewCommunityTopics || userAtEnd);

  // How many AI items to show initially when filling up to PAGE_SIZE
  const aiInitialCount = fewCommunityTopics
    ? Math.max(PAGE_SIZE - effectiveUserTotal, 1)
    : PAGE_SIZE;

  // Per-tab open/close state for the AI section
  const [aiSectionOpenMap, setAiSectionOpenMap] = useState<Partial<Record<TopicsFilter, boolean>>>({});

  const aiSectionOpen = aiSectionOpenMap[filter] ?? true;
  const dismissAiSection = () =>
    setAiSectionOpenMap((prev) => {
      const next = { ...prev };
      delete next[filter];
      return next;
    });

  // ── Scroll back to section top ────────────────────────────────────────────
  const scrollToTopics = useCallback(() => {
    const el = document.getElementById("topics");
    if (!el) return;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const stickyOffset = isDesktop ? SCROLL_OFFSET_DESKTOP : SCROLL_OFFSET_MOBILE;
    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const container = scrollEl && scrollEl.clientHeight > 0 ? scrollEl : null;
    if (container) {
      const offsetTop =
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        stickyOffset;
      container.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // ── Guest combobox helpers ─────────────────────────────────────────────────

  const filteredNominees = useMemo(() => {
    if (!guestSearch.trim()) return nominees;
    const q = guestSearch.toLowerCase();
    return nominees.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.xHandle.toLowerCase().includes(q),
    );
  }, [nominees, guestSearch]);

  const toggleGuest = (key: string) => {
    setSelectedGuests((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleUpvote = (id: string) => {
    setVotedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const searchActive = search.trim().length > 0;

  const isCompletelyEmpty =
    !userQuery.isLoading &&
    !aiQuery.isLoading &&
    userQuery.topics.length === 0 &&
    aiQuery.topics.length === 0 &&
    !userQuery.hasNextPage &&
    !aiQuery.hasNextPage;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <V3SectionHeader
      title="Topics and Questions"
      subtitle={podcastName ? `What should ${podcastName} cover next?` : "What should be covered next?"}
      rightContent={
        (isAdmin && onBulkAdd) || onSuggestTopic ? (
          <div className="flex items-center gap-2">
            {isAdmin && onBulkAdd && (
              <button onClick={onBulkAdd} className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-white/5 transition-colors" title="Bulk add topics">
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {onSuggestTopic && (
              <button onClick={onSuggestTopic} className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95">
                <span className="sm:hidden">Suggest a Topic</span>
                <span className="hidden sm:inline">Suggest a Topic or Question</span>
              </button>
            )}
          </div>
        ) : null
      }
    >
      {/* ── Controls bar: search + filter + sort ── */}
      <div className="flex items-center gap-1.5 mb-4">
        {/* Search — input expands left, toggle button stays right */}
        <div className="flex items-center">
          <div
            className={`overflow-hidden transition-all duration-200 ease-out ${
              searchOpen ? "w-44 opacity-100" : "w-0 opacity-0"
            }`}
          >
            <div className="relative mr-1.5">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 dark:text-gray-500 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { setSearch(""); setSearchOpen(false); } }}
                placeholder="Search topics…"
                className="w-full pl-8 pr-3 py-1.5 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
              />
            </div>
          </div>
          <button
            onClick={() => {
              if (searchOpen) { setSearch(""); setSearchOpen(false); }
              else setSearchOpen(true);
            }}
            className={`flex-shrink-0 p-2 rounded-lg border transition-colors ${
              searchOpen || search
                ? "bg-dld-violet/10 text-dld-violet border-dld-violet/30"
                : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
            }`}
            title={searchOpen ? "Close search" : "Search"}
          >
            {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
          </button>
        </div>

        {/* Combined filter popover: type chips + guest search */}
        <Popover open={filterPopoverOpen} onOpenChange={setFilterPopoverOpen}>
          <PopoverTrigger asChild>
            <button
              className={`flex items-center p-2 rounded-lg border transition-colors ${
                filter !== "all" || selectedGuests.length > 0
                  ? "bg-dld-violet/10 text-dld-violet border-dld-violet/30"
                  : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
              }`}
              title="Filter"
            >
              <ListFilter className="w-4 h-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className="w-72 p-0 overflow-hidden">

            {/* ── Type chips ── */}
            <div className="px-3 pt-3 pb-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-2">Show</p>
              <div className="flex flex-wrap gap-1.5">
                {FILTERS.map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setFilter(tab.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        active
                          ? "bg-dld-violet text-white border-dld-violet"
                          : "bg-gray-100 dark:bg-dld-white/[0.06] text-gray-600 dark:text-gray-400 border-gray-200 dark:border-dld-white/10 hover:border-dld-violet/40 hover:text-dld-violet dark:hover:text-dld-violet"
                      }`}
                    >
                      {tab.icon && (
                        <tab.icon className={`w-3 h-3 ${active ? "text-white" : tab.id === "ai" ? "text-amber-500" : ""}`} />
                      )}
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── Guest section ── */}
            {nominees.length > 0 && (
              <>
                <div className="h-px bg-gray-100 dark:bg-dld-white/10" />

                <div className="px-3 pt-2.5 pb-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-2">Guest</p>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 dark:text-gray-500 pointer-events-none" />
                    <input
                      ref={guestSearchRef}
                      type="text"
                      value={guestSearch}
                      onChange={(e) => setGuestSearch(e.target.value)}
                      placeholder="Search guests…"
                      className="w-full pl-8 pr-3 py-1.5 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-md text-xs text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
                    />
                  </div>
                </div>

                <ScrollArea className="h-52">
                  <div className="pb-1">
                    {filteredNominees.length === 0 ? (
                      <p className="px-3 py-4 text-xs text-gray-400 dark:text-gray-600 text-center">No guests found</p>
                    ) : (
                      filteredNominees.map((nominee) => {
                        const isSelected = selectedGuests.includes(guestKey(nominee));
                        return (
                          <button
                            key={guestKey(nominee)}
                            onClick={() => toggleGuest(guestKey(nominee))}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 transition-colors text-left ${
                              isSelected
                                ? "bg-dld-violet/[0.06] dark:bg-dld-violet/[0.08]"
                                : "hover:bg-gray-50 dark:hover:bg-dld-white/[0.03]"
                            }`}
                          >
                            <div className={`w-4 h-4 rounded flex-shrink-0 border flex items-center justify-center transition-colors ${
                              isSelected
                                ? "bg-dld-violet border-dld-violet"
                                : "border-gray-300 dark:border-dld-white/20"
                            }`}>
                              {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                            </div>
                            <GoldRingAvatar name={nominee.name} imageUrl={nominee.image} size="sm" />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-gray-900 dark:text-white truncate leading-tight">{nominee.name}</p>
                              <p className="text-[10px] text-gray-400 dark:text-gray-500 truncate leading-tight">{nominee.xHandle}</p>
                            </div>
                            <span className="flex-shrink-0 text-[10px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">{nominee.voteCount.toLocaleString()}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </ScrollArea>
              </>
            )}

            {/* ── Clear all footer ── */}
            {(filter !== "all" || selectedGuests.length > 0) && (
              <div className="px-3 py-2 border-t border-gray-100 dark:border-dld-white/10">
                <button
                  onClick={() => { setFilter("all"); setSelectedGuests([]); }}
                  className="w-full text-xs text-dld-violet hover:text-dld-violet/80 transition-colors text-center"
                >
                  Clear all filters
                </button>
              </div>
            )}
          </PopoverContent>
        </Popover>

        {/* Sort dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center p-2 rounded-lg border bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
              title="Sort"
            >
              <ArrowDownWideNarrow className="w-4 h-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            <DropdownMenuLabel className="text-xs text-gray-500">Sort by</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {SORT_OPTIONS.map((opt) => (
              <DropdownMenuItem
                key={opt.id}
                onClick={() => setSortBy(opt.id)}
                className="flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <opt.icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </div>
                {sortBy === opt.id && <Check className="w-3.5 h-3.5 text-dld-violet" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* ── Main content area ── */}
      {isCompletelyEmpty ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="inline-flex p-3 rounded-xl bg-gray-100 dark:bg-dld-white/5">
            <Lightbulb className="w-6 h-6 text-gray-400 dark:text-gray-600" />
          </span>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xs">
            No topics yet. Be the first to suggest something worth covering.
          </p>
          {onSuggestTopic && (
            <button onClick={onSuggestTopic} className="mt-1 px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95">
              Suggest the first topic
            </button>
          )}
        </div>
      ) : aiFilterActive ? (
        /* ── AI Suggested tab ─────────────────────────────────────────────── */
        <div>
          {aiQuery.isLoading ? (
            <SkeletonRows count={5} />
          ) : filteredAiTopics.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-gray-400 dark:text-gray-600">
                No AI suggestions{search ? ` match "${search}"` : " yet"}.
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-amber-600 dark:text-amber-400 mb-3 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                AI-generated conversation starters — upvote ones you want covered
              </p>
              <TopicList
                topics={aiCollapsed ? filteredAiTopics.slice(0, PAGE_SIZE) : filteredAiTopics}
                votedIds={votedIds}
                onUpvote={handleUpvote}
                onShare={onShare}
              />
              {aiQuery.isFetchingNextPage && <div className="mt-2"><SkeletonRows count={3} /></div>}
              <PaginationButtons
                hasNextPage={aiCollapsed ? filteredAiTopics.length > PAGE_SIZE || aiQuery.hasNextPage : aiQuery.hasNextPage}
                isFetchingNextPage={aiQuery.isFetchingNextPage}
                onShowMore={() => {
                  if (aiCollapsed && filteredAiTopics.length > PAGE_SIZE) {
                    setAiCollapsed(false);
                  } else {
                    setAiCollapsed(false);
                    aiQuery.fetchNextPage();
                  }
                }}
                onShowLess={() => setAiCollapsed(true)}
                canShowLess={!aiCollapsed && filteredAiTopics.length > PAGE_SIZE}
                borderHover="hover:border-amber-400/40"
              />
            </>
          )}
        </div>
      ) : (
        /* ── Community tabs (All / Topics / Questions / Featured) ─────────── */
        <>
          {userQuery.isLoading ? (
            <SkeletonRows count={5} />
          ) : filteredUserTopics.length === 0 && !userQuery.hasNextPage ? (
            filteredAiTopics.length > 0 || aiQuery.isLoading ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {searchActive ? `No community topics match "${search}".` : "No community topics yet."}
                </p>
                {!searchActive && (
                  <p className="text-xs text-gray-400 dark:text-gray-600">Upvote or suggest below to shape what gets discussed.</p>
                )}
                {searchActive && filteredAiTopics.length > 0 && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                    {filteredAiTopics.length} AI suggestion{filteredAiTopics.length !== 1 ? "s" : ""} match below ↓
                  </p>
                )}
              </div>
            ) : (
              <div className="py-6 text-center">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No {filter === "featured" ? "featured " : ""}topics{search ? ` match "${search}"` : " yet"}.
                </p>
              </div>
            )
          ) : (
            <>
              <TopicList
                topics={userCollapsed ? filteredUserTopics.slice(0, PAGE_SIZE) : filteredUserTopics}
                votedIds={votedIds}
                onUpvote={handleUpvote}
                onShare={onShare}
              />
              {userQuery.isFetchingNextPage && <div className="mt-2"><SkeletonRows count={3} /></div>}
            </>
          )}

          <PaginationButtons
            hasNextPage={userCollapsed ? filteredUserTopics.length > PAGE_SIZE || userQuery.hasNextPage : userQuery.hasNextPage}
            isFetchingNextPage={userQuery.isFetchingNextPage}
            onShowMore={() => {
              if (userCollapsed && filteredUserTopics.length > PAGE_SIZE) {
                setUserCollapsed(false);
              } else {
                setUserCollapsed(false);
                userQuery.fetchNextPage();
              }
            }}
            onShowLess={() => setUserCollapsed(true)}
            canShowLess={!userCollapsed && filteredUserTopics.length > PAGE_SIZE && !(showAiSection && aiSectionOpen)}
          />

          {/* ── AI suggestions section ── */}
          {showAiSection && aiSectionOpen && (
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-gray-400 dark:text-gray-500" />
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Suggested</span>
              </div>

              {aiQuery.isLoading ? (
                <SkeletonRows count={Math.min(aiInitialCount, 5)} />
              ) : filteredAiTopics.length === 0 ? (
                <p className="text-sm text-gray-400 dark:text-gray-600 text-center py-4">
                  No suggestions{search ? ` match "${search}"` : " yet"}.
                </p>
              ) : (
                <>
                  <TopicList
                    topics={aiCollapsed ? filteredAiTopics.slice(0, aiInitialCount) : filteredAiTopics}
                    votedIds={votedIds}
                    onUpvote={handleUpvote}
                    onShare={onShare}
                  />
                  {aiQuery.isFetchingNextPage && <div className="mt-2"><SkeletonRows count={2} /></div>}
                </>
              )}

              <div className="flex items-center justify-center gap-3 mt-4">
                <button
                  onClick={() => {
                    // Scroll to the section top first, then collapse once
                    // the animation has settled so the content removal is invisible.
                    scrollToTopics();
                    setTimeout(() => {
                      setUserCollapsed(true);
                      setAiCollapsed(true);
                      dismissAiSection();
                    }, 450);
                  }}
                  className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
                >
                  Show less
                </button>
                {(aiCollapsed ? filteredAiTopics.length > aiInitialCount || aiQuery.hasNextPage : aiQuery.hasNextPage) && (
                  <button
                    onClick={() => {
                      if (aiCollapsed && filteredAiTopics.length > aiInitialCount) {
                        setAiCollapsed(false);
                      } else {
                        setAiCollapsed(false);
                        aiQuery.fetchNextPage();
                      }
                    }}
                    disabled={aiQuery.isFetchingNextPage}
                    className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 disabled:opacity-40 transition-all"
                  >
                    {aiQuery.isFetchingNextPage ? "Loading…" : "Show more"}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </V3SectionHeader>
  );
}
