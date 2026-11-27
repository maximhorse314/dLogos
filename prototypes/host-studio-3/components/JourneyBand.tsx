"use client";

import React from "react";
import { Check } from "lucide-react";
import { deriveJourneyStage, JOURNEY_STAGES } from "./studioLogic";
import type { JourneyStage } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface JourneyBandProps {
  studio: StudioState;
}

const LABEL: Record<JourneyStage, string> = {
  joined: "Joined",
  page_live: "Page live",
  first_campaign: "First campaign",
  first_episode: "First episode",
  impact_released: "Impact distributed",
};

const CAPTION: Record<JourneyStage, string> = {
  joined: "You're in the founding cohort",
  page_live: "Fans can find and back you",
  first_campaign: "A guest request is in motion",
  first_episode: "A conversation fans asked for happened",
  impact_released: "Money reached the causes you chose",
};

/**
 * The partnership as a route rather than a task list. The current node is
 * derived from what the show has actually done (deriveJourneyStage), so it
 * cannot drift from the rest of the studio.
 */
export function JourneyBand({ studio }: JourneyBandProps) {
  const stage = deriveJourneyStage({
    pageCustomized: studio.checklist.find((c) => c.id === "c1")?.done ?? false,
    hasContactedGuest: studio.guests.some((g) => g.status !== "new"),
    hasAppearedGuest: studio.guests.some((g) => g.status === "appeared"),
    releasedCents: studio.data.pledges.releasedCents,
  });
  const currentIndex = JOURNEY_STAGES.indexOf(stage);

  return (
    <section
      data-journey-band
      data-journey-stage={stage}
      className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          Your partnership journey
        </h3>
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#947845] dark:text-[#FFCC5F]">
          Founding partner
        </span>
      </div>

      {/* Horizontal on desktop, vertical on mobile — a 5-node rail squeezed to
          390px would be unreadable, and it must not force a sideways scroll. */}
      <ol className="mt-5 flex flex-col gap-4 sm:flex-row sm:gap-0">
        {JOURNEY_STAGES.map((s, i) => {
          const done = i < currentIndex;
          const current = i === currentIndex;
          return (
            <li
              key={s}
              data-journey-node={s}
              data-journey-current={current ? "true" : "false"}
              className="flex flex-1 items-start gap-3 sm:flex-col sm:items-center sm:gap-0 sm:text-center"
            >
              {/* Connector + marker */}
              <div className="relative flex flex-shrink-0 flex-col items-center sm:w-full sm:flex-row">
                <span
                  aria-hidden
                  className={`hidden h-[2px] flex-1 sm:block ${
                    i === 0 ? "opacity-0" : done || current ? "bg-[#947845] dark:bg-[#FFCC5F]" : "bg-gray-200 dark:bg-white/10"
                  }`}
                />
                <span
                  className={`z-10 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-semibold tabular-nums transition-colors ${
                    current
                      ? "border-[#947845] bg-[#947845] text-white dark:border-[#FFCC5F] dark:bg-[#FFCC5F] dark:text-gray-950"
                      : done
                        ? "border-[#947845]/50 text-[#947845] dark:border-[#FFCC5F]/50 dark:text-[#FFCC5F]"
                        : "border-gray-200 text-gray-400 dark:border-white/10 dark:text-gray-500"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span
                  aria-hidden
                  className={`hidden h-[2px] flex-1 sm:block ${
                    i === JOURNEY_STAGES.length - 1
                      ? "opacity-0"
                      : done
                        ? "bg-[#947845] dark:bg-[#FFCC5F]"
                        : "bg-gray-200 dark:bg-white/10"
                  }`}
                />
                {/* Vertical connector for the stacked layout */}
                {i < JOURNEY_STAGES.length - 1 && (
                  <span
                    aria-hidden
                    className={`absolute left-[13px] top-7 h-[calc(100%+1rem)] w-[2px] sm:hidden ${
                      done ? "bg-[#947845] dark:bg-[#FFCC5F]" : "bg-gray-200 dark:bg-white/10"
                    }`}
                  />
                )}
              </div>

              <div className="min-w-0 sm:mt-2 sm:px-1">
                <div
                  className={`text-sm font-medium ${
                    current
                      ? "text-gray-900 dark:text-white"
                      : done
                        ? "text-gray-700 dark:text-gray-300"
                        : "text-gray-400 dark:text-gray-500"
                  }`}
                >
                  {LABEL[s]}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                  {current ? CAPTION[s] : done ? "Done" : "Ahead"}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
