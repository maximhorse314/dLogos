"use client";

import React from "react";
import { ExternalLink, Hash, MessageCircle, Mic, Radio } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import type { TopicData, TopicSource } from "./types";
import { Counter } from "./Counter";

interface TopicHeroProps {
  data: TopicData;
}

function SourcePill({ source }: { source: TopicSource }) {
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.headline}
      className="group inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-neutral-600 transition hover:border-violet-400/60 hover:bg-violet-50 hover:text-violet-700 dark:border-neutral-800 dark:bg-neutral-900/40 dark:text-neutral-400 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/10 dark:hover:text-violet-300"
    >
      <span>{source.outletShort}</span>
      <ExternalLink className="h-2.5 w-2.5 opacity-50 transition-opacity group-hover:opacity-100" />
    </a>
  );
}

function HeroStat({
  icon: Icon,
  value,
  label,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
  accent: string;
}) {
  return (
    <div className="flex min-w-[160px] flex-col items-center gap-1">
      <div className="flex items-center gap-2">
        <Icon className={`h-5 w-5 ${accent}`} />
        <span className="font-author text-4xl font-extrabold tabular-nums leading-none text-neutral-900 dark:text-white sm:text-5xl">
          <Counter value={value} />
        </span>
      </div>
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500 dark:text-neutral-500">
        {label}
      </span>
    </div>
  );
}

export function TopicHero({ data }: TopicHeroProps) {
  const {
    question,
    summary,
    tags,
    sources,
    conversationsCountThisWeek,
    speakersRequestedCount,
    podcastsRequestedCount,
    speakersInConvo,
  } = data;
  return (
    <section className="relative border-b border-neutral-200 px-6 py-12 text-center dark:border-neutral-900">
      {/* TAGS */}
      <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
        {tags.map((t) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400"
          >
            <Hash className="h-3 w-3" />
            {t}
          </span>
        ))}
      </div>

      {/* QUESTION */}
      <h1 className="font-author mx-auto max-w-4xl text-3xl font-bold leading-[1.1] tracking-tight text-neutral-900 dark:text-white sm:text-4xl lg:text-5xl">
        {question}
      </h1>

      {/* SUMMARY */}
      <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-base">
        {summary}
      </p>

      {/* SOURCE PILLS — subtle, click-out chips just under the summary so the
          topic reads as grounded in real reporting without dominating the page. */}
      {sources && sources.length > 0 && (
        <div className="mx-auto mt-4 flex max-w-2xl flex-wrap items-center justify-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400 dark:text-neutral-600">
            Reported by
          </span>
          {sources.slice(0, 6).map((s) => (
            <SourcePill key={s.id} source={s} />
          ))}
        </div>
      )}

      {/* STATS — three large counters: conversations / speakers requested / podcasts requested */}
      <div className="mx-auto mt-8 grid max-w-3xl grid-cols-1 gap-y-6 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-neutral-200 sm:dark:divide-neutral-800">
        <HeroStat
          icon={MessageCircle}
          value={conversationsCountThisWeek}
          label="Conversations this week"
          accent="text-violet-500"
        />
        <HeroStat
          icon={Mic}
          value={speakersRequestedCount}
          label="Speakers requested"
          accent="text-amber-500"
        />
        <HeroStat
          icon={Radio}
          value={podcastsRequestedCount}
          label="Podcasts requested"
          accent="text-teal-500"
        />
      </div>

      {/* SPEAKER COLLAGE — gold-ring avatars overlapping */}
      <div className="mt-10 flex items-center justify-center -space-x-3">
        {speakersInConvo.slice(0, 5).map((s) => (
          <GoldRingAvatar key={s.id} name={s.name} imageUrl={s.image} size="xl" />
        ))}
      </div>
      <div className="mt-3 text-xs text-neutral-500">
        {speakersInConvo.length} speakers actively in the conversation
      </div>
    </section>
  );
}
