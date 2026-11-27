"use client";

import React, { useState, useMemo, useCallback } from "react";
import Image from "next/image";
import { Vote, Share2, TrendingUp, TrendingDown, Minus, PenLine, ChevronUp, MessageSquarePlus } from "lucide-react";
import { imageUrlOr } from "@/lib/images/renderable";
import { abbreviateFullName } from "@/utils/utils";
import type { NominationCardData } from "./types";

// ─── Colour helpers ───────────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [109, 40, 217];
}
function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function useCardTheme(accentColor: string) {
  return useMemo(() => {
    const lum = luminance(accentColor);
    return {
      // Tighter ellipse, pushed further down, lower opacity — subtle ambient warmth only
      bottomGlow: `radial-gradient(ellipse 90% 50% at 50% 122%, ${rgba(accentColor, 0.38)} 0%, ${rgba(accentColor, 0.16)} 45%, transparent 68%)`,
      hoverBorderColor: rgba(accentColor, 0.38),
      // y=8px pushes shadow down so it spreads sides+bottom, not upward
      hoverDropShadow: `drop-shadow(0 8px 12px ${rgba(accentColor, 0.22)})`,
      blurBrightness: 0.21 + lum * 0.13,
      blurSaturation: 2.0 - lum * 0.4,
      accent: accentColor,
    };
  }, [accentColor]);
}

// ─── Layout constants ─────────────────────────────────────────────────────────
const CHIP_H        = 36; // px
const CHIP_GAP      = 6;  // px
const TOPIC_SLOTS   = 2;  // real topic chips
const TOTAL_CHIPS   = TOPIC_SLOTS + 1; // + 1 suggest chip
const TOPIC_TRACK_H = TOTAL_CHIPS * CHIP_H + (TOTAL_CHIPS - 1) * CHIP_GAP; // 120px

// ─── Rank badge colour ────────────────────────────────────────────────────────
const RANK_TEXT: Record<number, string> = {
  1: "text-amber-300",
  2: "text-slate-300",
  3: "text-orange-300",
};

// ─── Trend ────────────────────────────────────────────────────────────────────
function TrendBadge({ direction, delta }: { direction: "up" | "down" | "stable"; delta: number }) {
  if (direction === "up")
    return (
      <span className="inline-flex items-center gap-0.5 text-emerald-500 dark:text-emerald-400">
        <TrendingUp className="w-3 h-3" />
        <span className="text-[11px] font-semibold tabular-nums">+{delta}</span>
      </span>
    );
  if (direction === "down")
    return (
      <span className="inline-flex items-center gap-0.5 text-rose-400">
        <TrendingDown className="w-3 h-3" />
        <span className="text-[11px] font-semibold tabular-nums">−{delta}</span>
      </span>
    );
  return <span className="text-gray-400"><Minus className="w-3 h-3" /></span>;
}

// ─── Topic chip ───────────────────────────────────────────────────────────────
// title= on the wrapper provides a native browser tooltip with the full text.
function TopicChip({
  topic,
  upvoted,
  onUpvote,
}: {
  topic: { id: string; text: string; upvotes: number };
  upvoted: boolean;
  onUpvote: () => void;
}) {
  return (
    <div
      className="flex-none flex items-center w-full rounded-xl bg-gray-100 dark:bg-white/[0.07] border border-gray-200/80 dark:border-white/[0.09] overflow-hidden"
      style={{ height: CHIP_H }}
      title={topic.text}
    >
      <button
        onClick={onUpvote}
        className={`flex-shrink-0 flex items-center gap-1 h-full px-2.5 transition-colors ${
          upvoted
            ? "text-dld-violet dark:text-purple-400"
            : "text-gray-400 dark:text-gray-500 hover:text-dld-violet dark:hover:text-purple-400"
        }`}
      >
        <ChevronUp className="w-3.5 h-3.5" />
        <span className="text-[11px] font-bold tabular-nums leading-none">
          {upvoted ? topic.upvotes + 1 : topic.upvotes}
        </span>
      </button>
      <div className="w-px flex-shrink-0 bg-gray-200 dark:bg-white/[0.08]" style={{ height: 20 }} />
      <span className="flex-1 text-[12px] font-medium text-gray-700 dark:text-gray-200 truncate px-2.5 leading-none">
        {topic.text}
      </span>
    </div>
  );
}

// ─── Suggest chip (3rd slot, always present) ──────────────────────────────────
function SuggestChip({ onSuggest }: { onSuggest?: () => void }) {
  return (
    <button
      onClick={onSuggest}
      className="flex-none flex items-center justify-center gap-2 w-full rounded-xl border border-dashed border-gray-300/80 dark:border-white/[0.10] text-gray-400 dark:text-gray-500 hover:border-dld-violet/50 hover:text-dld-violet dark:hover:border-dld-violet/40 dark:hover:text-dld-violet/90 transition-all duration-200 px-2.5"
      style={{ height: CHIP_H }}
    >
      <PenLine className="w-3.5 h-3.5 flex-shrink-0" />
      <span className="text-[12px] font-medium">Suggest new topic</span>
    </button>
  );
}

// ─── Empty state (no topics) ─────────────────────────────────────────────────
// Non-interactive — purely visual signal. The suggest chip below is the CTA.
function EmptyTopicsState() {
  const slotH = TOPIC_SLOTS * CHIP_H + (TOPIC_SLOTS - 1) * CHIP_GAP; // 78px
  return (
    <div
      className="flex-none w-full flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.07] bg-gray-50/60 dark:bg-white/[0.02] text-gray-300 dark:text-white/20"
      style={{ height: slotH }}
    >
      <MessageSquarePlus className="w-5 h-5" strokeWidth={1.5} />
      <span className="text-[11px] font-medium tracking-wide">No topics yet</span>
    </div>
  );
}

// ─── Main card ────────────────────────────────────────────────────────────────
interface NominationCarouselCardProps {
  card: NominationCardData;
  onVote?: (xHandle: string) => void;
  onShare?: (card: NominationCardData) => void;
  onSuggestTopic?: () => void;
  onScrollToTopics?: () => void;
}

export function NominationCarouselCard({
  card,
  onVote,
  onShare,
  onSuggestTopic,
  onScrollToTopics,
}: NominationCarouselCardProps) {
  const { guest, featuredTopic, accentColor, podcastImage, communityTopics, totalTopicCount } = card;
  const theme = useCardTheme(accentColor);
  const [hasVoted, setHasVoted]           = useState(false);
  const [upvotedTopics, setUpvotedTopics] = useState<Set<string>>(new Set());

  const rankText = RANK_TEXT[guest.rank] ?? "text-white/55";

  const sortedTopics = useMemo(
    () => [...communityTopics].sort((a, b) => b.upvotes - a.upvotes).slice(0, TOPIC_SLOTS),
    [communityTopics]
  );
  const extraTopics = Math.max(0, totalTopicCount - TOPIC_SLOTS);

  const toggleUpvote = useCallback((id: string) => {
    setUpvotedTopics(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  return (
    <div
      className="group relative h-full flex flex-col rounded-2xl overflow-hidden border border-gray-200/70 dark:border-white/[0.07] cursor-pointer"
    >

      {/* ════════════ ARTWORK ZONE ════════════════════════════════════════ */}
      <div className="relative flex-none overflow-hidden" style={{ height: 290 }}>

        {/* Blurred podcast art */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <Image src={imageUrlOr(podcastImage)} alt="" fill className="object-cover"
            style={{ filter: `blur(48px) brightness(${theme.blurBrightness}) saturate(${theme.blurSaturation})`, transform: "scale(1.5)" }}
            sizes="1px" priority={false}
          />
        </div>

        <div className="absolute inset-0 z-[1] bg-black/80" />
        <div className="absolute inset-0 z-[2] pointer-events-none" style={{ background: theme.bottomGlow }} />

        {/* Speaker photo */}
        <div
          className="absolute inset-0 z-[3]"
          style={{
            maskImage:       "radial-gradient(ellipse 94% 100% at 50% 24%, black 32%, rgba(0,0,0,0.78) 50%, rgba(0,0,0,0.25) 68%, transparent 82%)",
            WebkitMaskImage: "radial-gradient(ellipse 94% 100% at 50% 24%, black 32%, rgba(0,0,0,0.78) 50%, rgba(0,0,0,0.25) 68%, transparent 82%)",
          }}
        >
          <Image
            src={imageUrlOr(guest.image)}
            alt={guest.name}
            fill
            className="object-cover object-center"
            style={{ objectPosition: "center 10%" }}
            sizes="(max-width: 640px) 90vw, (max-width: 1024px) 45vw, 360px"
          />
        </div>

        {/* Frosted glass fade — replaces solid vignette, blurs image behind text */}
        <div
          className="absolute bottom-0 left-0 right-0 z-[5] backdrop-blur-xl pointer-events-none"
          style={{
            height: "100%",
            maskImage:       "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.05) 40%, rgba(0,0,0,0.25) 60%, rgba(0,0,0,0.6) 78%, black 100%)",
            WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.05) 40%, rgba(0,0,0,0.25) 60%, rgba(0,0,0,0.6) 78%, black 100%)",
            background: "transparent",
          }}
        />

        {/* Rank badge */}
        <div className="absolute top-3 right-3 z-[10]">
          <div
            className="backdrop-blur-[14px] rounded-full px-2.5 py-1 flex items-center gap-1.5"
            style={{
              background: "rgba(4, 2, 12, 0.90)",
              border: `1px solid ${rgba(accentColor, 0.35)}`,
              boxShadow: `0 0 0 1px rgba(255,255,255,0.07) inset, 0 0 14px ${rgba(accentColor, 0.22)}`,
            }}
          >
            <span className={`text-[13px] font-black leading-none tracking-tight ${rankText}`}>
              #{guest.rank}
            </span>
            <span className="w-px h-3 bg-white/15 rounded-full flex-shrink-0" />
            <span className="text-[9px] text-white/45 font-semibold tracking-widest uppercase leading-none">
              Pick
            </span>
          </div>
        </div>

        {/* Heading: name + "on" + topic — bottom of artwork zone */}
        <div className="absolute bottom-0 left-0 right-0 z-[10] px-4 pb-4">
          <div
            className="flex items-baseline gap-2 mb-1.5 min-w-0"
            style={{ textShadow: "0 1px 6px rgba(0,0,0,0.9)" }}
          >
            <span
              className="text-[13px] font-bold tracking-[0.08em] uppercase shrink-0"
              style={{ color: "rgba(255,255,255,0.72)" }}
            >
              {abbreviateFullName(guest.name)}
            </span>
            <span
              className="text-[11px] font-semibold tracking-[0.05em] shrink-0"
              style={{ color: "rgba(255,255,255,0.38)" }}
            >
              on
            </span>
          </div>
          <p className="font-author text-[22px] font-bold leading-tight truncate text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-300">
            {featuredTopic.title}
          </p>
        </div>
      </div>

      {/* ════════════ INFO ZONE ═══════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col px-4 pt-4 pb-4 bg-white dark:bg-[#141024] border-t border-gray-100 dark:border-white/[0.05]">

        {/* Vote count + trend */}
        <div className="h-7 flex-none flex items-center gap-2">
          <span className="text-[13px] font-bold text-gray-900 dark:text-white tabular-nums">
            {guest.voteCount.toLocaleString()}
          </span>
          <span className="text-[11px] text-gray-400 dark:text-gray-500">votes</span>
          <TrendBadge direction={guest.trendDirection} delta={guest.trendDelta} />
        </div>

        {/* "Could talk about" label + overflow link */}
        <div className="flex-none flex items-center justify-between mt-3">
          <p className="text-[9.5px] uppercase tracking-[0.11em] font-bold text-gray-400 dark:text-gray-500">
            Could talk about
          </p>
          {extraTopics > 0 && (
            <button
              onClick={onScrollToTopics}
              className="text-[10px] tabular-nums text-gray-400 dark:text-gray-500 hover:text-dld-violet transition-colors"
            >
              +{extraTopics} more
            </button>
          )}
        </div>

        {/* Topic list: [topic][topic][suggest] — always 3 slots */}
        <div className="flex-none flex flex-col mt-2" style={{ height: TOPIC_TRACK_H, gap: CHIP_GAP }}>
          {sortedTopics.length === 0 ? (
            <>
              <EmptyTopicsState />
              <SuggestChip onSuggest={onSuggestTopic} />
            </>
          ) : (
            <>
              {sortedTopics.map(topic => (
                <TopicChip
                  key={topic.id}
                  topic={topic}
                  upvoted={upvotedTopics.has(topic.id)}
                  onUpvote={() => toggleUpvote(topic.id)}
                />
              ))}
              {/* Invisible spacers to keep suggest chip anchored at slot 3 */}
              {Array.from({ length: TOPIC_SLOTS - sortedTopics.length }).map((_, i) => (
                <div key={`gap-${i}`} style={{ height: CHIP_H }} aria-hidden />
              ))}
              <SuggestChip onSuggest={onSuggestTopic} />
            </>
          )}
        </div>

        {/* Breathing room above CTAs */}
        <div className="flex-1 min-h-[12px]" />

        {/* CTAs */}
        <div className="h-9 flex-none flex items-center gap-2 mt-1">
          {hasVoted ? (
            <button
              onClick={() => onShare?.(card)}
              className="flex-1 h-full flex items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:shadow-[0_0_20px_rgba(16,185,129,0.35)] transition-all duration-300"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share to Rally
            </button>
          ) : (
            <button
              onClick={() => { setHasVoted(true); onVote?.(guest.xHandle); }}
              className="group/vote flex-1 h-full relative overflow-hidden flex items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold bg-gradient-to-r from-dld-violet to-purple-600 text-white hover:shadow-[0_0_22px_rgba(109,40,217,0.45)] hover:scale-[1.02] transition-all duration-300"
            >
              <span className="absolute inset-0 -translate-x-full group-hover/vote:translate-x-full transition-transform duration-500 ease-in-out bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-12" />
              <Vote className="w-3.5 h-3.5 relative z-10" />
              <span className="relative z-10">Vote for this Guest</span>
            </button>
          )}

          <button
            onClick={() => onShare?.(card)}
            className="flex-shrink-0 w-9 h-9 flex items-center justify-center rounded-xl border border-gray-200 dark:border-white/[0.08] hover:border-gray-300 dark:hover:border-white/15 text-gray-400 dark:text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-all"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>

      </div>

      {/* Hover — bottom border line only, forerunners style */}
      <div
        className="absolute bottom-0 inset-x-0 h-px pointer-events-none z-[30] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{ background: `linear-gradient(to right, transparent, ${rgba(accentColor, 0.75)}, transparent)` }}
      />
    </div>
  );
}
