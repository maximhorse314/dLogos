"use client";

import React, { useState, useMemo, useCallback, useRef } from "react";
import { ChevronUp, HelpCircle, UserPlus, Share2, MessageCircle, Users } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { TopicCardData } from "./types";

// ─── Colour helpers ───────────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [109, 40, 217];
}
function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function useCardTheme(accentColor: string) {
  return useMemo(() => ({
    headerGlow: `radial-gradient(ellipse 130% 65% at 50% 125%, ${rgba(accentColor, 0.40)} 0%, ${rgba(accentColor, 0.16)} 50%, transparent 70%)`,
    borderGlow: `linear-gradient(to right, transparent, ${rgba(accentColor, 0.75)}, transparent)`,
    categoryBg: rgba(accentColor, 0.14),
    categoryBorder: rgba(accentColor, 0.26),
    categoryText: accentColor,
  }), [accentColor]);
}

// ─── Layout constants ─────────────────────────────────────────────────────────
// Subgrid handles cross-card height alignment — no fixed heights needed.
const CHIP_MIN_H  = 44;  // px — accommodates 2-line question text
const CHIP_GAP    = 6;   // px
const Q_SLOTS     = 2;
const MAX_VISIBLE_GUESTS = 4;

// ─── Question chip ────────────────────────────────────────────────────────────
// Grows with content (up to 2 lines). Upvote and share are self-stretched + centered.
function QuestionChip({
  question, upvoted, onUpvote, onShare,
}: {
  question: { id: string; text: string; voteCount: number };
  upvoted: boolean;
  onUpvote: () => void;
  onShare: () => void;
}) {
  return (
    <div
      className="flex items-stretch w-full rounded-xl bg-gray-50 dark:bg-white/[0.06] border border-gray-200/80 dark:border-white/[0.08] overflow-hidden"
      style={{ minHeight: CHIP_MIN_H }}
      title={question.text}
    >
      <button
        onClick={(e) => { e.stopPropagation(); onUpvote(); }}
        title="Vote to get this question asked when this topic comes up"
        className={`flex-shrink-0 self-stretch flex flex-col items-center justify-center px-2.5 gap-0.5 min-w-[40px] transition-colors ${
          upvoted
            ? "text-dld-violet dark:text-purple-400"
            : "text-gray-400 dark:text-gray-500 hover:text-dld-violet dark:hover:text-purple-400"
        }`}
      >
        <ChevronUp className="w-3.5 h-3.5" />
        <span className="text-[10px] font-bold tabular-nums leading-none">
          {upvoted ? question.voteCount + 1 : question.voteCount}
        </span>
      </button>
      <div className="w-px flex-shrink-0 self-stretch bg-gray-200 dark:bg-white/[0.08]" />
      <span className="flex-1 min-w-0 self-center text-[11.5px] text-gray-600 dark:text-gray-300 line-clamp-2 px-2.5 py-2 leading-relaxed">
        {question.text}
      </span>
      <div className="w-px flex-shrink-0 self-stretch bg-gray-200 dark:bg-white/[0.08]" />
      <button
        onClick={(e) => { e.stopPropagation(); onShare(); }}
        title="Share this question"
        className="flex-shrink-0 self-stretch flex items-center justify-center px-2.5 text-gray-300 dark:text-white/20 hover:text-dld-violet dark:hover:text-dld-violet transition-colors"
      >
        <Share2 className="w-3 h-3" />
      </button>
    </div>
  );
}

// ─── Ask ghost chip ────────────────────────────────────────────────────────────
function AskChip({ onAsk }: { onAsk?: () => void }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onAsk?.(); }}
      className="flex-none flex items-center justify-center gap-2 w-full rounded-xl border border-dashed border-gray-300/80 dark:border-white/[0.10] text-gray-400 dark:text-gray-500 hover:border-dld-violet/50 hover:text-dld-violet dark:hover:border-dld-violet/40 dark:hover:text-dld-violet/90 transition-all duration-200 px-2.5"
      style={{ minHeight: CHIP_MIN_H }}
    >
      <HelpCircle className="w-3.5 h-3.5 flex-shrink-0" />
      <span className="text-[11.5px] font-medium">Ask a question</span>
    </button>
  );
}

// ─── Questions empty state ─────────────────────────────────────────────────────
// flex-1 so it expands to fill remaining space when the subgrid row is taller
// than its natural content height (e.g. a sibling card has more questions).
function QuestionsEmptyState() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-1.5 py-3 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.07] bg-gray-50/60 dark:bg-white/[0.02] text-gray-300 dark:text-white/20">
      <MessageCircle className="w-5 h-5" strokeWidth={1.5} />
      <span className="text-[11px] font-medium tracking-wide">No questions yet</span>
    </div>
  );
}

// ─── Guests empty state ────────────────────────────────────────────────────────
// flex-1 for the same subgrid-fill reason.
function GuestsEmptyState() {
  return (
    <div className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.07] bg-gray-50/60 dark:bg-white/[0.02] text-gray-300 dark:text-white/20">
      <Users className="w-4.5 h-4.5 flex-shrink-0" strokeWidth={1.5} />
      <span className="text-[11px] font-medium tracking-wide">No guests suggested yet</span>
    </div>
  );
}

// ─── Guest avatar popover ──────────────────────────────────────────────────────
// Hover to open. onOpenAutoFocus/onCloseAutoFocus prevent Radix from
// shifting keyboard focus (which causes the button-focus ring on hover).
function GuestAvatarPopover({
  guest, isOpen, onOpen, onClose, onShare,
}: {
  guest: TopicCardData["guests"][number];
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onShare: () => void;
}) {
  const [upvoted, setUpvoted] = useState(false);

  return (
    <Popover open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <PopoverTrigger asChild>
        {/* tabIndex={-1} + outline-none prevent the focus ring on hover */}
        <div
          tabIndex={-1}
          className="flex-shrink-0 cursor-pointer outline-none"
          onMouseEnter={onOpen}
          onMouseLeave={onClose}
          onClick={(e) => e.stopPropagation()}
        >
          <GoldRingAvatar
            name={guest.name}
            imageUrl={imageUrlOr(guest.image)}
            size="md"
          />
        </div>
      </PopoverTrigger>
      <PopoverContent
        className="w-52 p-0 overflow-hidden rounded-xl border border-gray-200 dark:border-white/[0.10] bg-white dark:bg-gray-900 shadow-xl shadow-black/20"
        sideOffset={8}
        // Prevent Radix from auto-focusing inside the popover or
        // returning focus to the trigger — eliminates the hover focus ring.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={onOpen}
        onMouseLeave={onClose}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Identity */}
        <div className="px-3 pt-3 pb-2.5 flex items-center gap-2.5">
          <GoldRingAvatar
            name={guest.name}
            imageUrl={imageUrlOr(guest.image)}
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-gray-900 dark:text-white leading-tight truncate">
              {guest.name}
            </p>
            <p className="text-[10.5px] text-gray-400 dark:text-gray-500 truncate mt-0.5">
              {guest.field}
            </p>
          </div>
        </div>

        {/* Separator */}
        <div className="h-px bg-gray-100 dark:bg-white/[0.06]" />

        {/* Action row — left: upvote  |  right: share */}
        <div className="flex">
          <button
            onClick={(e) => { e.stopPropagation(); setUpvoted((v) => !v); }}
            title="Vote for this guest to address this topic on the podcast"
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-3 rounded-bl-xl transition-colors ${
              upvoted
                ? "bg-dld-violet/10 text-dld-violet dark:text-purple-400"
                : "text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.05] hover:text-dld-violet dark:hover:text-dld-violet"
            }`}
          >
            <ChevronUp className={`w-4 h-4 ${upvoted ? "stroke-[2.5]" : ""}`} />
            <span className="text-[12px] font-bold tabular-nums leading-none">
              {upvoted ? guest.voteCount + 1 : guest.voteCount}
            </span>
            <span className="text-[9.5px] text-gray-400 dark:text-gray-500 leading-none">votes</span>
          </button>
          <div className="w-px self-stretch bg-gray-100 dark:bg-white/[0.06]" />
          <button
            onClick={(e) => { e.stopPropagation(); onShare(); }}
            className="flex-1 flex flex-col items-center justify-center gap-1 py-3 rounded-br-xl text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/[0.05] hover:text-dld-violet dark:hover:text-dld-violet transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span className="text-[11px] font-medium leading-none">Share</span>
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─── Guest avatar stack ────────────────────────────────────────────────────────
function GuestAvatarStack({
  guests, onShareGuest,
}: {
  guests: TopicCardData["guests"];
  onShareGuest?: (guest: TopicCardData["guests"][number]) => void;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openGuest = (i: number) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpenIdx(i);
  };
  const closeGuest = () => {
    closeTimer.current = setTimeout(() => setOpenIdx(null), 80);
  };

  if (guests.length === 0) return null; // handled by GuestsEmptyState

  const visible = guests.slice(0, MAX_VISIBLE_GUESTS);
  const overflow = guests.length - MAX_VISIBLE_GUESTS;

  const nameStr =
    guests.length === 1
      ? guests[0].name
      : guests.length === 2
      ? `${guests[0].name.split(" ")[0]} & ${guests[1].name.split(" ")[0]}`
      : `${guests[0].name.split(" ")[0]}, ${guests[1].name.split(" ")[0]} +${guests.length - 2}`;

  return (
    <div className="flex items-center gap-2.5">
      <div className="flex -space-x-2.5 flex-shrink-0">
        {visible.map((guest, i) => (
          <GuestAvatarPopover
            key={guest.xHandle}
            guest={guest}
            isOpen={openIdx === i}
            onOpen={() => openGuest(i)}
            onClose={closeGuest}
            onShare={() => onShareGuest?.(guest)}
          />
        ))}
        {overflow > 0 && (
          <div className="w-10 h-10 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0">
            <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 flex items-center justify-center">
              <span className="text-[10px] font-bold text-dld-goldInk">+{overflow}</span>
            </div>
          </div>
        )}
      </div>
      <span className="text-[11px] text-gray-500 dark:text-gray-400 truncate flex-1 min-w-0">
        {nameStr}
      </span>
    </div>
  );
}

// ─── Main card ────────────────────────────────────────────────────────────────
interface TopicCardProps {
  card: TopicCardData;
  onAskQuestion?: (topicId: string) => void;
  onSuggestGuest?: () => void;
  onShare?: (card: TopicCardData) => void;
  onShareQuestion?: (topicId: string, questionId: string) => void;
  onShareGuest?: (topicId: string, guest: TopicCardData["guests"][number]) => void;
  onScrollToNominations?: () => void;
}

export function TopicCard({
  card, onAskQuestion, onSuggestGuest, onShare, onShareQuestion, onShareGuest,
}: TopicCardProps) {
  const { accentColor } = card;
  const theme = useCardTheme(accentColor);
  const [upvotedQuestions, setUpvotedQuestions] = useState<Set<string>>(new Set());
  const [upvotedTopic, setUpvotedTopic] = useState(false);
  const visibleQuestions = card.questions.slice(0, Q_SLOTS);
  const extraQuestions = Math.max(0, card.totalQuestionCount - Q_SLOTS);

  const toggleQuestionUpvote = useCallback((id: string) => {
    setUpvotedQuestions((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  return (
    // ── Subgrid card: spans 4 parent rows, one per zone.
    // row-gap:0 overrides the parent's gap so sections have no internal spacing.
    // The parent's gap-4 still applies BETWEEN card row groups.
    // position:relative keeps the hover-border (absolute) inside the card boundary.
    <div
      className="row-span-4 grid grid-rows-subgrid relative rounded-2xl overflow-hidden border border-gray-200/70 dark:border-white/[0.07] cursor-pointer group"
      style={{ rowGap: 0 }}
    >

      {/* ══ ZONE 1 — TOPIC HEADER ══════════════════════════════════════════
          flex-col so title is top-aligned (user's request: 1-line titles
          align with the first line of 2-line titles in the same row).
          flex-1 spacer between title and vote row keeps vote at the bottom
          regardless of how tall the row gets via subgrid.
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col px-4 pt-4 pb-7 relative overflow-hidden">
        {/* Dark base */}
        <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, #090910, #0e0e1a)" }} />
        {/* Accent glow */}
        <div className="absolute inset-0 pointer-events-none" style={{ background: theme.headerGlow }} />

        {/* Category — above title */}
        <span className="relative z-10 flex-none text-[9px] font-semibold uppercase tracking-widest text-white/35">
          {card.category}
        </span>

        {/* Title */}
        <h3
          className="relative z-10 flex-none font-author text-[22px] font-medium leading-tight text-white line-clamp-2 mt-1.5"
          title={card.title}
          style={{ textShadow: "0 2px 12px rgba(0,0,0,0.8)" }}
        >
          {card.title}
        </h3>

        {/* Vote pill — commented out
        <div className="flex-1 min-h-[18px]" />
        <button
          onClick={(e) => { e.stopPropagation(); setUpvotedTopic((v) => !v); }}
          title="Your vote makes this topic more likely to be covered on the podcast"
          className={`relative z-10 flex-none self-start flex items-center gap-1.5 transition-colors duration-200 ${
            upvotedTopic
              ? "text-dld-violet"
              : "text-white/40 hover:text-white/75"
          }`}
        >
          <ChevronUp className="w-3 h-3 flex-shrink-0" />
          <span className="text-[12px] font-bold tabular-nums leading-none">
            {upvotedTopic ? card.topicUpvotes + 1 : card.topicUpvotes}
          </span>
          <span className="text-[10px] font-medium leading-none opacity-70">
            votes
          </span>
        </button>
        */}
      </div>

      {/* ══ ZONE 2 — QUESTIONS ═════════════════════════════════════════════
          flex-col so flex-1 children (empty state / spacer) fill the row.
          The ask chip is always at the bottom via the flex-1 spacer pattern.
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col px-4 pt-3.5 pb-3.5 bg-white dark:bg-[#141024] border-t border-white/[0.05]">
        {/* Label row */}
        <div className="flex-none flex items-center justify-between mb-2">
          <p className="text-[9px] uppercase tracking-[0.12em] font-bold text-gray-400 dark:text-gray-500 leading-none">
            Top questions
          </p>
          {extraQuestions > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); onAskQuestion?.(card.id); }}
              className="text-[10px] tabular-nums leading-none text-gray-400 dark:text-gray-500 hover:text-dld-violet transition-colors"
            >
              +{extraQuestions} more
            </button>
          )}
        </div>

        {/* Chip track — fills remaining space; ask chip always at bottom */}
        <div className="flex-1 flex flex-col" style={{ gap: CHIP_GAP }}>
          {visibleQuestions.length === 0 ? (
            <>
              {/* Empty state: flex-1 expands to fill subgrid row height */}
              <QuestionsEmptyState />
              <AskChip onAsk={() => onAskQuestion?.(card.id)} />
            </>
          ) : (
            <>
              {visibleQuestions.map((q) => (
                <QuestionChip
                  key={q.id}
                  question={q}
                  upvoted={upvotedQuestions.has(q.id)}
                  onUpvote={() => toggleQuestionUpvote(q.id)}
                  onShare={() => onShareQuestion?.(card.id, q.id)}
                />
              ))}
              <AskChip onAsk={() => onAskQuestion?.(card.id)} />
            </>
          )}
        </div>
      </div>

      {/* ══ ZONE 3 — GUESTS ════════════════════════════════════════════════
          flex-col so GuestsEmptyState (flex-1) fills the subgrid row.
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="flex flex-col px-4 pt-3 pb-3.5 bg-gray-50 dark:bg-white/[0.03]">
        <p className="flex-none text-[9px] uppercase tracking-[0.12em] font-bold text-gray-400 dark:text-gray-500 mb-1.5">
          Could be discussed by
        </p>
        {card.guests.length === 0 ? (
          <GuestsEmptyState />
        ) : (
          <GuestAvatarStack
            guests={card.guests}
            onShareGuest={(guest) => onShareGuest?.(card.id, guest)}
          />
        )}
      </div>

      {/* ══ ZONE 4 — CTA ═══════════════════════════════════════════════════ */}
      <div className="px-4 pb-4 pt-2 bg-white dark:bg-[#141024] flex items-center gap-2">
        <button
          onClick={(e) => { e.stopPropagation(); onSuggestGuest?.(); }}
          className="group/cta flex-1 h-9 relative overflow-hidden flex items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold bg-gradient-to-r from-dld-violet to-purple-600 text-white hover:shadow-[0_0_22px_rgba(109,40,217,0.45)] hover:scale-[1.02] transition-all duration-300"
        >
          <span className="absolute inset-0 -translate-x-full group-hover/cta:translate-x-full transition-transform duration-500 ease-in-out bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-12" />
          <UserPlus className="w-3.5 h-3.5 relative z-10" />
          <span className="relative z-10">Suggest a Guest</span>
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onShare?.(card); }}
          title="Share this topic"
          className="flex-shrink-0 h-9 w-9 flex items-center justify-center rounded-xl border border-gray-200 dark:border-white/[0.08] text-gray-400 dark:text-gray-500 hover:text-dld-violet dark:hover:text-dld-violet hover:border-dld-violet/40 dark:hover:border-dld-violet/40 transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Hover border — absolute so it is NOT a subgrid item */}
      <div
        className="absolute bottom-0 inset-x-0 h-px pointer-events-none z-[30] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{ background: theme.borderGlow }}
      />
    </div>
  );
}
