"use client";

import React from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import type { StudioState } from "./useStudio";

interface SponsorsTabProps {
  studio: StudioState;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

/**
 * Brand monogram. initialsOf() takes first+last WORD initials, which yields a
 * lone "W" for a one-word brand like Whatnot — too thin to read as a mark.
 * Fall back to the first two characters for single-word names.
 */
function brandMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return initialsOf(name);
  return Array.from(words[0] ?? name).slice(0, 2).join("").toUpperCase();
}

/**
 * A logo tile that stays legible in both themes.
 *
 * The Rivian wordmark is black text plus a brand-yellow accent (#ffb100), so
 * the usual dark-mode trick of inverting a monochrome mark is wrong here — it
 * would swing the yellow to blue and misrepresent the brand. Instead the mark
 * always sits on its own white tile, in both themes, which is also how a press
 * kit would ask for it to be used.
 */
function SponsorMark({ name, logoSrc }: { name: string; logoSrc: string | null }) {
  if (logoSrc) {
    return (
      <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-white p-2.5 ring-1 ring-gray-200 dark:ring-white/15">
        {/* eslint-disable-next-line @next/next/no-img-element -- prototype: local static asset, no loader needed. */}
        <img
          src={logoSrc}
          alt={`${name} logo`}
          data-sponsor-logo={name}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }
  // We host no other brand's logo — initials stand in.
  return (
    <div className="flex h-14 w-24 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
      <span className="font-author text-lg font-semibold tracking-[-0.02em] text-gray-500 dark:text-gray-400">
        {brandMonogram(name)}
      </span>
    </div>
  );
}

export function SponsorsTab({ studio }: SponsorsTabProps) {
  const { sponsors, sponsorNetwork } = studio.data;

  return (
    <div className="space-y-10">
      {/* 1 — Existing sponsors */}
      <section className="space-y-4">
        <div>
          <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Your sponsors
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Who&rsquo;s backing the show today, and what your audience already associates you with.
          </p>
        </div>

        <ul className="space-y-3">
          {sponsors.map((s) => (
            <li key={s.id} data-sponsor-row={s.id}>
              <div className={`${CARD} flex flex-wrap items-center gap-4`}>
                <SponsorMark name={s.name} logoSrc={s.logoSrc} />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">{s.name}</span>
                    {!s.isReal && (
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{s.category}</p>
                </div>

                <div className="flex flex-shrink-0 items-center gap-3">
                  <span className="text-xs text-gray-500 dark:text-gray-400">since {s.since}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <Check className="h-3 w-3" />
                    Active sponsor
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 2 — The network */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Sponsor network
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Founding partners get first access to the dLogos sponsor network: brands that want to back real
            dialogue. Tell us who fits and we make the introduction.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sponsorNetwork.map((n) => {
            const requested = studio.requestedIntroIds.includes(n.id);
            return (
              <div
                key={n.id}
                data-network-sponsor={n.id}
                data-intro-requested={requested ? "true" : "false"}
                className={`${CARD} flex flex-col`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-gray-200 dark:bg-white/[0.06] dark:ring-white/10">
                    <span className="font-author text-sm font-semibold text-gray-500 dark:text-gray-400">
                      {brandMonogram(n.name)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-author truncate font-semibold text-gray-900 dark:text-white">
                        {n.name}
                      </span>
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                    </div>
                    <span className="mt-1 inline-block rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      {n.category}
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-gray-500 dark:text-gray-400">Audience match</span>
                    <span className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                      {n.matchPct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995]"
                      style={{ width: `${n.matchPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4">
                  {requested ? (
                    <span
                      data-intro-state={n.id}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 px-3 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <Check className="h-4 w-4" />
                      Intro requested
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      data-request-intro={n.id}
                      onClick={() => studio.requestIntro(n.id, n.name)}
                    >
                      Request intro
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Network matches shown here are illustrative. These are example brand fits for this audience, not
          live availability or an existing relationship.
        </p>
      </section>
    </div>
  );
}
