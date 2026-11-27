"use client";

import React from "react";
import { ExternalLink, Newspaper } from "lucide-react";
import type { TopicData, TopicSource } from "./types";

interface TopicSourcesSectionProps {
  data: TopicData;
}

function OutletBadge({ outletShort }: { outletShort: string }) {
  return (
    <span className="inline-flex h-7 items-center justify-center rounded-md border border-neutral-200 bg-white px-2 text-[10px] font-extrabold uppercase tracking-[0.12em] text-neutral-700 shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
      {outletShort}
    </span>
  );
}

function SourceCard({ source }: { source: TopicSource }) {
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-violet-400/60 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900/40 dark:hover:border-violet-400/40 dark:hover:shadow-none"
    >
      <div className="flex items-center justify-between gap-2">
        <OutletBadge outletShort={source.outletShort} />
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-400">
          {source.publishedLabel}
        </span>
      </div>
      <h3 className="mt-3 line-clamp-3 text-sm font-bold leading-snug text-neutral-900 group-hover:text-dld-violet dark:text-white">
        {source.headline}
      </h3>
      {source.snippet && (
        <p className="mt-1.5 line-clamp-3 flex-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          {source.snippet}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2 text-[10px] text-neutral-500 dark:border-neutral-800">
        <span className="truncate">{source.outlet}</span>
        <ExternalLink className="h-3 w-3 flex-shrink-0 text-neutral-400 transition-colors group-hover:text-dld-violet" />
      </div>
    </a>
  );
}

export function TopicSourcesSection({ data }: TopicSourcesSectionProps) {
  if (!data.sources || data.sources.length === 0) return null;

  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
            What&apos;s being reported
          </div>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
            Sources covering it.
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Real reporting that triggered this topic — fans use these to ground their nominations.
          </p>
        </div>
        <Newspaper className="hidden h-8 w-8 text-neutral-300 dark:text-neutral-700 sm:block" />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.sources.map((s) => (
          <SourceCard key={s.id} source={s} />
        ))}
      </div>
    </section>
  );
}
