"use client";

import React, { useState } from "react";
import { Check, Clock, Copy, Flame, HandCoins, MessageSquare, Scissors, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { formatCount, rankZeitgeist, ZEITGEIST_KIND_LABEL } from "./studioLogic";
import type { StudioTabId, ZeitgeistAction, ZeitgeistActionKind } from "./types";
import type { StudioState } from "./useStudio";

interface ZeitgeistTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

const ACTION_ICON: Record<ZeitgeistActionKind, React.ComponentType<{ className?: string }>> = {
  nomination: UserPlus,
  clip: Scissors,
  topic: MessageSquare,
  cause: HandCoins,
};

/** Where the show's own page sits, for a featured question. */
const PODCAST_SURFACE = "Podcast page";

/**
 * What is happening in the world, ranked by what it has to do with this show,
 * and what to do about each one.
 *
 * Two rules hold this surface up. Every item is a DEMO SCENARIO and says so on
 * the card: the studio reads no news feed, and reporting an invented event as
 * fact is the one thing this tab must not do. But every ACTION is real: a
 * request opens through the same pipeline the audience uses, a question is
 * featured on the real page-config state, and a clip idea names an episode that
 * exists. The scenario is the illustration; the machinery under it is not.
 */
export function ZeitgeistTab({ studio, onNavigate }: ZeitgeistTabProps) {
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const items = rankZeitgeist(studio.data.zeitgeist);

  const markDone = (id: string) => setDoneIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

  const topicById = (id: string | undefined) =>
    id ? studio.topics.find((t) => t.id === id) ?? null : null;
  const episodeById = (id: string | undefined) =>
    id ? studio.episodes.find((e) => e.id === id) ?? null : null;
  const causeById = (id: string | undefined) =>
    id ? studio.causes.find((c) => c.id === id) ?? null : null;

  /** Whether the action's outcome already exists, read off real state. */
  const actionDone = (a: ZeitgeistAction): boolean => {
    if (a.kind === "nomination") {
      return studio.guests.some((g) => g.name.toLowerCase() === (a.guestName ?? "").toLowerCase());
    }
    if (a.kind === "topic") return topicById(a.topicId)?.state === "featured";
    return doneIds.includes(a.id);
  };

  const run = (a: ZeitgeistAction) => {
    if (a.kind === "nomination") {
      studio.startNomination(a.guestName ?? "", a.detail);
      return;
    }
    if (a.kind === "topic") {
      const topic = topicById(a.topicId);
      if (!topic) return;
      studio.featureTopicOn(topic.id, PODCAST_SURFACE);
      toast.success("Featured on your show page", { description: topic.text });
      return;
    }
    if (a.kind === "clip") {
      const ep = episodeById(a.episodeId);
      void copyText(
        a.caption ?? "",
        "Caption copied",
        ep ? `Cut it from “${ep.title}”.` : "Post it with the clip."
      );
      markDone(a.id);
      return;
    }
    const cause = causeById(a.causeId);
    markDone(a.id);
    toast.success(`Campaign drafted for ${cause?.name ?? "this cause"}`, {
      description: "Prototype: nothing is published. Pledges land with the cause your fans can see.",
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Zeitgeist
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            What the world is arguing about this week, ordered by what it has to do with your show. Each one
            comes with the move it makes possible.
          </p>
        </div>
        <span className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:border-white/10 dark:text-gray-500">
          {formatCount(items.length)} worth acting on
        </span>
      </div>

      <ul className="space-y-4">
        {items.map((item) => (
          <li key={item.id} data-zeitgeist-item={item.id} data-zeitgeist-relevance={item.relevance}>
            <div className={CARD}>
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      {ZEITGEIST_KIND_LABEL[item.kind]}
                    </span>
                    <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">
                      demo scenario
                    </span>
                  </div>

                  <h3 className="font-author mt-2 text-lg font-semibold leading-snug text-gray-900 dark:text-white">
                    {item.headline}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                    {item.summary}
                  </p>

                  <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] leading-relaxed text-gray-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-200">
                    <span className="font-semibold">Why it lands here. </span>
                    {item.whyRelevant}
                  </p>
                </div>

                {/* Relevance and how long it stays worth acting on. */}
                <div className="flex w-full flex-shrink-0 items-center gap-4 sm:w-[168px] sm:flex-col sm:items-stretch sm:gap-3">
                  <div className="min-w-0 flex-1 sm:flex-none">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
                        Relevance
                      </span>
                      <span
                        data-zeitgeist-score={item.id}
                        className="font-author text-lg font-semibold tabular-nums text-gray-900 dark:text-white"
                      >
                        {item.relevance}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995]"
                        style={{ width: `${item.relevance}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
                    <Clock aria-hidden className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    <span>{item.timeliness}</span>
                  </div>
                </div>
              </div>

              <ul className="mt-4 grid gap-2 border-t border-gray-100 pt-4 dark:border-white/5 sm:grid-cols-2">
                {item.actions.map((a) => {
                  const Icon = ACTION_ICON[a.kind];
                  const done = actionDone(a);
                  return (
                    <li
                      key={a.id}
                      data-zeitgeist-action={a.id}
                      data-zeitgeist-action-done={done ? "true" : "false"}
                      className="rounded-lg border border-gray-200 p-3 dark:border-white/10"
                    >
                      <div className="flex items-start gap-2">
                        <Icon aria-hidden className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-gray-900 dark:text-white">{a.label}</div>
                          <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                            {a.detail}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3">
                        {done ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                            <Check className="h-3.5 w-3.5" />
                            {a.kind === "nomination"
                              ? "On your board"
                              : a.kind === "topic"
                                ? "Featured"
                                : a.kind === "clip"
                                  ? "Caption copied"
                                  : "Campaign drafted"}
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            data-zeitgeist-run={a.id}
                            onClick={() => run(a)}
                          >
                            {a.kind === "clip" ? (
                              <>
                                <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy the caption
                              </>
                            ) : a.kind === "nomination" ? (
                              "Open the request"
                            ) : a.kind === "topic" ? (
                              "Feature it"
                            ) : (
                              "Draft the campaign"
                            )}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" data-zeitgeist-goto-guests onClick={() => onNavigate("guests")}>
          See your board
        </Button>
        <Button variant="secondary" size="sm" data-zeitgeist-goto-topics onClick={() => onNavigate("topics")}>
          See what your audience is asking
        </Button>
      </div>

      <p className="flex items-start gap-2 text-xs text-gray-400 dark:text-gray-500">
        <Flame aria-hidden className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        <span>
          Every card here is a demo scenario written for this prototype. None of these events is being reported
          as having happened, and the studio reads no news feed. What each action touches is real: the episodes,
          the questions and the causes are rows in your own studio, and opening a request puts it on your board
          at zero votes.
        </span>
      </p>
    </div>
  );
}
