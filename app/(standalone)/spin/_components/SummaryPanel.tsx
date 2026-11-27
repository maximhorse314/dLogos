"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { MiniMark, RotatingLine, StepFrame, useWide } from "@/app/_shared/sections/play/spin/FlowParts";
import { SUMMARY_LINES, formatUsd, summaryHeadline, unsavedLine } from "@/lib/spin/flowCopy";
import type { SpinLanding, SpinVote } from "@/lib/spin/types";
import type { SaveState } from "@/app/_shared/sections/play/spin/useSpinVoting";

interface SummaryPanelProps {
  /** Every yes of the session, oldest first. */
  votes: SpinVote[];
  loaded: Set<string>;
  onOpen: (vote: SpinVote) => void;
  /** Pairings close to the last one they backed (relevance.ts `moreLikeThis`). */
  suggestions?: SpinLanding[];
  /** Spin the reels onto a suggestion: the fan still gets to choose. */
  onSuggestion?: (landing: SpinLanding) => void;
  /** Where each vote is in being saved, by landing id. */
  saved?: Record<string, SaveState>;
  /** A vote that failed to save: tapping its row tries again instead of opening the page. */
  onRetry?: (vote: SpinVote) => void;
}

/**
 * Everything the fan backed this session, newest first, each one a way back
 * in. SPIN AGAIN is the arena's own button, back in its home spot under the
 * list, so the loop is one tap away.
 */
export function SummaryPanel({ votes, loaded, onOpen, suggestions = [], onSuggestion, saved = {}, onRetry }: SummaryPanelProps) {
  const wide = useWide();
  const rows = [...votes].reverse();
  const unsaved = votes.filter((v) => saved[v.landing.id] === "failed").length;
  // Right under the vote it is about (the newest, so the first row): a long session would otherwise bury it.
  const more =
    suggestions.length > 0 && onSuggestion ? (
      <li className="mt-3" data-spin-more-like-this>
        <p className="mb-2 text-center text-[12px] font-bold uppercase tracking-[0.14em] text-white/45">More like this</p>
        <div className="flex flex-col gap-2">
          {suggestions.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => onSuggestion(l)}
              className="group flex w-full items-center gap-3 rounded-3xl border border-dashed border-white/15 bg-transparent p-3 text-left transition hover:border-white/35 hover:bg-white/[0.05]"
              data-spin-suggestion={l.id}
            >
              <span className="flex flex-none items-center gap-1">
                <MiniMark name={l.speaker.name} url={l.speaker.imageUrl} loaded={loaded} round size={36} />
                <BlinkerArrow size="sm" />
                <MiniMark name={l.show.name} url={l.show.imageUrl} loaded={loaded} size={36} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold leading-tight text-white">{l.speaker.name}</span>
                <span className="block truncate text-[12.5px] text-white/55">on {l.show.name}</span>
              </span>
              <span className="flex-none rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/80 transition group-hover:bg-white/20">Vote now</span>
            </button>
          ))}
        </div>
      </li>
    ) : null;

  return (
    <StepFrame wide={wide} name="summary" centerClass="!justify-start">
      <h2 className="mt-auto w-full flex-none pt-1 text-center text-[min(clamp(30px,8vw,52px),7.4dvh)] font-semibold leading-[1.02] tracking-[-0.025em]" data-spin-summary-title>
        {summaryHeadline(votes.length)}
      </h2>
      {/* A div, not a p: RotatingLine renders a div, which a p cannot contain. */}
      <div className="mt-2 w-full flex-none text-center text-[15px] text-white/55">
        {unsaved ? (
          <span data-spin-unsaved>{unsavedLine(unsaved)}</span>
        ) : (
          <RotatingLine lines={SUMMARY_LINES} className="justify-items-center" every={3000} />
        )}
      </div>

      {/* Auto margins centre the whole group in the column; once the list outgrows it they collapse to 0 and the
          list scrolls, so the headline is never pushed out of reach the way justify-center would push it (j483). */}
      <ul className="mb-auto mt-4 flex min-h-0 w-full flex-initial flex-col gap-2 overflow-y-auto pb-2" data-spin-summary-list>
        {rows.map((vote, i) => {
          const { landing } = vote;
          const state = saved[landing.id];
          const failed = state === "failed" && Boolean(onRetry);
          return (
            <React.Fragment key={`${landing.id}-${i}`}>
              <li>
                <button
                  type="button"
                  onClick={() => (failed && onRetry ? onRetry(vote) : onOpen(vote))}
                  className="group flex w-full items-center gap-3 rounded-3xl border border-white/10 bg-white/[0.05] p-3 text-left transition hover:border-white/30 hover:bg-white/[0.08]"
                  data-spin-summary-row={landing.id}
                  data-spin-saved={state ?? "none"}
                >
                  <span className="flex flex-none items-center gap-1">
                    <MiniMark name={landing.speaker.name} url={landing.speaker.imageUrl} loaded={loaded} round size={40} />
                    <BlinkerArrow size="sm" />
                    <MiniMark name={landing.show.name} url={landing.show.imageUrl} loaded={loaded} size={40} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold leading-tight text-white">{landing.speaker.name}</span>
                    <span className="block truncate text-[13px] text-white/55">on {landing.show.name}</span>
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {state === "failed" ? (
                        <Chip tone="rose">Not saved. Tap to retry</Chip>
                      ) : state === "saving" ? (
                        <Chip tone="white">Saving</Chip>
                      ) : (
                        <Chip tone="emerald">Voted</Chip>
                      )}
                      {(vote.comment || vote.recorded) && <Chip tone="white">{vote.recorded ? "Video" : "Said why"}</Chip>}
                      {vote.pledge && <Chip tone="gold">Pledged {formatUsd(vote.pledge.amount)}</Chip>}
                      {vote.shared.length > 0 && <Chip tone="violet">Shared</Chip>}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 flex-none text-white/35 transition group-hover:translate-x-0.5 group-hover:text-white/80" aria-hidden />
                </button>
              </li>
              {i === 0 && more}
            </React.Fragment>
          );
        })}
      </ul>
    </StepFrame>
  );
}

const TONES = {
  emerald: "bg-emerald-400/15 text-emerald-300",
  white: "bg-white/10 text-white/75",
  gold: "bg-[#ffcc5f]/15 text-[#ffcc5f]",
  violet: "bg-[#826bff]/25 text-[#c9bdff]",
  rose: "bg-rose-500/20 text-rose-200",
} as const;

function Chip({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`rounded-full px-2 py-[2px] text-[11px] font-bold ${TONES[tone]}`}>{children}</span>;
}
