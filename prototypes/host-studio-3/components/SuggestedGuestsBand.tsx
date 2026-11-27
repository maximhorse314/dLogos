"use client";

import React, { useState } from "react";
import { Flame, Send } from "lucide-react";
import { GoldRingAvatar, V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import type { SourcedLine, SuggestedGuest } from "./types";
import type { StudioState } from "./useStudio";

interface SuggestedGuestsBandProps {
  studio: StudioState;
}

/** A claim with the thing it rests on, shown as a footnote marker. */
function SourcedList({ lines, startAt }: { lines: SourcedLine[]; startAt: number }) {
  return (
    <ol className="mt-2 space-y-2">
      {lines.map((l, i) => (
        <li key={l.text} className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
          {l.text}{" "}
          <sup>
            <button
              type="button"
              title={l.source}
              data-source-note={startAt + i}
              className="cursor-help rounded px-1 text-[10px] font-semibold text-dld-violet hover:underline"
            >
              [{startAt + i}]
            </button>
          </sup>
        </li>
      ))}
    </ol>
  );
}

/**
 * Guests dLogos thinks are worth reaching for, ranked by an internal heat
 * score. Every line in the breakdown carries the source it would rest on, so
 * the host can judge a claim without re-running the research.
 */
export function SuggestedGuestsBand({ studio }: SuggestedGuestsBandProps) {
  const [open, setOpen] = useState<SuggestedGuest | null>(null);
  const list = studio.data.suggestedGuests;

  let n = 0;
  const footnotes: SourcedLine[] = [];
  if (open) footnotes.push(...open.overview, ...open.whyNow, ...open.angles);

  /**
   * A suggestion becomes a real request through the SAME pipeline the audience
   * uses: zero votes, status new, on the board with everyone else. Anything
   * else would quietly rank the studio's own picks above the audience's.
   * Returns the new id so the caller can carry on into the drawer.
   */
  const start = (g: SuggestedGuest): string | null => {
    const id = studio.startNomination(g.name, g.bio);
    if (id) setOpen(null);
    return id;
  };

  /** The top suggestion is the one the band is arguing for, so it is the default. */
  const headline = list[0];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Suggested</span>
          <h3 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Names the platform is heating up
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Ranked by our zeitgeist heat score. Open one to see what the score rests on.
          </p>
        </div>
        {headline && (
          <Button
            size="sm"
            data-suggested-start-headline={headline.id}
            onClick={() => start(headline)}
            className="flex-shrink-0"
          >
            Start a nomination
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {list.map((g) => (
          <button
            key={g.id}
            type="button"
            data-suggested-guest={g.id}
            onClick={() => setOpen(g)}
            className="rounded-xl border border-gray-200 bg-white p-4 text-left transition-colors hover:border-dld-violet/40 dark:border-white/10 dark:bg-gray-900"
          >
            <div className="flex items-start gap-3">
              <GoldRingAvatar name={g.name} imageUrl={null} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-author truncate font-semibold text-gray-900 dark:text-white">{g.name}</span>
                  <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
                </div>
                {g.handle && (
                  <div className="font-mono truncate text-[11px] text-gray-400 dark:text-gray-500">{g.handle}</div>
                )}
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{g.bio}</p>
            <div className="mt-3 flex items-center gap-2">
              <span
                data-heat-score={g.id}
                className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]"
              >
                <Flame className="h-3 w-3" /> {g.heat}
              </span>
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  g.heatMove >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-gray-400 dark:text-gray-500"
                }`}
              >
                {g.heatMove >= 0 ? "▲" : "▼"} {Math.abs(g.heatMove)} this week
              </span>
            </div>
          </button>
        ))}
      </div>

      <p className="text-xs text-gray-400 dark:text-gray-500">
        Heat scores are illustrative. They rank interest across dLogos, not a guest&rsquo;s willingness to appear.
      </p>

      <V3ResponsiveModal isOpen={!!open} onClose={() => setOpen(null)} title={open?.name ?? ""} maxWidth="max-w-2xl">
        {open && (
          <div data-suggested-modal={open.id} className="space-y-6 px-6 pb-8">
            <div className="flex flex-wrap items-center gap-3">
              <GoldRingAvatar name={open.name} imageUrl={null} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="font-author text-lg font-semibold text-gray-900 dark:text-white">{open.name}</div>
                <div className="text-sm text-gray-500 dark:text-gray-400">{open.bio}</div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2.5 py-1 text-sm font-semibold tabular-nums text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                <Flame className="h-3.5 w-3.5" /> {open.heat}
              </span>
            </div>

            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Overview</h4>
              <SourcedList lines={open.overview} startAt={(n = 1)} />
            </section>
            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Why now</h4>
              <SourcedList lines={open.whyNow} startAt={(n = 1 + open.overview.length)} />
            </section>
            <section>
              <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">Angles</h4>
              <SourcedList lines={open.angles} startAt={(n = 1 + open.overview.length + open.whyNow.length)} />
            </section>

            <section className="border-t border-gray-100 pt-4 dark:border-white/5">
              <div className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">Sources</div>
              <ol data-source-footnotes className="mt-2 space-y-1">
                {footnotes.map((f, i) => (
                  <li key={`${f.source}-${i}`} className="text-[11px] text-gray-500 dark:text-gray-400">
                    <span className="font-semibold text-dld-violet">[{i + 1}]</span> {f.source}
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">
                Illustrative. These sources describe what the claim would rest on in the real product.
              </p>
            </section>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" data-suggested-add={open.id} onClick={() => start(open)}>
                Start a nomination
              </Button>
              {/* Reaching out means there is something to reach out ABOUT, so
                  this opens the request first and lands on its composer. */}
              <Button
                variant="secondary"
                size="sm"
                data-suggested-reach-out={open.id}
                onClick={() => {
                  const id = start(open);
                  if (id) studio.openGuestOutreach(id);
                }}
              >
                <Send className="mr-1.5 h-3.5 w-3.5" /> Reach out
              </Button>
            </div>
          </div>
        )}
      </V3ResponsiveModal>
    </section>
  );
}
