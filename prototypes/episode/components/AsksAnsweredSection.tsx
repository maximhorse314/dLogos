"use client";

import React from "react";
import { ArrowRight, BadgeCheck, CircleDot, CircleSlash, Play } from "lucide-react";
import { GlassCard, V3SectionHeader } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { AskStatus, EpisodeData, FanAsk } from "./types";
import { useEpisodePlayer } from "./playerContext";

const STATUS_META: Record<AskStatus, { label: string; icon: React.ComponentType<{ className?: string }>; chip: string }> = {
  addressed: { label: "Addressed", icon: BadgeCheck, chip: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  partial: { label: "Partially", icon: CircleDot, chip: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  none: { label: "Not yet", icon: CircleSlash, chip: "bg-gray-200 text-gray-600 dark:bg-dld-white/10 dark:text-gray-400" },
};

function AskRow({ ask, data }: { ask: FanAsk; data: EpisodeData }) {
  const { seek } = useEpisodePlayer();
  const meta = STATUS_META[ask.status];
  const Icon = meta.icon;
  return (
    <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-4 first:border-t-0 dark:border-dld-white/5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="flex-shrink-0">
          <HexagonVoterAvatar src={ask.fanAvatar ?? null} alt={ask.fanName} initials={ask.fanName.slice(0, 2)} size="md" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-gray-900 dark:text-white">{ask.fanHandle}</span>
            <span className="rounded-full border border-dld-violet/20 bg-dld-violet/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-dld-violet">{ask.topicLabel}</span>
            <span className="text-[10px] text-gray-400">{ask.backers} backers</span>
          </div>
          <p className="mt-1 text-sm leading-snug text-gray-700 dark:text-gray-200">{ask.question}</p>
          {ask.resolutionNote && <p className="mt-1 text-[11px] leading-relaxed text-gray-500">{ask.resolutionNote}</p>}
        </div>
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 sm:flex-col sm:items-end">
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${meta.chip}`}>
          <Icon className="h-3 w-3" />
          {meta.label}
        </span>
        {ask.seconds != null ? (
          <button type="button" onClick={() => seek(ask.seconds!)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 transition hover:text-dld-violet dark:text-gray-300">
            <Play className="h-3 w-3" />
            {ask.timestamp}
          </button>
        ) : (
          <a href={data.shapedBy.campaignHref} className="inline-flex items-center gap-1 text-[11px] font-semibold text-dld-violet transition hover:opacity-80">
            Back the follow-up
            <ArrowRight className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}

export function AsksAnsweredSection({ data }: { data: EpisodeData }) {
  const addressed = data.fanAsks.filter((a) => a.status === "addressed").length;
  const total = data.fanAsks.length;
  const pct = Math.round((addressed / total) * 100);
  return (
    <section id="asks" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader
        title="What the community asked"
        subtitle="The questions and topics fans voted up going in, and whether the episode delivered on them."
        badge={<span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">{pct}% addressed</span>}
      >
        <GlassCard hover={false} className="overflow-hidden !p-0">
          {data.fanAsks.map((ask) => (
            <AskRow key={ask.id} ask={ask} data={data} />
          ))}
        </GlassCard>
      </V3SectionHeader>
    </section>
  );
}
