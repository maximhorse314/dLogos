"use client";

import React, { useMemo, useState } from "react";
import { ArrowBigUp, Plus } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import type { TopicData, TopicSpeakerNomination } from "./types";
import { Counter } from "./Counter";

interface TopicNominationsSectionProps {
  data: TopicData;
}

function NomineeRow({
  speaker,
  rank,
  voted,
  onVote,
}: {
  speaker: TopicSpeakerNomination;
  rank: number;
  voted: boolean;
  onVote: () => void;
}) {
  // Show optimistic count when the user has voted locally.
  const displayCount = voted ? speaker.votesCount + 1 : speaker.votesCount;
  return (
    <div className="flex items-start gap-3 border-t border-neutral-200 px-4 py-4 transition-colors hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/30">
      <div className="flex-shrink-0 pt-1 w-7 text-center font-mono text-xs text-neutral-400">
        #{rank}
      </div>
      <GoldRingAvatar name={speaker.name} imageUrl={speaker.image} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-neutral-900 dark:text-white">{speaker.name}</span>
          <span className="text-xs text-neutral-500">{speaker.handle}</span>
        </div>
        {speaker.tagline && (
          <p className="mt-0.5 line-clamp-1 text-xs text-neutral-500">{speaker.tagline}</p>
        )}
        {speaker.recentNominationLabel && (
          <p className="mt-1 text-[10px] text-neutral-400">last nominated {speaker.recentNominationLabel}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onVote}
        aria-pressed={voted}
        className={`flex flex-shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 transition ${
          voted
            ? "border-amber-400 bg-amber-100 text-amber-700 dark:border-amber-400/50 dark:bg-amber-400/10 dark:text-amber-300"
            : "border-neutral-200 bg-white text-neutral-600 hover:border-amber-400 hover:text-amber-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
        }`}
      >
        <ArrowBigUp className={`h-4 w-4 ${voted ? "fill-amber-500" : ""}`} />
        <span className="text-sm font-bold">
          <Counter value={displayCount} />
        </span>
      </button>
    </div>
  );
}

export function TopicNominationsSection({ data }: TopicNominationsSectionProps) {
  const sorted = useMemo(
    () => [...data.nominatedSpeakers].sort((a, b) => b.votesCount - a.votesCount),
    [data.nominatedSpeakers]
  );
  const [voted, setVoted] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setVoted((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
            Fan-nominated speakers
          </div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Who fans want to hear weigh in.
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Upvote a name to push them up the list. The top 3 get pitched to podcast hosts directly.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
        >
          <Plus className="h-3.5 w-3.5" />
          Nominate a speaker
        </button>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        {sorted.map((s, i) => (
          <NomineeRow
            key={s.id}
            speaker={s}
            rank={i + 1}
            voted={voted.has(s.id)}
            onVote={() => toggle(s.id)}
          />
        ))}
      </div>
    </section>
  );
}
