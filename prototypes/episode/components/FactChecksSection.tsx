"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, HelpCircle, Play } from "lucide-react";
import { GlassCard, V3SectionHeader } from "@/components/v3";
import type { EpisodeData, FactCheck, FactVerdict } from "./types";
import { useEpisodePlayer } from "./playerContext";

const VERDICT: Record<FactVerdict, { label: string; icon: React.ComponentType<{ className?: string }>; chip: string; bar: string }> = {
  verified: { label: "Verified", icon: CheckCircle2, chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300", bar: "bg-emerald-500" },
  context: { label: "Needs context", icon: HelpCircle, chip: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", bar: "bg-amber-500" },
  disputed: { label: "Disputed", icon: AlertTriangle, chip: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300", bar: "bg-rose-500" },
};

function FactCard({ fc }: { fc: FactCheck }) {
  const { seek } = useEpisodePlayer();
  const v = VERDICT[fc.verdict];
  const Icon = v.icon;
  return (
    <GlassCard hover={false} className="relative overflow-hidden p-4">
      <span className={`absolute inset-y-0 left-0 w-1 ${v.bar}`} />
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${v.chip}`}>
          <Icon className="h-3 w-3" />
          {v.label}
        </span>
        <button type="button" onClick={() => seek(fc.seconds)} className="inline-flex items-center gap-1 font-mono text-[10px] text-gray-400 transition hover:text-dld-violet">
          <Play className="h-3 w-3" />
          {fc.timestamp}
        </button>
      </div>
      <p className="mt-2 text-sm font-semibold leading-snug text-gray-900 dark:text-white">&ldquo;{fc.claim}&rdquo;</p>
      <p className="mt-1.5 text-xs leading-relaxed text-gray-500">{fc.explanation}</p>
      <a href={fc.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 transition hover:text-dld-violet dark:text-gray-300">
        {fc.source}
        <ExternalLink className="h-3 w-3" />
      </a>
    </GlassCard>
  );
}

export function FactChecksSection({ data }: { data: EpisodeData }) {
  return (
    <section id="facts" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="Claims, checked" subtitle="Key factual claims from the episode, verified against primary sources.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.factChecks.map((fc) => (
            <FactCard key={fc.id} fc={fc} />
          ))}
        </div>
      </V3SectionHeader>
    </section>
  );
}
