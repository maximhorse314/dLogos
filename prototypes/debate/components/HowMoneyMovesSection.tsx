"use client";

import React from "react";
import { ArrowRight, Coins, Scale, Trophy } from "lucide-react";
import type { DebateData } from "./types";

interface HowMoneyMovesSectionProps {
  data: DebateData;
}

function Step({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex-1 px-3 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-neutral-800 dark:text-amber-400">
        {icon}
      </div>
      <h4 className="mt-2 text-sm font-bold text-neutral-900 dark:text-white">{title}</h4>
      <p className="mt-1 text-xs leading-relaxed text-neutral-500">{body}</p>
    </div>
  );
}

function Chip({
  pct,
  label,
  className,
}: {
  pct: number;
  label: string;
  className: string;
}) {
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold ${className}`}>
      <span className="text-sm font-extrabold">{pct}%</span> {label}
    </div>
  );
}

export function HowMoneyMovesSection({ data }: HowMoneyMovesSectionProps) {
  const { payout, beneficiary } = data;
  return (
    <section className="border-t border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">How the money moves</div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        No fine print. Here&apos;s the split.
      </h2>

      <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-6 dark:border-neutral-800 dark:bg-neutral-950">
        <Step
          icon={<Coins className="h-6 w-6" />}
          title="Pot fills up"
          body="Every stake on either side goes into one pot."
        />
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-amber-400" />
        <Step
          icon={<Scale className="h-6 w-6" />}
          title="Host judges"
          body="Once a podcast accepts, their host picks the winner."
        />
        <ArrowRight className="h-5 w-5 flex-shrink-0 text-amber-400" />
        <Step
          icon={<Trophy className="h-6 w-6" />}
          title="Pot pays out"
          body="Winners split the losing side's pot, pro-rata to their stake."
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Chip
          pct={payout.winnersPct}
          label="Winning backers"
          className="border-teal-400/40 bg-teal-50 text-teal-700 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-300"
        />
        <Chip
          pct={payout.beneficiaryPct}
          label={`Beneficiary (${beneficiary.name})`}
          className="border-amber-400/50 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
        />
        <Chip
          pct={payout.podcasterPct}
          label="Podcaster (judge)"
          className="border-violet-400/50 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300"
        />
        <Chip
          pct={payout.platformPct}
          label="Platform"
          className="border-neutral-300 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400"
        />
      </div>
    </section>
  );
}
