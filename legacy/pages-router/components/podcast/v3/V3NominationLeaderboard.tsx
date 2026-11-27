"use client";

// CATEGORY COLUMN — IMPORTANT: the "Category" column does NOT read
// nomination_signatures.field. Each nominee's `categories` are resolved on read
// (podcasts.categories ∩ profiles.categories, falling back to their UNION when they
// share none, then capped) in v3DataMappers via resolveNominationCategories(). The `field` column lives on
// but is no longer surfaced here and is slated for removal — see docs/tech-debt.md.

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Eye, TrendingUp, TrendingDown, Minus, Search, Flame, Clock, Trophy, Share2, ListFilter, ArrowDownWideNarrow, X, Check, Loader2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RankBadge } from "@/components/v3";
import type { V3Nominee } from "./types";
import { NominationMoneyBadges } from "@/components/pledges/NominationMoneyBadges";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { NominationStatusBadge } from "@/components/dwarkesh/NominationStatusBadge";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { getHighResTwitterAvatar } from "@/utils/utils";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { HexagonFanStack } from "@/components/ui/molecules/HexagonFanStack";
import { VotersModal } from "./VotersModal";
import type { V3NomineeVoter } from "./types";
import { getCategoryLabel } from "@/constants/categories";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { NominationRowVoteButton, nominationVoteKey, votedKey } from "@/components/nomination/NominationRowVoteButton";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { podcastBoardVoteTarget } from "@/components/nomination/leaderboardVoteTarget";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";

const SORT_OPTIONS = [
  { id: "votes", label: "Top", icon: Trophy },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "recent", label: "New", icon: Clock },
] as const;

function TrendIndicator({ direction, delta, compact }: { direction: string; delta: number; compact?: boolean }) {
  if (direction === "stable" || delta === 0) {
    return <span className="flex items-center gap-0.5 text-gray-500 text-xs"><Minus className="w-3 h-3" />0</span>;
  }
  if (direction === "up") {
    return <span className="flex items-center gap-0.5 text-emerald-400 text-xs"><TrendingUp className="w-3 h-3" />{compact ? "" : "+"}{delta}</span>;
  }
  return <span className="flex items-center gap-0.5 text-red-400 text-xs"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

function NomineeAvatar({ name, rank, image }: { name: string; rank: number; image?: string }) {
  const isTop3 = rank <= 3;
  const highResImage = image ? getHighResTwitterAvatar(image) : undefined;
  return (
    <Avatar
      src={highResImage}
      alt={name}
      name={name}
      size="md"
      isSpeaker={isTop3}
      className="flex-shrink-0"
    />
  );
}

function VoterAvatars({
  voters,
  voteCount,
  nomineeName,
  onOpenAllFans,
}: {
  voters: V3NomineeVoter[];
  voteCount: number;
  nomineeName: string;
  onOpenAllFans: (e: React.MouseEvent) => void;
}) {
  const visible = voters.slice(0, 4);
  const overflow = voteCount - visible.length;

  if (visible.length === 0) return null;

  return (
    <div className="flex items-center">
      {/* House fan stack (HexagonFanStack). The gap stroke IS the surface, and
          these rows are transparent over the page, which measures #faf7f2 /
          #0e0b16 — the --fan-stack-gap default, so no override belongs here.
          Votes carry no amount, so the tooltip is the voter's name alone. */}
      <HexagonFanStack
        fans={visible.map((voter, i) => ({
          id: `${voter.handle || voter.name}-${i}`,
          name: voter.name,
          imageUrl: voter.avatar,
        }))}
        size={28}
        ariaLabel={`Fans who voted for ${nomineeName}`}
      />
      {/* The overflow stays a button rather than the molecule's +N chip: on
          this board it is the affordance that opens the full fans list. */}
      {overflow > 0 && (
        <button
          type="button"
          onClick={onOpenAllFans}
          aria-label={`View all ${voteCount} fans who voted for ${nomineeName}`}
          className="ml-1.5 -mb-2 p-0 bg-transparent border-0 text-sm font-semibold text-gray-500 dark:text-gray-400 hover:text-dld-violet dark:hover:text-dld-violet transition-colors cursor-pointer"
        >
          +{overflow}
        </button>
      )}
    </div>
  );
}

function VoterStack({
  voters,
  voteCount,
  nomineeName,
  onOpenAllFans,
}: {
  voters: V3NomineeVoter[];
  voteCount: number;
  nomineeName: string;
  onOpenAllFans: (e: React.MouseEvent) => void;
}) {
  // Mobile: a single total count is the headline metric. The stacked avatars
  // are tappable social proof that opens the full voters list (the old "+N"
  // overflow number was redundant with the total and read as a duplicate).
  const visible = voters.slice(0, 3);

  return (
    <div className="flex items-center gap-2">
      {visible.length > 0 && (
        <button
          type="button"
          onClick={onOpenAllFans}
          aria-label={`View all ${voteCount} fans who voted for ${nomineeName}`}
          className="flex items-center"
        >
          {/* interactive={false}: the button already owns the tab stop, and
              nesting one focusable hex per fan inside it would bury it. */}
          <HexagonFanStack
            fans={visible.map((voter, i) => ({
              id: `${voter.handle || voter.name}-${i}`,
              name: voter.name,
              imageUrl: voter.avatar,
            }))}
            size={26}
            /* The mobile card is its own surface: paper in light (the token
               default already), but a lifted white/3% panel in dark. */
            className="dark:[--fan-stack-gap:#16131d]"
            interactive={false}
          />
        </button>
      )}
      <span className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">{voteCount}</span>
    </div>
  );
}

const PODIUM_CONFIG = {
  1: {
    barH: 96,
    barGradient: "from-dld-gold1/25 to-dld-gold3/10",
    barBorder: "border-dld-gold2/40",
    ring: "ring-dld-gold2/60",
    glow: "shadow-[0_0_22px_rgba(251,191,36,0.35)]",
    rankGradient: "from-dld-gold1 via-dld-gold2 to-dld-gold3",
    rankText: "text-gray-900",
    nameColor: "text-dld-goldInk",
    voteColor: "text-dld-gold1/70",
    avatarBg: "from-amber-900/50 to-amber-800/30",
    avatarText: "text-dld-goldInk",
    label: "🥇",
  },
  2: {
    barH: 68,
    barGradient: "from-gray-300/18 to-gray-400/8",
    barBorder: "border-gray-400/30",
    ring: "ring-gray-300/50",
    glow: "shadow-[0_0_14px_rgba(209,213,219,0.2)]",
    rankGradient: "from-gray-300 via-gray-200 to-gray-400",
    rankText: "text-gray-900",
    nameColor: "text-gray-700 dark:text-gray-200",
    voteColor: "text-gray-500",
    avatarBg: "from-gray-700/50 to-gray-600/30",
    avatarText: "text-gray-700 dark:text-gray-200",
    label: "🥈",
  },
  3: {
    barH: 48,
    barGradient: "from-amber-700/22 to-amber-800/10",
    barBorder: "border-amber-700/35",
    ring: "ring-amber-600/50",
    glow: "shadow-[0_0_12px_rgba(180,83,9,0.22)]",
    rankGradient: "from-amber-700 via-amber-600 to-amber-800",
    rankText: "text-white",
    nameColor: "text-amber-400",
    voteColor: "text-amber-600/80",
    avatarBg: "from-amber-900/50 to-amber-800/30",
    avatarText: "text-amber-400",
    label: "🥉",
  },
} as const;

const MOBILE_BAR_SCALE = 0.6;

function OlympicPodium({ top3, podcastSlug }: { top3: V3Nominee[]; podcastSlug: string }) {
  if (top3.length < 3) return null;
  // Olympic order: 2nd left, 1st center, 3rd right
  const ordered = [top3[1], top3[0], top3[2]];
  return (
    <div className="flex items-end justify-center gap-2 sm:gap-3 px-4 pt-2 pb-0 mb-6 sm:mb-8">
      {ordered.map((nominee) => {
        const cfg = PODIUM_CONFIG[nominee.rank as 1 | 2 | 3];
        return (
          <Link
            key={nomineeKey(nominee)}
            href={guestHref(podcastSlug, nominee)}
            className="flex flex-col items-center group"
          >
            {/* Info above bar */}
            <div className="flex flex-col items-center mb-1.5 sm:mb-2">
              {/* Avatar */}
              <Avatar
                src={nominee.image ? getHighResTwitterAvatar(nominee.image) : undefined}
                alt={nominee.name}
                name={nominee.name}
                size="lg"
                isSpeaker
                className={`transition-transform duration-200 group-hover:scale-105 ${cfg.glow}`}
              />
              {/* Name */}
              <p className={`text-[11px] sm:text-xs font-semibold ${cfg.nameColor} mt-1.5 sm:mt-2 text-center max-w-[72px] sm:max-w-[84px] truncate leading-tight`}>
                {nominee.name.split(" ")[0]}
              </p>
              {/* Vote count */}
              <p className={`text-[10px] sm:text-[11px] font-medium ${cfg.voteColor} mt-0.5`}>
                {nominee.voteCount} {nominee.voteCount === 1 ? "vote" : "votes"}
              </p>
            </div>
            {/* Podium bar — shorter on mobile */}
            <div
              className={`w-20 sm:w-28 rounded-t-md bg-gradient-to-b ${cfg.barGradient} border-t border-x ${cfg.barBorder} dark:backdrop-blur-sm transition-all duration-200 group-hover:brightness-125 h-[var(--bar-h-mobile)] sm:h-[var(--bar-h)]`}
              style={{ "--bar-h": `${cfg.barH}px`, "--bar-h-mobile": `${Math.round(cfg.barH * MOBILE_BAR_SCALE)}px` } as React.CSSProperties}
            />
          </Link>
        );
      })}
    </div>
  );
}

interface V3NominationLeaderboardProps {
  nominees: V3Nominee[];
  podcastId?: string;
  podcastSlug?: string;
  podcastName?: string;
  /**
   * The show's artwork, for the socket the vote flow opens with. Optional and
   * cosmetic: the pair locks on slug + name, and a board that omits this gets a
   * locked pair with an initialled plate rather than a picker.
   */
  podcastImage?: string;
  onShare?: (context: ShareContext) => void;
  onSuggestGuest?: () => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
  /** Opens the page's auth dialog. Signed-out vote clicks land here. */
  onRequireAuth?: () => void;
  /** Fires once a row's deferred vote actually commits — revalidate the
   *  nominations list so the row's count catches up with the button. */
  onVoteChange?: () => void;
  /** The row a vote just landed on (hooks/useJustVoted.ts, keyed by nomineeKey): it glows and its count pops. */
  glowKey?: string | null;
}

// Slug-first: the signatures routes resolve both, and an X-less nominee has no
// handle at all.
function nomineeIdentifier(nominee: Pick<V3Nominee, "slug" | "xHandle">) {
  return nominee.slug ?? nominee.xHandle.replace(/^@/, "").toLowerCase();
}

/** V3Nominee + this page's podcast → the engage quick-vote target, so a vote
 *  cast from the leaderboard goes through the same postNominationSignature
 *  chokepoint as every other surface. */
/*
 * Shared with the speaker page's board (`components/nomination/leaderboardVoteTarget`),
 * which asks the same question of the same pairing from the other end. It also states
 * the requirement this row cannot see: the flow's quick entry LOCKS the pair, and a
 * show adapts only with a slug AND a name, so `podcastName` is what stands between
 * this button and a pair picker.
 */
function toSignatureTarget(
  nominee: V3Nominee,
  podcast: { id: string; slug: string; name?: string; imageUrl?: string | null },
): SignatureTarget {
  return podcastBoardVoteTarget(nominee, podcast);
}

// Guest URLs are canonical on the profile slug (handle URLs 308-redirect);
// X-less nominees have no handle at all, so the slug is the only valid path.
function guestHref(podcastSlug: string, nominee: Pick<V3Nominee, "slug" | "xHandle">) {
  const identifier = nominee.slug ?? nominee.xHandle.replace("@", "");
  return `/podcasts/${podcastSlug}/guests/${identifier}`;
}

// Stable per-nominee React key — xHandle alone is "" for X-less nominees.
export function nomineeKey(nominee: Pick<V3Nominee, "slug" | "xHandle" | "name">) {
  return nominee.slug ?? (nominee.xHandle || nominee.name);
}

export function V3NominationLeaderboard({ nominees, podcastId = "566c00ab-3814-4815-825e-7efee5b482a4", podcastSlug = "dwarkesh-podcast-9e1ec162", podcastName, podcastImage, onShare, onSuggestGuest, hasMore, isLoadingMore, onLoadMore, titleOverride, subtitleOverride, onRequireAuth, onVoteChange, glowKey = null }: V3NominationLeaderboardProps) {
  const { isAdmin } = useIsAdmin();
  const [sortBy, setSortBy] = useState("votes");
  const [selectedField, setSelectedField] = useState("All");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [modalNominee, setModalNominee] = useState<V3Nominee | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // One engage modal for the whole board, not one per row: a modal rendered
  // inside a row would portal its clicks back up the React tree into the row's
  // own navigation handler. The identifiers whose vote has just committed are
  // latched locally so the button settles before the signatures read catches up.
  const [justVotedFor, setJustVotedFor] = useState<Set<string>>(new Set());
  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: (target) => {
      const key = votedKey(target);
      if (key) setJustVotedFor((prev) => new Set(prev).add(key));
      onVoteChange?.();
    },
  });

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Distinct category slugs across all nominees (labels resolved at render time).
  const activeCategories = ["All", ...Array.from(new Set(nominees.flatMap((n) => n.categories ?? []))).filter(Boolean)] as string[];

  const filtered = nominees
    .filter((n) => {
      if (selectedField !== "All" && !(n.categories ?? []).includes(selectedField)) return false;
      if (search && !n.name.toLowerCase().includes(search.toLowerCase()) && !n.xHandle.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortBy === "trending") return b.trendDelta - a.trendDelta;
      if (sortBy === "recent") {
        // rank 0 = brand-new nomination, show first; otherwise higher rank = fewer votes = more recent
        if (a.rank === 0) return -1;
        if (b.rank === 0) return 1;
        return b.rank - a.rank;
      }
      // "votes" (default) — rank 0 first (new), then rank 1, 2, 3...
      return a.rank - b.rank;
    });

  const top3 = nominees.filter((n) => n.rank >= 1 && n.rank <= 3).sort((a, b) => a.rank - b.rank).slice(0, 3);

  return (
    <V3SectionHeader
      title={titleOverride ?? "Guest Leaderboard"}
      subtitle={subtitleOverride ?? (podcastName ? `Who fans want to see on ${podcastName}` : "Who fans want to see")}
      rightContent={
        onSuggestGuest && (
          <button
            onClick={onSuggestGuest}
            className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
          >
            Nominate a Guest
          </button>
        )
      }
    >
      {/* Frontrunners box — top 3 only */}
      {top3.length >= 3 && (
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.02] overflow-hidden">
          {/* Racing line — animated gold bar signals "live competition in progress" */}
          <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />

          {/* Header */}
          <div className="px-5 pt-4 pb-0">
            <p className="text-base font-semibold text-gray-900 dark:text-white leading-tight">The Frontrunners</p>
            <p className="text-xs text-gray-500 mt-0.5">{podcastName ? `Competing to be ${podcastName}'s next guest` : "Competing to be the next guest"}</p>
          </div>

          <OlympicPodium top3={top3} podcastSlug={podcastSlug} />
        </div>
      )}

      {/* Controls bar: search + filter + sort */}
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
                placeholder="Search nominees…"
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

        {/* Field filter dropdown */}
        {activeCategories.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className={`flex items-center p-2 rounded-lg border transition-colors ${
                  selectedField !== "All"
                    ? "bg-dld-violet/10 text-dld-violet border-dld-violet/30"
                    : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
                title="Filter by category"
              >
                <ListFilter className="w-4 h-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48 max-h-64 overflow-y-auto">
              <DropdownMenuLabel className="text-xs text-gray-500">Filter by category</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {activeCategories.map((field) => (
                <DropdownMenuItem
                  key={field}
                  onClick={() => setSelectedField(field)}
                  className="flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>{field === "All" ? "All" : getCategoryLabel(field)}</span>
                  {selectedField === field && <Check className="w-3.5 h-3.5 text-dld-violet" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Sort dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className={`flex items-center p-2 rounded-lg border transition-colors ${
                sortBy !== "votes"
                  ? "bg-dld-violet/10 text-dld-violet border-dld-violet/30"
                  : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
              }`}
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

      {/* Desktop Table */}
      <div className="hidden md:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden dark:backdrop-blur-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
              <th className="pl-4 pr-2 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-10">#</th>
              <th className="pl-2 pr-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nominee</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-36">Category</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Votes</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-40">Recent Voters</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-64"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
            {filtered.map((nominee) => (
                <tr key={nomineeKey(nominee)} data-vote-glow={glowKey === nomineeKey(nominee) || undefined} className={`hover:bg-gray-50 dark:hover:bg-dld-white/[0.02] transition-colors cursor-pointer${nominee.isNew ? " bg-dld-violet/[0.03] dark:bg-dld-violet/[0.05]" : ""}${glowKey === nomineeKey(nominee) ? " motion-safe:animate-vote-glow" : ""}`} onClick={() => window.location.href = guestHref(podcastSlug, nominee)}>
                  <td className="pl-4 pr-2 py-3"><RankBadge rank={nominee.rank} /></td>
                  <td className="pl-2 pr-4 py-3">
                    <div className="flex items-center gap-3">
                      <NomineeAvatar name={nominee.name} rank={nominee.rank} image={nominee.image} />
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{nominee.name}</p>
                        <p className="text-xs text-gray-500">{nominee.xHandle}</p>
                      </div>
                      <span onClick={(e) => e.stopPropagation()}>
                        <NominationStatusBadge
                          podcastId={podcastId}
                          xHandle={nominee.xHandle}
                          status={nominee.nominationStatus || "accepted"}
                          statusUrl={nominee.statusUrl}
                          statusNote={nominee.statusNote}
                          isAdmin={isAdmin}
                          size="sm"
                        />
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {/* One shared component across every surface that shows taxonomy, so
                        the five of them cannot drift apart. */}
                    {(nominee.taxonomy ?? resolveDisplayTaxonomy(nominee.categories ?? [], [])).length === 0
                      ? <span className="text-xs text-gray-400 dark:text-gray-600">—</span>
                      : <TaxonomyChips chips={nominee.taxonomy ?? resolveDisplayTaxonomy(nominee.categories ?? [], [])} max={1} />}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span data-board-votes className={`inline-block text-sm font-semibold text-gray-900 dark:text-white${glowKey === nomineeKey(nominee) ? " motion-safe:animate-vote-pop" : ""}`}>{nominee.voteCount}</span>
                    {/* The pledge position sits UNDER the vote count rather than in its
                        own column: a column would reserve header space on every board on
                        the platform for a figure almost no row has, which is the empty
                        labelled slot P6a's display law forbids. Absent at zero -- the chip
                        owns that guard (P6a U3). */}
                    <NominationMoneyBadges
                      podcastId={podcastId}
                      xHandle={nominee.xHandle?.replace(/^@/, "") || null}
                      pledgeTotalCents={nominee.pledgeTotalCents}
                      boostTotalCents={nominee.boostTotalCents}
                      className="mt-0.5 justify-end"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end">
                      <VoterAvatars
                        voters={nominee.voters ?? []}
                        voteCount={nominee.voteCount}
                        nomineeName={nominee.name}
                        onOpenAllFans={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setModalNominee(nominee);
                        }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <NominationRowVoteButton
                        podcastId={podcastId}
                        nomineeIdentifier={nomineeIdentifier(nominee)}
                        justVoted={justVotedFor.has(nominationVoteKey(podcastId, nomineeIdentifier(nominee)))}
                        onVote={() => quickVoteEngage.trigger(toSignatureTarget(nominee, { id: podcastId, slug: podcastSlug, name: podcastName, imageUrl: podcastImage }))}
                        onRequireAuth={() => onRequireAuth?.()}
                      />
                      <Link
                        href={guestHref(podcastSlug, nominee)}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all bg-gray-100 dark:bg-dld-white/5 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-dld-white/20"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Link>
                      <button
                        onClick={(e) => { e.stopPropagation(); onShare?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank, imageUrl: nominee.image }); }}
                        className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                        title="Share"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2">
        {filtered.map((nominee) => (
            /* The vote button is a SIBLING of the link, not a child: an engage
               modal opened from inside a whole-card <Link> would navigate the
               page on every click it received. */
            <div key={nomineeKey(nominee)} data-vote-glow={glowKey === nomineeKey(nominee) || undefined} className={`flex items-center gap-2 p-3 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors${nominee.isNew ? " border-dld-violet/20 dark:border-dld-violet/20" : " border-gray-200 dark:border-dld-white/10"}${glowKey === nomineeKey(nominee) ? " motion-safe:animate-vote-glow" : ""}`}>
            <Link href={guestHref(podcastSlug, nominee)} className="flex min-w-0 flex-1 items-center gap-2">
              <RankBadge rank={nominee.rank} />
              <NomineeAvatar name={nominee.name} rank={nominee.rank} image={nominee.image} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white leading-snug line-clamp-2">{nominee.name}</p>
                <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                  {/* Same content as the desktop cell in a denser layout. Easy to miss:
                      this variant renders the SAME information, so leaving it behind would
                      show tags on desktop and hide them on mobile. */}
                  <TaxonomyChips
                    chips={nominee.taxonomy ?? resolveDisplayTaxonomy(nominee.categories ?? [], [])}
                    max={1}
                    variant="text"
                  />
                  <span className="flex items-center flex-shrink-0" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                    <NominationStatusBadge
                      podcastId={podcastId}
                      xHandle={nominee.xHandle}
                      status={nominee.nominationStatus || "accepted"}
                      statusUrl={nominee.statusUrl}
                      statusNote={nominee.statusNote}
                      isAdmin={isAdmin}
                      size="sm"
                    />
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {/* Same badges, same guard. On mobile they ride the row's right-hand
                    cluster rather than a cell, since there is no table here. */}
                <NominationMoneyBadges
                  podcastId={podcastId}
                  xHandle={nominee.xHandle?.replace(/^@/, "") || null}
                  pledgeTotalCents={nominee.pledgeTotalCents}
                  boostTotalCents={nominee.boostTotalCents}
                  className="hidden xs:inline-flex"
                />
                <VoterStack
                  voters={nominee.voters ?? []}
                  voteCount={nominee.voteCount}
                  nomineeName={nominee.name}
                  onOpenAllFans={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setModalNominee(nominee);
                  }}
                />
                <button
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onShare?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank, imageUrl: nominee.image }); }}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </Link>
            <NominationRowVoteButton
              podcastId={podcastId}
              nomineeIdentifier={nomineeIdentifier(nominee)}
              justVoted={justVotedFor.has(nominationVoteKey(podcastId, nomineeIdentifier(nominee)))}
              onVote={() => quickVoteEngage.trigger(toSignatureTarget(nominee, { id: podcastId, slug: podcastSlug, name: podcastName, imageUrl: podcastImage }))}
              onRequireAuth={() => onRequireAuth?.()}
              className="w-20 flex-shrink-0"
            />
            </div>
        ))}
      </div>

      {/* Load More */}
      {(hasMore || isLoadingMore) && (
        <div className="mt-4 flex justify-center">
          <button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="flex items-center gap-2 px-5 py-2 rounded-lg border border-gray-200 dark:border-dld-white/10 bg-gray-50 dark:bg-dld-white/[0.03] text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:text-gray-900 dark:hover:text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading…
              </>
            ) : (
              "Load More"
            )}
          </button>
        </div>
      )}

      {/* Suggest CTA */}
      <div className="mt-4 text-center">
        <button onClick={onSuggestGuest} className="text-sm text-dld-violet hover:text-dld-violet/80 transition-colors">
          + Nominate a Guest
        </button>
      </div>

      {/* All fans modal — opens from +N overflow */}
      <VotersModal
        open={modalNominee !== null}
        onClose={() => setModalNominee(null)}
        podcastId={podcastId}
        podcastSlug={podcastSlug}
        nominee={
          modalNominee
            ? { name: modalNominee.name, xHandle: modalNominee.xHandle, voteCount: modalNominee.voteCount }
            : null
        }
      />

      {/* Rendered once, outside every row — see NominationRowVoteButton's note
          on portal events bubbling through the React tree. */}
      {quickVoteEngage.modal}
    </V3SectionHeader>
  );
}
