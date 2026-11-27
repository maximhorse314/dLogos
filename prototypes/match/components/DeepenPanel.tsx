"use client";

import React from "react";
import { Check, Copy, Link2, MessageSquare, Send, Share2, Zap } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { V3ResponsiveModal } from "@/components/v3";
import { DEEPEN_STEPS, formatUsd } from "./deckLogic";
import type { DeepenState, DeepenStep, MatchItem } from "./types";

interface DeepenPanelProps {
  item: MatchItem;
  state: DeepenState;
  onPatch: (patch: Partial<DeepenState>) => void;
  onAdvance: () => void;
  /** Fires for both "finish" and "keep swiping" — the vote is already recorded either way. */
  onClose: () => void;
}

const STEP_META: Record<DeepenStep, { label: string; icon: typeof MessageSquare; sub: string }> = {
  comment: {
    label: "Comment",
    icon: MessageSquare,
    sub: "Tell them what to ask. One line is enough.",
  },
  pledge: {
    label: "Pledge",
    icon: Zap,
    sub: "Put weight behind it. Charged only if it airs.",
  },
  rally: {
    label: "Rally",
    icon: Share2,
    sub: "Rooms get booked when they get loud.",
  },
};

const AMOUNTS = [5, 25, 100];

const RALLY_TARGETS: Array<{ id: string; label: string; icon: typeof Send }> = [
  { id: "x", label: "Post to X", icon: Send },
  { id: "dm", label: "DM three friends", icon: MessageSquare },
  { id: "reddit", label: "Drop in a subreddit", icon: Link2 },
  { id: "link", label: "Copy rally link", icon: Copy },
];

export function DeepenPanel({ item, state, onPatch, onAdvance, onClose }: DeepenPanelProps) {
  const stepIndex = DEEPEN_STEPS.indexOf(state.step);
  const isLast = stepIndex === DEEPEN_STEPS.length - 1;
  const meta = STEP_META[state.step];

  const seeds = [item.question, `Why ${item.show.host} is the right host for this one`].filter(
    (s): s is string => Boolean(s)
  );

  const rallyMessage =
    item.kind === "fresh"
      ? `I want ${item.speaker.name} on ${item.show.name}. Just opened the room — add your vote.`
      : `I want ${item.speaker.name} on ${item.show.name}. ${item.votes} of us already signed — add your vote.`;

  const primaryLabel = (() => {
    if (state.step === "comment") {
      return state.comment.trim() ? "Add comment → Pledge" : "Skip comment → Pledge";
    }
    if (state.step === "pledge") {
      return state.pledgedUsd ? `Pledge $${state.pledgedUsd} → Rally` : "No pledge → Rally";
    }
    return "Finish — lock it in";
  })();

  const toggleRally = (id: string) => {
    onPatch({
      rallied: state.rallied.includes(id)
        ? state.rallied.filter((r) => r !== id)
        : [...state.rallied, id],
    });
  };

  return (
    <V3ResponsiveModal isOpen onClose={onClose} maxWidth="max-w-lg" hideHeader>
      <div className="flex flex-col gap-5 p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-500">
            <Check className="h-3 w-3" aria-hidden />
            {state.action === "allIn" ? "All in — vote + pledge locked" : "Vote counted"}
          </span>
          <h2 className="font-author mt-3 text-xl font-bold text-gray-900 dark:text-white">
            {item.speaker.name} <span className="italic text-dld-gold2">×</span> {item.show.name}
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{meta.sub}</p>
        </div>

        {/* Stepper */}
        <ol className="flex items-center gap-2">
          {DEEPEN_STEPS.map((step, i) => {
            const done = i < stepIndex;
            const active = i === stepIndex;
            return (
              <React.Fragment key={step}>
                <li className="flex items-center gap-2">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                      done
                        ? "bg-dld-violet text-white"
                        : active
                          ? "border-2 border-dld-violet text-dld-violet dark:text-violet-300"
                          : "border border-gray-200 text-gray-400 dark:border-dld-white/10 dark:text-gray-600"
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" aria-hidden /> : i + 1}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      active ? "text-gray-900 dark:text-white" : "text-gray-400 dark:text-gray-600"
                    }`}
                  >
                    {STEP_META[step].label}
                  </span>
                </li>
                {i < DEEPEN_STEPS.length - 1 && (
                  <span className="h-px flex-1 bg-gray-200 dark:bg-dld-white/10" aria-hidden />
                )}
              </React.Fragment>
            );
          })}
        </ol>

        {state.step === "comment" && (
          <div className="flex flex-col gap-3">
            <textarea
              rows={4}
              value={state.comment}
              onChange={(e) => onPatch({ comment: e.target.value })}
              placeholder="What do you want asked? One sharp line beats a paragraph."
              className="w-full rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-900 placeholder-gray-400 focus:border-dld-violet/40 focus:outline-none focus:ring-2 focus:ring-dld-violet/20 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-white dark:placeholder-gray-600"
            />
            <div className="flex flex-wrap gap-2">
              {seeds.map((seed) => (
                <button
                  key={seed}
                  type="button"
                  onClick={() =>
                    onPatch({ comment: state.comment ? `${state.comment} ${seed}` : seed })
                  }
                  className="max-w-full truncate rounded-full border border-gray-200 px-3 py-1 text-[11px] text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-400 dark:hover:text-violet-300"
                >
                  + {seed}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-500">
              Comments are what hosts actually read.
            </p>
          </div>
        )}

        {state.step === "pledge" && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {AMOUNTS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => onPatch({ pledgedUsd: amount })}
                  className={`h-10 min-w-[72px] rounded-lg border px-4 text-sm font-semibold transition ${
                    state.pledgedUsd === amount
                      ? "border-dld-gold3 bg-dld-gold3/10 text-dld-gold2"
                      : "border-gray-200 text-gray-600 hover:border-gray-300 dark:border-dld-white/10 dark:text-gray-400"
                  }`}
                >
                  ${amount}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onPatch({ pledgedUsd: 0 })}
                className={`h-10 rounded-lg border px-4 text-sm font-medium transition ${
                  state.pledgedUsd === 0
                    ? "border-dld-violet bg-dld-violet/10 text-dld-violet dark:text-violet-300"
                    : "border-gray-200 text-gray-600 hover:border-gray-300 dark:border-dld-white/10 dark:text-gray-400"
                }`}
              >
                Just my vote
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-500">
              Nothing is charged unless the episode is confirmed and airs.{" "}
              {item.kind === "fresh"
                ? "A fresh room with capital behind it gets seen by hosts far sooner."
                : `This room is at ${formatUsd(item.pledgedUsd)} pledged.`}
            </p>
          </div>
        )}

        {state.step === "rally" && (
          <div className="flex flex-col gap-3">
            <textarea
              rows={3}
              defaultValue={rallyMessage}
              className="w-full rounded-lg border border-gray-200 bg-white p-3 text-sm text-gray-900 focus:border-dld-violet/40 focus:outline-none focus:ring-2 focus:ring-dld-violet/20 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:text-white"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {RALLY_TARGETS.map((target) => {
                const on = state.rallied.includes(target.id);
                const Icon = target.icon;
                return (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => toggleRally(target.id)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      on
                        ? "border-dld-violet bg-dld-violet/10 text-dld-violet dark:text-violet-300"
                        : "border-gray-200 text-gray-600 hover:border-gray-300 dark:border-dld-white/10 dark:text-gray-400"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    {on ? `Done — ${target.label.toLowerCase()}` : target.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-500">
              One share moves a room further than ten votes.
            </p>
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <Button
            variant="primary"
            size="sm"
            onClick={isLast ? onClose : onAdvance}
            className="text-sm font-semibold"
          >
            {primaryLabel}
          </Button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-gray-500 hover:text-gray-800 dark:text-gray-500 dark:hover:text-gray-300"
          >
            Keep swiping
          </button>
        </div>
      </div>
    </V3ResponsiveModal>
  );
}
