"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyPageLink } from "./copyText";
import { deriveJourneyStage, JOURNEY_STAGES } from "./studioLogic";
import type { JourneyStage } from "./studioLogic";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface JourneyRailProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
  onReplayOnboarding: () => void;
}

const STAGE_LABEL: Record<JourneyStage, string> = {
  joined: "Joined dLogos",
  page_live: "Page went live",
  first_campaign: "First campaign",
  first_episode: "First episode booked",
  impact_released: "Impact distributed",
};

const STAGE_CAPTION: Record<JourneyStage, string> = {
  joined: "You're in the founding cohort.",
  page_live: "Fans can find and back you.",
  first_campaign: "A guest request is in motion.",
  first_episode: "A conversation fans asked for happened.",
  impact_released: "Money reaches the causes you chose.",
};

/**
 * What finishes each step, and where.
 *
 * A checklist that only ticks boxes leaves the host to work out where the
 * work happens, so every open step names its own next move — and the label
 * says what the move IS, so "Copy your link" copies rather than navigating
 * somewhere that has a copy button on it.
 */
type StepAction =
  | { kind: "tab"; label: string; tab: StudioTabId }
  | { kind: "copy"; label: string };

const STEP_ACTIONS: Record<string, StepAction> = {
  c1: { kind: "tab", label: "Open your page", tab: "page" },
  c2: { kind: "tab", label: "Pick them now", tab: "page" },
  c3: { kind: "copy", label: "Copy your link" },
  c4: { kind: "tab", label: "Install the widget", tab: "integrations" },
  c5: { kind: "tab", label: "Open the report", tab: "episodes" },
};

/**
 * The right rail: the partnership as a route, and the one-time setup that
 * moves you along it.
 *
 * The stage is DERIVED from what the show has actually done, so it can't
 * drift from the rest of the studio.
 *
 * The rail holds the PROMPT for each step, never the work: a step either
 * copies something (one shared confirmation) or sends you to the tab that
 * finishes it. The vote widget's instructions moved to Integrations for that
 * reason — a code snippet is unreadable in a 340px column.
 */
export function JourneyRail({ studio, onNavigate, onReplayOnboarding }: JourneyRailProps) {
  const [stepsOpen, setStepsOpen] = useState(false);

  const stage = deriveJourneyStage({
    pageCustomized: studio.checklist.find((c) => c.id === "c1")?.done ?? false,
    hasContactedGuest: studio.guests.some((g) => g.status !== "new"),
    hasAppearedGuest: studio.guests.some((g) => g.status === "appeared"),
    releasedCents: studio.data.pledges.releasedCents,
  });
  const currentIndex = JOURNEY_STAGES.indexOf(stage);

  const done = studio.checklist.filter((c) => c.done).length;
  const total = studio.checklist.length;
  const remaining = studio.checklist.filter((c) => !c.done);
  const next = remaining[0] ?? null;
  const nextAction = next ? STEP_ACTIONS[next.id] : null;

  const runStep = (action: StepAction) => {
    if (action.kind === "copy") {
      // The one copy path the whole studio uses, so this step confirms with
      // the same toast as every other "copy" in the prototype.
      void copyPageLink(studio.data.podcast.slug);
      return;
    }
    onNavigate(action.tab);
  };

  return (
    <aside data-journey-rail data-journey-stage={stage} className="space-y-4">
      {/* The eyebrow sits ABOVE the card, not inside it — that is the page's
          grammar everywhere else (Momentum, Signal), and it lets the rail's
          label line up with the feed's beside it instead of starting a whole
          section's worth of hierarchy inside a panel. */}
      <div>
        <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Your journey</span>
        <h3 className="font-author hs4-h-card mt-2.5 text-gray-900 dark:text-white">
          Get set up with dLogos
        </h3>
        {/* The count travels WITH the heading it belongs to. Left behind it
            would open the card on a dangling subtitle. */}
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          <span className="tabular-nums">{done}</span> of{" "}
          <span className="tabular-nums">{total}</span> founding-partner steps done.
        </p>
      </div>

      <div className="hs4-glass p-5">
        {/* The route */}
        <ol>
          {JOURNEY_STAGES.map((s, i) => {
            const isDone = i < currentIndex;
            const current = i === currentIndex;
            const last = i === JOURNEY_STAGES.length - 1;
            return (
              <li
                key={s}
                data-journey-node={s}
                data-journey-current={current ? "true" : "false"}
                className={`relative flex gap-3 ${last ? "" : "pb-4"}`}
              >
                {!last && (
                  <span
                    aria-hidden
                    className={`absolute left-[10px] top-[22px] bottom-0 w-px ${
                      isDone ? "bg-[#947845]/50 dark:bg-[#FFCC5F]/40" : "bg-gray-200 dark:bg-white/10"
                    }`}
                  />
                )}
                <span
                  className={`z-10 flex h-[21px] w-[21px] flex-shrink-0 items-center justify-center rounded-full border text-[10px] font-bold tabular-nums ${
                    current
                      ? "border-dld-violet bg-dld-violet/10 text-dld-violet dark:text-violet-300"
                      : isDone
                        ? "border-transparent bg-[#947845] text-white dark:bg-[#FFCC5F] dark:text-gray-950"
                        : "border-gray-200 text-gray-400 dark:border-white/10 dark:text-gray-500"
                  }`}
                >
                  {isDone ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span
                    className={`block text-[13.5px] font-medium ${
                      current
                        ? "text-gray-900 dark:text-white"
                        : isDone
                          ? "text-gray-500 dark:text-gray-400"
                          : "text-gray-400 dark:text-gray-500"
                    }`}
                  >
                    {STAGE_LABEL[s]}
                  </span>
                  {current && (
                    <span className="mt-0.5 block text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                      {STAGE_CAPTION[s]}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Do this next */}
        {next && (
          <div
            data-journey-next
            className="mt-5 rounded-2xl border border-dld-violet/20 bg-dld-violet/[0.08] p-4"
          >
            <div className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-dld-violet dark:text-violet-300">
              Do this next
            </div>
            <div className="font-author mt-1.5 text-sm font-semibold text-gray-900 dark:text-white">
              {next.label}
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-gray-500 dark:text-gray-400">
              {next.detail}
            </p>
            {nextAction && (
              <Button
                size="sm"
                className="mt-3"
                data-journey-next-cta={next.id}
                onClick={() => runStep(nextAction)}
              >
                {nextAction.label}
              </Button>
            )}
          </div>
        )}

        {/* The rest of the steps */}
        <div className="mt-4">
          <button
            type="button"
            aria-expanded={stepsOpen}
            data-journey-steps-toggle
            onClick={() => setStepsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 border-t border-gray-200/70 pt-3 text-[13px] font-medium text-gray-600 transition-colors hover:text-gray-900 dark:border-white/10 dark:text-gray-300 dark:hover:text-white"
          >
            {stepsOpen ? "Hide the steps" : `See all ${total} steps`}
            {stepsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {stepsOpen && (
            <ul data-journey-steps className="mt-1 divide-y divide-gray-200/60 dark:divide-white/[0.07]">
              {studio.checklist.map((c) => {
                const action = STEP_ACTIONS[c.id];
                return (
                  <li key={c.id} className="flex items-start gap-2.5 py-2.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={c.done}
                      data-checklist-item={c.id}
                      onClick={() => studio.toggleChecklist(c.id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <span
                        className={`mt-px flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-full border transition-colors ${
                          c.done
                            ? "border-dld-violet bg-dld-violet text-white"
                            : "border-gray-300 dark:border-gray-600"
                        }`}
                      >
                        {c.done && <Check className="h-2.5 w-2.5" />}
                      </span>
                      {/* Dimmed, never struck through: strikethrough reads as
                          "deleted", not "done". */}
                      <span className={`min-w-0 flex-1 ${c.done ? "opacity-50" : ""}`}>
                        <span className="block text-[12.5px] font-medium text-gray-900 dark:text-white">
                          {c.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                          {c.detail}
                        </span>
                      </span>
                    </button>
                    {!c.done && action && (
                      <button
                        type="button"
                        data-checklist-cta={c.id}
                        onClick={() => runStep(action)}
                        className="mt-px flex-shrink-0 whitespace-nowrap text-[11.5px] font-medium text-dld-violet hover:underline"
                      >
                        {action.label} →
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="text-center">
        <button
          type="button"
          data-replay-onboarding
          onClick={onReplayOnboarding}
          className="text-[12.5px] text-gray-500 underline-offset-4 transition-colors hover:text-gray-900 hover:underline dark:hover:text-white"
        >
          Replay onboarding
        </button>
      </div>
    </aside>
  );
}
