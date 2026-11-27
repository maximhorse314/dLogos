"use client";

import React from "react";
import { CircleDot, User } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { DebateData, RecentBacker, Side } from "./types";
import { splitPercent } from "./sideTokens";
import { ShareDebateButton } from "./ShareDebateButton";
import { CountUpUsd } from "./CountUpUsd";

interface LivePotSectionProps {
  data: DebateData;
}

const HEX_CLIP = "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)";

function AnonymousHexSm() {
  return (
    <div
      className="relative h-8 w-8 flex items-center justify-center ring-2 ring-white dark:ring-neutral-950"
      style={{ clipPath: HEX_CLIP }}
      aria-label="Anonymous backer"
    >
      <div className="absolute inset-0 bg-neutral-200 dark:bg-neutral-700" />
      <User className="relative h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" aria-hidden />
    </div>
  );
}

function BackerHexStack({ backers }: { backers: RecentBacker[] }) {
  if (backers.length === 0) return null;
  return (
    <div className="mt-3 flex -space-x-2">
      {backers.slice(0, 8).map((b) =>
        b.anonymous ? (
          <AnonymousHexSm key={b.id} />
        ) : (
          <HexagonVoterAvatar
            key={b.id}
            src={b.avatar ?? null}
            alt={b.name}
            initials={b.initials}
            size="sm"
            className="ring-2 ring-white dark:ring-neutral-950"
          />
        )
      )}
    </div>
  );
}

function PotCard({
  data,
  side,
  backers,
  potCents,
  backersCount,
}: {
  data: DebateData;
  side: Side;
  backers: RecentBacker[];
  potCents: number;
  backersCount: number;
}) {
  const speaker = side === "A" ? data.speakerA : data.speakerB;
  return (
    <div className="relative flex-1 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900/60">
      <div className="absolute right-3 top-3">
        <ShareDebateButton data={data} side={side} variant="chip" />
      </div>
      <div className="text-xs uppercase tracking-[0.1em] text-neutral-500">
        Backing {speaker.name.split(" ")[0]}
      </div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums text-neutral-900 dark:text-white sm:text-4xl">
        <CountUpUsd cents={potCents} />
      </div>
      <div className="mt-2 text-sm text-neutral-500 dark:text-neutral-400">
        {backersCount.toLocaleString()} backers
      </div>
      <BackerHexStack backers={backers} />
    </div>
  );
}

export function LivePotSection({ data }: LivePotSectionProps) {
  const { potCentsA, potCentsB, backersCountA, backersCountB, speakerA, speakerB, recentBackers } = data;
  const total = potCentsA + potCentsB;
  const { a: pctA, b: pctB } = splitPercent(potCentsA, potCentsB);
  const backersA = recentBackers.filter((b) => b.side === "A");
  const backersB = recentBackers.filter((b) => b.side === "B");

  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">Live Pot</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        <CountUpUsd cents={total} /> on the line
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        {backersCountA + backersCountB} backers across both sides. Pot snapshot updates live.
      </p>

      <div className="mt-5 flex flex-col gap-4 sm:flex-row">
        <PotCard
          data={data}
          side="A"
          backers={backersA}
          potCents={potCentsA}
          backersCount={backersCountA}
        />
        <PotCard
          data={data}
          side="B"
          backers={backersB}
          potCents={potCentsB}
          backersCount={backersCountB}
        />
      </div>

      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full">
        <div
          className="flex items-center pl-3 text-[11px] font-bold text-white"
          style={{
            background: "linear-gradient(90deg, #e11d48, #fb7185)",
            flex: pctA,
          }}
        >
          {pctA}% · {speakerA.name.split(" ")[0]}
        </div>
        <div
          className="flex items-center justify-end pr-3 text-[11px] font-bold text-white"
          style={{
            background: "linear-gradient(90deg, #60a5fa, #2563eb)",
            flex: pctB,
          }}
        >
          {speakerB.name.split(" ")[0]} · {pctB}%
        </div>
      </div>

      <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
        <CircleDot className="h-3 w-3" aria-hidden />
        Open for backing · locks at debate start
      </div>
    </section>
  );
}
