"use client";

import React from "react";
import { Link2, Quote, Share2 } from "lucide-react";
import { GlassCard, V3SectionHeader } from "@/components/v3";
import type { EpisodeData } from "./types";

// X (Twitter) wordmark glyph.
function XGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

/** Each insight is independently shareable (quote-card style). */
function InsightShare() {
  const btn = "rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-dld-violet dark:hover:bg-dld-white/[0.06]";
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label="Post on X" className={btn}><XGlyph className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label="Copy link" className={btn}><Link2 className="h-3.5 w-3.5" /></button>
      <button type="button" aria-label="Share" className={btn}><Share2 className="h-3.5 w-3.5" /></button>
    </div>
  );
}

export function EpisodeSummarySection({ data }: { data: EpisodeData }) {
  const speakerName = (id?: string) => data.speakers.find((s) => s.id === id)?.name;
  return (
    <section id="overview" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="The episode in 30 seconds" subtitle="AI-generated summary and the sharpest takes. Share any of them.">
        <p className="text-sm leading-relaxed text-gray-700 dark:text-gray-300 sm:text-base">{data.tldr}</p>
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.insights.map((ins) => (
            <GlassCard key={ins.id} hover={false} className="flex flex-col p-4">
              <Quote className="h-4 w-4 text-dld-gold2" />
              <p className="mt-2 flex-1 text-sm leading-snug text-gray-800 dark:text-gray-100">&ldquo;{ins.text}&rdquo;</p>
              <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
                {ins.speakerId ? (
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400">{speakerName(ins.speakerId)}</span>
                ) : <span />}
                <InsightShare />
              </div>
            </GlassCard>
          ))}
        </div>
      </V3SectionHeader>
    </section>
  );
}
