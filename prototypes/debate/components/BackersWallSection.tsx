"use client";

import React, { useMemo, useState } from "react";
import { Crown, Quote, User } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { DebateData, RecentBacker } from "./types";
import { CountUpUsd } from "./CountUpUsd";

interface BackersWallSectionProps {
  data: DebateData;
}

function SidePill({ side, data }: { side: "A" | "B"; data: DebateData }) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  const tint =
    side === "A"
      ? "bg-rose-50 text-rose-700 ring-1 ring-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
      : "bg-blue-50 text-blue-700 ring-1 ring-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${tint}`}>
      Backing {speaker.name.split(" ")[0]}
    </span>
  );
}

const HEX_CLIP = "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)";

/**
 * Silhouette hex used when a backer chose to stay anonymous. Matches the
 * proportions of HexagonVoterAvatar so anonymous rows sit at the same height
 * as named ones.
 */
function AnonymousHex({ size }: { size: "sm" | "md" | "lg" }) {
  const dim = size === "sm" ? "h-8 w-8" : size === "md" ? "h-10 w-10" : "h-12 w-12";
  const icon = size === "sm" ? "h-3.5 w-3.5" : size === "md" ? "h-4 w-4" : "h-5 w-5";
  return (
    <div
      className={`relative ${dim} flex flex-shrink-0 items-center justify-center`}
      aria-label="Anonymous backer"
    >
      <div
        className="absolute inset-0 bg-neutral-200 dark:bg-neutral-700"
        style={{ clipPath: HEX_CLIP }}
      />
      <User className={`relative ${icon} text-neutral-500 dark:text-neutral-400`} aria-hidden />
    </div>
  );
}

function BackerAvatar({ backer, size }: { backer: RecentBacker; size: "sm" | "md" | "lg" }) {
  if (backer.anonymous) return <AnonymousHex size={size} />;
  return (
    <HexagonVoterAvatar
      src={backer.avatar ?? null}
      alt={backer.name}
      initials={backer.initials}
      size={size}
    />
  );
}

function TopBackerCard({
  data,
  backer,
  rank,
}: {
  data: DebateData;
  backer: RecentBacker;
  rank: number;
}) {
  const displayName = backer.anonymous ? "Anonymous backer" : backer.name;
  return (
    <div className="relative rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-100 via-amber-50 to-white p-4 shadow-md shadow-amber-400/20 dark:border-amber-400/30 dark:from-amber-400/5 dark:via-neutral-900 dark:to-neutral-900 dark:shadow-none">
      <div className="absolute -top-2.5 left-3 flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-neutral-950">
        <Crown className="h-3 w-3" />#{rank}
      </div>
      <div className="flex items-start gap-3">
        <BackerAvatar backer={backer} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <div className="truncate text-sm font-semibold text-neutral-900 dark:text-white">{displayName}</div>
            <div className="text-lg font-extrabold tabular-nums text-amber-600 dark:text-amber-300">
              <CountUpUsd cents={backer.amountCents} />
            </div>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-500">
            {backer.anonymous ? (
              <span className="italic">identity hidden</span>
            ) : (
              <span className="truncate">{backer.handle}</span>
            )}
            <span>·</span>
            <span>{backer.whenLabel}</span>
          </div>
          <div className="mt-2">
            <SidePill side={backer.side} data={data} />
          </div>
        </div>
      </div>
      {backer.comment && (
        <p className="mt-3 border-l-2 border-amber-400/50 pl-3 text-xs leading-relaxed text-neutral-700 dark:border-amber-400/30 dark:text-neutral-300">
          {backer.comment}
        </p>
      )}
    </div>
  );
}

function RecentBackerRow({ data, backer }: { data: DebateData; backer: RecentBacker }) {
  const displayName = backer.anonymous ? "Anonymous" : backer.name;
  return (
    <div className="flex items-start gap-3 border-t border-neutral-200 px-4 py-4 transition-colors hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/40">
      <BackerAvatar backer={backer} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-medium text-neutral-900 dark:text-white">{displayName}</span>
          {backer.anonymous ? (
            <span className="text-xs italic text-neutral-500">identity hidden</span>
          ) : (
            <span className="text-xs text-neutral-500">{backer.handle}</span>
          )}
          <span className="text-xs text-neutral-400 dark:text-neutral-600">·</span>
          <SidePill side={backer.side} data={data} />
          <span className="text-xs text-neutral-400 dark:text-neutral-600">·</span>
          <span className="text-xs text-neutral-500">{backer.whenLabel}</span>
        </div>
        {backer.comment && (
          <div className="mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            <Quote className="mt-0.5 h-3 w-3 flex-shrink-0 text-neutral-400 dark:text-neutral-700" />
            <span>{backer.comment}</span>
          </div>
        )}
      </div>
      <div className="flex-shrink-0 text-right">
        <div className="text-sm font-bold tabular-nums text-neutral-900 dark:text-white">
          <CountUpUsd cents={backer.amountCents} />
        </div>
      </div>
    </div>
  );
}

export function BackersWallSection({ data }: BackersWallSectionProps) {
  const [filter, setFilter] = useState<"all" | "A" | "B">("all");

  const filtered = useMemo(
    () =>
      filter === "all"
        ? data.recentBackers
        : data.recentBackers.filter((b) => b.side === filter),
    [data.recentBackers, filter]
  );

  // Top 3 by stake (across the filtered set).
  const top3 = useMemo(
    () =>
      [...filtered]
        .sort((a, b) => b.amountCents - a.amountCents)
        .slice(0, 3),
    [filtered]
  );
  const topIds = new Set(top3.map((b) => b.id));
  const recent = filtered.filter((b) => !topIds.has(b.id));

  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">Supporters</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Who&apos;s already in.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Top backers first, then the recent feed. {data.recentBackers.length} supporters total.
      </p>

      <div className="mt-5 flex items-center gap-2 text-xs">
        {[
          { id: "all" as const, label: "All sides" },
          { id: "A" as const, label: `Backing ${data.speakerA.name.split(" ")[0]}` },
          { id: "B" as const, label: `Backing ${data.speakerB.name.split(" ")[0]}` },
        ].map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setFilter(opt.id)}
            className={`rounded-full px-3 py-1.5 font-semibold transition ${
              filter === opt.id
                ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                : "border border-neutral-300 text-neutral-600 hover:border-neutral-400 hover:text-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:border-neutral-700 dark:hover:text-white"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Top 3 */}
      {top3.length > 0 && (
        <>
          <div className="mt-6 text-[11px] uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400">
            Top backers
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {top3.map((b, i) => (
              <TopBackerCard key={b.id} data={data} backer={b} rank={i + 1} />
            ))}
          </div>
        </>
      )}

      {/* Recent feed */}
      {recent.length > 0 && (
        <>
          <div className="mt-8 text-[11px] uppercase tracking-[0.14em] text-neutral-500">
            Recent
          </div>
          <div className="mt-2 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
            {recent.map((b) => (
              <RecentBackerRow key={b.id} data={data} backer={b} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
