"use client";

import React from "react";
import { Quote } from "lucide-react";
import type { SponsoredNominationData } from "./types";

interface WhyItMattersSectionProps {
  data: SponsoredNominationData;
}

export function WhyItMattersSection({ data }: WhyItMattersSectionProps) {
  const { why } = data;
  return (
    <section className="border-t border-neutral-200 px-6 py-12 dark:border-neutral-900">
      <div className="mx-auto max-w-3xl text-center">
        <div className="text-xs uppercase tracking-[0.16em] text-neutral-500">The case</div>
        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
          {why.heading}
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-base">
          {why.blurb}
        </p>
      </div>

      <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3">
        {why.quotes.map((q) => (
          <figure
            key={q.id}
            className="flex flex-col rounded-xl border border-neutral-200 bg-white/60 p-4 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <Quote className="h-4 w-4 text-amber-500" />
            <blockquote className="mt-2 flex-1 text-sm leading-snug text-neutral-700 dark:text-neutral-200">
              &ldquo;{q.body}&rdquo;
            </blockquote>
            <figcaption className="mt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">
              {q.source}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
