"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Eye, TrendingUp, TrendingDown, Minus, Search, Flame, Clock, Trophy, Share2 } from "lucide-react";
import type { V3Nominee } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";
import { NominationStatusBadge } from "@/components/dwarkesh/NominationStatusBadge";
import { useIsAdmin } from "@/hooks/useIsAdmin";

const SORT_OPTIONS = [
  { id: "votes", label: "Top", icon: Trophy },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "recent", label: "New", icon: Clock },
] as const;

const FIELD_FILTERS = ["All", "AI", "History", "Physics", "Economics", "Philosophy", "Technology", "Science", "Game Theory", "Crypto/Math"] as const;

function TrendIndicator({ direction, delta, compact }: { direction: string; delta: number; compact?: boolean }) {
  if (direction === "stable" || delta === 0) {
    return <span className="flex items-center gap-0.5 text-gray-500 text-xs"><Minus className="w-3 h-3" />0</span>;
  }
  if (direction === "up") {
    return <span className="flex items-center gap-0.5 text-emerald-400 text-xs"><TrendingUp className="w-3 h-3" />{compact ? "" : "+"}{delta}</span>;
  }
  return <span className="flex items-center gap-0.5 text-red-400 text-xs"><TrendingDown className="w-3 h-3" />{delta}</span>;
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-gray-900">
        {rank}
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 text-gray-900">
        {rank}
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-white">
        {rank}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
      {rank}
    </span>
  );
}

function NomineeAvatar({ name, rank }: { name: string; rank: number }) {
  const isTop3 = rank <= 3;
  if (isTop3) {
    return (
      <div className="w-9 h-9 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0">
        <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
          <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
            <span className="text-xs font-bold text-dld-gold2">{name.charAt(0)}</span>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-dld-violet/40 to-dld-violet/20 border border-dld-violet/20 flex items-center justify-center text-gray-900 dark:text-white text-sm font-bold flex-shrink-0">
      {name.charAt(0)}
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
    nameColor: "text-dld-gold2",
    voteColor: "text-dld-gold1/70",
    avatarBg: "from-amber-900/50 to-amber-800/30",
    avatarText: "text-dld-gold2",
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
            key={nominee.xHandle}
            href={guestHref(podcastSlug, nominee.xHandle)}
            className="flex flex-col items-center group"
          >
            {/* Info above bar */}
            <div className="flex flex-col items-center mb-1.5 sm:mb-2">
              {/* Avatar */}
              <div
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-gradient-to-br ${cfg.avatarBg} ring-2 ${cfg.ring} ${cfg.glow} flex items-center justify-center transition-transform duration-200 group-hover:scale-105`}
              >
                <span className={`text-sm sm:text-base font-bold ${cfg.avatarText}`}>{nominee.name.charAt(0)}</span>
              </div>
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
  onShare?: (context: ShareContext) => void;
  onSuggestGuest?: () => void;
}

function guestHref(slug: string, xHandle: string) {
  return `/podcasts/${slug}/guests/${xHandle.replace("@", "")}`;
}

export function V3NominationLeaderboard({ nominees, podcastId = "566c00ab-3814-4815-825e-7efee5b482a4", podcastSlug = "dwarkesh-podcast-9e1ec162", onShare, onSuggestGuest }: V3NominationLeaderboardProps) {
  const { isAdmin } = useIsAdmin();
  const [sortBy, setSortBy] = useState("votes");
  const [selectedField, setSelectedField] = useState("All");
  const [search, setSearch] = useState("");

  const filtered = nominees.filter((n) => {
    if (selectedField !== "All" && n.field !== selectedField) return false;
    if (search && !n.name.toLowerCase().includes(search.toLowerCase()) && !n.xHandle.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const top3 = nominees.filter((n) => n.rank <= 3).sort((a, b) => a.rank - b.rank);

  return (
    <V3SectionHeader
      title="Guest Suggestions"
      subtitle="Who fans want to see on Dwarkesh Podcast"
      rightContent={
        onSuggestGuest && (
          <button
            onClick={onSuggestGuest}
            className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
          >
            Suggest a Guest
          </button>
        )
      }
    >
      {/* Forerunners box */}
      {top3.length >= 3 && (
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.02] overflow-hidden">
          {/* Racing line — animated gold bar signals "live competition in progress" */}
          <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />

          {/* Header */}
          <div className="px-5 pt-4 pb-0">
            <p className="text-base font-semibold text-gray-900 dark:text-white leading-tight">The Frontrunners</p>
            <p className="text-xs text-gray-500 mt-0.5">Competing to be Dwarkesh&apos;s next guest</p>
          </div>

          <OlympicPodium top3={top3} podcastSlug={podcastSlug} />
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        {/* Sort */}
        <div className="flex gap-1 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-200 dark:border-dld-white/10 w-fit">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                sortBy === opt.id ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              }`}
            >
              <opt.icon className="w-3.5 h-3.5" />
              {opt.label}
            </button>
          ))}
        </div>
        {/* Search */}
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-700 dark:text-gray-300 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search nominees..."
            className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
          />
        </div>
      </div>

      {/* Field filter pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-3 mb-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        {FIELD_FILTERS.map((field) => (
          <button
            key={field}
            onClick={() => setSelectedField(field)}
            className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors border ${
              selectedField === field
                ? "bg-dld-violet/15 text-dld-violet border-dld-violet/30"
                : "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-dld-white/20"
            }`}
          >
            {field}
          </button>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden dark:backdrop-blur-sm">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-12">#</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Nominee</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-28">Field</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Votes</th>
              <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Trend</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-36"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
            {filtered.map((nominee) => (
                <tr key={nominee.xHandle} className="hover:bg-gray-50 dark:hover:bg-dld-white/[0.02] transition-colors cursor-pointer" onClick={() => window.location.href = guestHref(podcastSlug, nominee.xHandle)}>
                  <td className="px-4 py-3"><RankBadge rank={nominee.rank} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <NomineeAvatar name={nominee.name} rank={nominee.rank} />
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
                    <span className="px-2 py-0.5 text-xs rounded-full bg-gray-100 dark:bg-dld-white/5 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10">
                      {nominee.field}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="text-sm font-semibold text-gray-900 dark:text-white">{nominee.voteCount}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <TrendIndicator direction={nominee.trendDirection} delta={nominee.trendDelta} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link
                        href={guestHref(podcastSlug, nominee.xHandle)}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all bg-gray-100 dark:bg-dld-white/5 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-dld-white/20"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View
                      </Link>
                      <button
                        onClick={(e) => { e.stopPropagation(); onShare?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank }); }}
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
            <Link key={nominee.xHandle} href={guestHref(podcastSlug, nominee.xHandle)} className="flex items-center gap-3 p-3 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
              <RankBadge rank={nominee.rank} />
              <NomineeAvatar name={nominee.name} rank={nominee.rank} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{nominee.name}</p>
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <span className="text-xs text-gray-500">{nominee.field}</span>
                  <TrendIndicator direction={nominee.trendDirection} delta={nominee.trendDelta} compact />
                  <span className="flex items-center" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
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
              <div className="flex items-center gap-1.5">
                <span className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 dark:bg-dld-white/5 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-dld-white/10">
                  <Eye className="w-4 h-4" />
                  <span>{nominee.voteCount}</span>
                </span>
                <button
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onShare?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank }); }}
                  className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </Link>
        ))}
      </div>

      {/* Suggest CTA */}
      <div className="mt-4 text-center">
        <button onClick={onSuggestGuest} className="text-sm text-dld-violet hover:text-dld-violet/80 transition-colors">
          + Nominate a Guest
        </button>
      </div>
    </V3SectionHeader>
  );
}
