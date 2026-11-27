"use client";

import React from "react";
import { ArrowRight, Clock, Users } from "lucide-react";
import type { SponsoredNominationData } from "./types";
import { BlinkerArrow } from "./BlinkerArrow";

/** Where "Back this nomination" sends the visitor — the live guest page
 *  on dlogos.xyz so the prototype CTA bridges into production. */
const NOMINATE_HREF =
  "https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/saylor";

interface NominationHeroProps {
  data: SponsoredNominationData;
}

function formatUsd(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

/** Top of the page — speaker × podcast pairing, ask, progress bar, primary CTA. */
export function NominationHero({ data }: NominationHeroProps) {
  const { speaker, podcast, title, subtitle, pledgedCents, goalCents, backersCount, countdownLabel } = data;
  const pct = Math.min(100, Math.round((pledgedCents / goalCents) * 100));

  return (
    <section className="relative px-6 pt-12 pb-10">
      {/* PAIRING — speaker × podcast portraits */}
      <div className="mx-auto mb-8 flex max-w-3xl items-center justify-center gap-6 sm:gap-8">
        <div className="flex flex-col items-center text-center">
          <div className="h-24 w-24 overflow-hidden rounded-full bg-gradient-to-br from-amber-500 to-orange-500 p-[3px] shadow-xl shadow-amber-500/20 sm:h-28 sm:w-28">
            <div className="h-full w-full overflow-hidden rounded-full bg-white p-[2px] dark:bg-neutral-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={speaker.image} alt={speaker.name} className="h-full w-full rounded-full object-cover" />
            </div>
          </div>
          <div className="mt-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">{speaker.name}</div>
          <div className="text-[10px] text-neutral-500">{speaker.handle}</div>
        </div>

        <BlinkerArrow size="lg" className="-translate-y-3 sm:-translate-y-4" />

        <div className="flex flex-col items-center text-center">
          <div
            className="h-24 w-24 overflow-hidden rounded-xl p-[3px] shadow-xl shadow-violet-500/20 sm:h-28 sm:w-28"
            style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
          >
            <div className="h-full w-full overflow-hidden rounded-[8px] bg-white p-[2px] dark:bg-neutral-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={podcast.image} alt={podcast.name} className="h-full w-full rounded-[6px] object-cover" />
            </div>
          </div>
          <div className="mt-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">{podcast.name}</div>
          <div className="text-[10px] text-neutral-500">{podcast.hostHandle}</div>
        </div>
      </div>

      {/* TITLE + SUBTITLE */}
      <h1 className="font-author mx-auto max-w-3xl text-center text-3xl font-bold leading-[1.1] tracking-tight text-neutral-900 dark:text-white sm:text-4xl lg:text-5xl">
        {title}
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-center text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-base">
        {subtitle}
      </p>

      {/* PROGRESS + STATS */}
      <div className="mx-auto mt-7 max-w-2xl">
        <div className="flex items-end justify-between gap-2 text-xs text-neutral-500">
          <span>
            <span className="font-author text-2xl font-extrabold text-neutral-900 dark:text-white sm:text-3xl">
              {formatUsd(pledgedCents)}
            </span>{" "}
            pledged of {formatUsd(goalCents)}
          </span>
          <span className="font-semibold text-amber-700 dark:text-amber-300">{pct}%</span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-500">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3 w-3" />
            {backersCount.toLocaleString()} backers
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {countdownLabel}
          </span>
        </div>
      </div>

      {/* CTA — bridges to the live guest page on dlogos.xyz so the prototype
          actually lands the visitor on a real nomination flow. */}
      <div className="mx-auto mt-7 flex max-w-md flex-col items-center">
        <a
          href={NOMINATE_HREF}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-3.5 text-sm font-bold text-neutral-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-400"
        >
          Back this nomination
          <ArrowRight className="h-4 w-4" />
        </a>
      </div>
    </section>
  );
}
