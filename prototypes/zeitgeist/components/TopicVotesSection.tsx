"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowBigUp, Plus } from "lucide-react";
import type { TopicData, TopicPodcastVote } from "./types";
import { Counter } from "./Counter";

/**
 * Local gradient frame for a podcast cover. Wraps an explicit h/w square so
 * the inner image always fills the cell — the shared <PodcastGradientBorder>
 * doesn't set h/w on its own divs, which causes the cell to collapse to alt
 * text when the surrounding wrapper has a fixed size (see screenshot fix).
 */
function PodcastCoverFrame({ children, sizeClass = "h-12 w-12" }: { children: React.ReactNode; sizeClass?: string }) {
  return (
    <div
      className={`${sizeClass} flex-shrink-0 rounded-xl p-[2px] shadow-lg shadow-dld-violet/10`}
      style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className="h-full w-full rounded-[10px] bg-white p-[3px] dark:bg-[#090909]">{children}</div>
    </div>
  );
}

interface TopicVotesSectionProps {
  data: TopicData;
}

function PodcastVoteRow({
  podcast,
  rank,
  voted,
  onVote,
}: {
  podcast: TopicPodcastVote;
  rank: number;
  voted: boolean;
  onVote: () => void;
}) {
  const url = podcast.slug ? `/podcasts/${podcast.slug}` : undefined;
  const displayCount = voted ? podcast.votesCount + 1 : podcast.votesCount;
  return (
    <div className="flex items-center gap-3 border-t border-neutral-200 px-4 py-4 transition-colors hover:bg-neutral-50 dark:border-neutral-900 dark:hover:bg-neutral-900/30">
      <div className="w-7 flex-shrink-0 text-center font-mono text-xs text-neutral-400">#{rank}</div>
      <PodcastCoverFrame>
        {url ? (
          <Link href={url} className="block h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={podcast.image} alt={podcast.name} className="h-full w-full rounded-[8px] object-cover" />
          </Link>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={podcast.image} alt={podcast.name} className="h-full w-full rounded-[8px] object-cover" />
        )}
      </PodcastCoverFrame>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          {url ? (
            <Link href={url} className="text-sm font-semibold text-neutral-900 hover:text-dld-violet dark:text-white">
              {podcast.name}
            </Link>
          ) : (
            <span className="text-sm font-semibold text-neutral-900 dark:text-white">{podcast.name}</span>
          )}
        </div>
        <p className="text-xs text-neutral-500 truncate">{podcast.host}</p>
        {podcast.recentVoteLabel && (
          <p className="mt-0.5 text-[10px] text-neutral-400">last voted {podcast.recentVoteLabel}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onVote}
        aria-pressed={voted}
        className={`flex flex-shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 transition ${
          voted
            ? "border-violet-500 bg-violet-100 text-violet-700 dark:border-violet-400/50 dark:bg-violet-400/10 dark:text-violet-300"
            : "border-neutral-200 bg-white text-neutral-600 hover:border-violet-500 hover:text-violet-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:border-violet-400/50 dark:hover:text-violet-300"
        }`}
      >
        <ArrowBigUp className={`h-4 w-4 ${voted ? "fill-violet-500" : ""}`} />
        <span className="text-sm font-bold">
          <Counter value={displayCount} />
        </span>
      </button>
    </div>
  );
}

export function TopicVotesSection({ data }: TopicVotesSectionProps) {
  const sorted = useMemo(
    () => [...data.votedPodcasts].sort((a, b) => b.votesCount - a.votesCount),
    [data.votedPodcasts]
  );
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setVoted((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
            Fan-voted podcasts
          </div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Where fans want it covered next.
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Upvote a podcast you think should run an episode on this topic. The top vote-getters get pitched.
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-black dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
        >
          <Plus className="h-3.5 w-3.5" />
          Suggest a podcast
        </button>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        {sorted.map((p, i) => (
          <PodcastVoteRow
            key={p.id}
            podcast={p}
            rank={i + 1}
            voted={voted.has(p.id)}
            onVote={() => toggle(p.id)}
          />
        ))}
      </div>
    </section>
  );
}
