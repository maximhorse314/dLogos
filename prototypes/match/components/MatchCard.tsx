"use client";

import React from "react";
import { ArrowUpRight, Radio, Sparkles, Timer, TrendingUp } from "lucide-react";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { imageUrlOr } from "@/lib/images/renderable";
import { getInitials } from "@/utils/utils";
import { formatCount, formatUsd } from "./deckLogic";
import { Sparkline } from "./Sparkline";
import type { MatchItem, RoomStatus } from "./types";

interface MatchCardProps {
  item: MatchItem;
  /** 1-based position shown as "03 / 10". */
  position: number;
  total: number;
  /** Full-room link is only actionable on the top card. */
  interactive?: boolean;
  onOpenRoom?: (item: MatchItem) => void;
}

const STATUS: Record<RoomStatus, { label: string; icon: typeof TrendingUp; className: string }> = {
  new: {
    label: "Nobody's asked yet",
    icon: Sparkles,
    className: "border-dld-gold3/40 bg-dld-gold3/10 text-dld-gold2",
  },
  surging: {
    label: "Surging",
    icon: TrendingUp,
    className: "border-dld-violet/40 bg-dld-violet/10 text-dld-violet dark:text-violet-300",
  },
  closingIn: {
    label: "Closing in",
    icon: Timer,
    className: "border-dld-violet/30 bg-dld-violet/[0.06] text-dld-violet dark:text-violet-300",
  },
  open: {
    label: "Live room",
    icon: Radio,
    className:
      "border-gray-200 bg-gray-50 text-gray-600 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-gray-400",
  },
};

/**
 * Reason lines mark their emphasis with `**…**` so the copy stays readable in
 * `data.ts`. Rendered as real elements — never via dangerouslySetInnerHTML.
 */
function EmphasisedText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-semibold text-gray-900 dark:text-white">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export function MatchCard({ item, position, total, interactive = false, onOpenRoom }: MatchCardProps) {
  const status = STATUS[item.status];
  const StatusIcon = status.icon;
  const isFresh = item.kind === "fresh";
  const firstFriend = item.friends[0]?.name.split(" ")[0] ?? "Someone";

  return (
    <article className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-dld-white/10 dark:bg-[#0d0d12] dark:shadow-black/40">
      <div className="flex flex-1 flex-col gap-5 p-6">
        {/* Status + position */}
        <div className="flex items-center justify-between">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] ${status.className}`}
          >
            <StatusIcon className="h-3 w-3" aria-hidden />
            {status.label}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-gray-400 dark:text-gray-600">
            {String(position).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
        </div>

        {/* Speaker × show */}
        <div className="flex items-center gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            <GoldRingAvatar
              name={item.speaker.name}
              imageUrl={imageUrlOr(item.speaker.imageUrl)}
              size="xl"
            />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                {item.speaker.name}
              </div>
              <div className="truncate text-xs text-gray-500 dark:text-gray-500">
                {item.speaker.tags.slice(0, 2).join(" · ")}
              </div>
            </div>
          </div>

          {/* Direction matters: the guest is going *onto* the show. */}
          <BlinkerArrow size="md" className="shrink-0" />
          <span className="sr-only">on</span>

          <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
            <PodcastGradientBorder>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrlOr(item.show.imageUrl)}
                alt={item.show.name}
                loading="lazy"
                className="h-[54px] w-[54px] rounded-[8px] object-cover"
              />
            </PodcastGradientBorder>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
                {item.show.name}
              </div>
              <div className="truncate text-xs text-gray-500 dark:text-gray-500">{item.show.host}</div>
            </div>
          </div>
        </div>

        {/* Why this card is in your deck */}
        <p className="text-center text-xs leading-relaxed text-gray-500 dark:text-gray-400">
          <EmphasisedText text={item.reason} />
        </p>

        {/* The question */}
        {item.question && (
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-gray-600">
              {isFresh ? "What you'd open with" : "Top question in the room"}
            </div>
            <p className="mt-2 text-sm leading-snug text-gray-800 dark:text-gray-200">
              &ldquo;{item.question}&rdquo;
            </p>
            {item.questionVotes ? (
              <div className="mt-2 text-[11px] text-gray-400 dark:text-gray-600">
                {formatCount(item.questionVotes)} people want this asked
              </div>
            ) : null}
          </div>
        )}

        {/* Stats */}
        <div className="mt-auto flex items-end justify-between gap-3">
          {isFresh ? (
            <div>
              <div className="text-lg font-bold text-dld-gold2">Be #1</div>
              <div className="text-[11px] text-gray-500 dark:text-gray-500">Your vote opens the room</div>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
                    {formatCount(item.votes)}
                  </span>
                  <span className="text-xs font-semibold text-emerald-500">↑{item.votesToday}</span>
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-500">Voters · today</div>
              </div>
              <div>
                <div className="text-lg font-bold tabular-nums text-dld-gold2">
                  {formatUsd(item.pledgedUsd)}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-500">Pledged</div>
              </div>
              <Sparkline series={item.momentum} className="mb-1 text-dld-violet" />
            </>
          )}
        </div>
      </div>

      {/* Friends + full-room escape hatch */}
      <div className="flex items-center gap-3 border-t border-gray-200 px-6 py-3 dark:border-dld-white/10">
        <div className="flex -space-x-2">
          {item.friends.slice(0, 3).map((f) => (
            <HexagonVoterAvatar
              key={f.id}
              src={f.imageUrl}
              alt={f.name}
              initials={getInitials(f.name)}
              size="xs"
            />
          ))}
        </div>
        <span className="min-w-0 flex-1 truncate text-[11px] text-gray-500 dark:text-gray-500">
          <strong className="font-semibold text-gray-700 dark:text-gray-300">{firstFriend}</strong>
          {isFresh
            ? ` and ${Math.max(1, item.friends.length - 1)} others follow both`
            : ` +${Math.max(1, item.friends.length - 1)} already voted`}
        </span>
        {item.href && (
          <button
            type="button"
            disabled={!interactive}
            onClick={() => onOpenRoom?.(item)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gray-200 px-2.5 py-1 text-[11px] font-medium text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet disabled:pointer-events-none dark:border-dld-white/10 dark:text-gray-400 dark:hover:text-violet-300"
          >
            Full room
            <ArrowUpRight className="h-3 w-3" aria-hidden />
          </button>
        )}
      </div>
    </article>
  );
}
