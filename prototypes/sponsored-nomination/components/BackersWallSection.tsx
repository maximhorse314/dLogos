"use client";

import React from "react";
import { ArrowBigUp } from "lucide-react";
import type { SponsoredNominationData, NominationBacker } from "./types";

interface BackersWallSectionProps {
  data: SponsoredNominationData;
}

function formatUsd(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

function BackerRow({ backer }: { backer: NominationBacker }) {
  return (
    <div className="flex items-start gap-3 border-t border-neutral-200 px-4 py-4 transition-colors hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/30">
      <div className="h-9 w-9 flex-shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-amber-500/40 to-orange-500/40 p-[2px]">
        <div className="h-full w-full overflow-hidden rounded-full bg-white p-[1px] dark:bg-neutral-950">
          {backer.anonymous || !backer.avatar ? (
            <div className="flex h-full w-full items-center justify-center rounded-full bg-neutral-200 text-[10px] font-bold text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              {backer.initials}
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={backer.avatar} alt={backer.name} className="h-full w-full rounded-full object-cover" />
          )}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className={`truncate text-sm font-semibold ${backer.anonymous ? "italic text-neutral-500" : "text-neutral-900 dark:text-white"}`}>
            {backer.anonymous ? "Anonymous" : backer.name}
          </span>
          {!backer.anonymous && backer.handle && (
            <span className="truncate text-[11px] text-neutral-500">{backer.handle}</span>
          )}
          <span className="ml-auto whitespace-nowrap text-[10px] text-neutral-400">{backer.whenLabel}</span>
        </div>
        {backer.comment && (
          <p className="mt-0.5 text-xs leading-snug text-neutral-600 dark:text-neutral-400">{backer.comment}</p>
        )}
      </div>
      <div className="flex flex-shrink-0 items-center gap-1 rounded-md border border-amber-300/50 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300">
        <ArrowBigUp className="h-3 w-3 fill-current" />
        {formatUsd(backer.amountCents)}
      </div>
    </div>
  );
}

export function BackersWallSection({ data }: BackersWallSectionProps) {
  return (
    <section className="border-t border-neutral-200 px-6 py-12 dark:border-neutral-900">
      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500">Fans behind it</div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Backers pushing the pot.
          </h2>
          <p className="mt-2 text-sm text-neutral-500">{data.backersCount.toLocaleString()} backers and counting.</p>
        </div>
        <div className="mt-5 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          {data.recentBackers.map((b) => (
            <BackerRow key={b.id} backer={b} />
          ))}
        </div>
      </div>
    </section>
  );
}
