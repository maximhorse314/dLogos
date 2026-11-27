"use client";

import React, { useState } from "react";
import { Check, Info, RotateCcw, X } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { initialsOf } from "./initials";
import { messageStatus } from "./studioLogic";
import type { MessageStatus } from "./types";
import type { StudioState } from "./useStudio";

interface SuggestedMessagesDeckProps {
  studio: StudioState;
}

const STATUS_CHIP: Record<MessageStatus, string> = {
  pending: "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300",
  scheduled: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  skipped: "bg-gray-500/10 text-gray-600 dark:bg-white/10 dark:text-gray-300",
};

const STATUS_LABEL: Record<MessageStatus, string> = {
  pending: "Pending",
  scheduled: "Scheduled",
  skipped: "Skipped",
};

/**
 * One drafted message at a time, with the reason it is being suggested. A deck
 * rather than a list: the host decides on one fan, then the next, instead of
 * scanning five drafts and closing the tab.
 *
 * Decisions persist in studio state, so the deck does not reset on a tab
 * switch and a scheduled message stays scheduled. Nothing is destroyed either:
 * a skip is a decision, and the whole set stays reachable through the history
 * so a skipped fan is never lost behind one click.
 */
export function SuggestedMessagesDeck({ studio }: SuggestedMessagesDeckProps) {
  const [index, setIndex] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);

  const all = studio.data.suggestedMessages;
  const decided = new Set([...studio.scheduledMessageIds, ...studio.skippedMessageIds]);
  const pending = all.filter((m) => !decided.has(m.id));
  const card = pending[Math.min(index, Math.max(0, pending.length - 1))] ?? null;

  const advance = () => setIndex(0);

  return (
    <section data-messages-deck data-deck-remaining={pending.length} className="space-y-4">
      {/* Its own headed section, in the same grammar as the wall beside it:
          two sections sharing a row, not one section with a stray card. */}
      <div>
        <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Outreach</span>
        <div className="mt-2 flex items-start gap-1.5">
          <h3 className="font-author hs4-h-sec text-gray-900 dark:text-white">Timely messages</h3>
          <button
            type="button"
            aria-expanded={tipOpen}
            aria-label="Why these are worth sending"
            title="Why these are worth sending"
            data-deck-tip-toggle
            onClick={() => setTipOpen((v) => !v)}
            className="mt-0.5 rounded p-1 text-gray-400 transition-colors hover:text-dld-violet"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          One draft at a time, for the fans who just did something worth answering.
        </p>
      </div>

      {tipOpen && (
        <p
          data-deck-tip
          className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300"
        >
          A fan who shaped the show and hears back from you knows it landed. They vote again, and they bring
          people. Answering them while the thing they did is still recent is what makes it read as a reply
          rather than a newsletter.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
          {studio.scheduledMessageIds.length} scheduled
        </span>
        {/* Top-right, so recovering a skip is one click from the card that
            made it rather than something to hunt for. */}
        <button
          type="button"
          data-deck-history
          onClick={() => setHistoryOpen(true)}
          className="text-xs font-medium text-dld-violet hover:underline"
        >
          All suggestions
        </button>
      </div>

      {card ? (
        <div data-deck-card={card.id} className="mt-4">
          <div className="flex items-start gap-3">
            <HexagonVoterAvatar src={null} alt={card.fanName} initials={initialsOf(card.fanName)} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-author font-semibold text-gray-900 dark:text-white">{card.fanName}</span>
                <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">{card.dateLabel}</span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{card.reason}</p>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3.5 text-sm leading-relaxed text-gray-800 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-100">
            {card.draft}
          </div>

          {/* Skip left, Schedule right: the discard sits where a discard sits,
              and the committing action is the one under the thumb. */}
          <div className="mt-4 flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              data-deck-skip={card.id}
              onClick={() => {
                studio.skipMessage(card.id);
                advance();
              }}
            >
              <X className="mr-1.5 h-3.5 w-3.5" /> Skip
            </Button>
            <Button
              size="sm"
              className="flex-1"
              data-deck-schedule={card.id}
              onClick={() => {
                studio.scheduleMessage(card.id, card.fanName);
                advance();
              }}
            >
              <Check className="mr-1.5 h-3.5 w-3.5" /> Schedule
            </Button>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <span className="text-[11px] tabular-nums text-gray-400 dark:text-gray-500">
              {pending.length} left of {all.length}
            </span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
          </div>
        </div>
      ) : (
        <div data-deck-empty className="mt-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Nothing left to decide. New drafts appear as your fans do things worth answering.
          </p>
          <Button variant="secondary" size="sm" className="mt-3" data-deck-empty-history onClick={() => setHistoryOpen(true)}>
            Review what you decided
          </Button>
        </div>
      )}

      <p className="mt-4 text-[11px] text-gray-400 dark:text-gray-500">
        Drafts are illustrative. Scheduling here does not send anything.
      </p>
      </div>

      <V3ResponsiveModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="All suggestions"
        maxWidth="max-w-2xl"
      >
        <div data-deck-history-modal className="px-6 pb-8">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Every suggestion this show has been given, and what you did with it. A skip is reversible.
          </p>
          <ul className="mt-4 divide-y divide-gray-100 dark:divide-white/5">
            {all.map((m) => {
              const status = messageStatus(m.id, studio.scheduledMessageIds, studio.skippedMessageIds);
              return (
                <li
                  key={m.id}
                  data-history-row={m.id}
                  data-history-status={status}
                  className="flex flex-wrap items-start gap-3 py-3"
                >
                  <HexagonVoterAvatar src={null} alt={m.fanName} initials={initialsOf(m.fanName)} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-medium text-gray-900 dark:text-white">{m.fanName}</span>
                      <span className="font-mono text-[11px] text-gray-400 dark:text-gray-500">{m.dateLabel}</span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{m.reason}</p>
                  </div>
                  <span
                    className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CHIP[status]}`}
                  >
                    {STATUS_LABEL[status]}
                  </span>
                  <div className="flex flex-shrink-0 flex-wrap gap-2">
                    {status !== "pending" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        data-history-restore={m.id}
                        onClick={() => studio.restoreMessage(m.id, m.fanName)}
                      >
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Back to pending
                      </Button>
                    )}
                    {status !== "scheduled" && (
                      <Button
                        size="sm"
                        data-history-schedule={m.id}
                        onClick={() => studio.scheduleMessage(m.id, m.fanName)}
                      >
                        Schedule
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </V3ResponsiveModal>
    </section>
  );
}
