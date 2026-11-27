"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Flag, Radio, Swords } from "lucide-react";
import { GlassCard, V3SectionHeader } from "@/components/v3";
import type { CrossLink, EpisodeData } from "./types";

const KIND_META = {
  episode: { label: "Episode", icon: Radio },
  debate: { label: "Debate", icon: Swords },
  campaign: { label: "Open campaign", icon: Flag },
} as const;

function CrossCard({ link }: { link: CrossLink }) {
  const meta = KIND_META[link.kind];
  const Icon = meta.icon;
  return (
    <Link href={link.href} className="group block">
      <GlassCard className="flex items-center gap-3 p-3">
        <div className={`flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${link.thumbGradient}`}>
          <Icon className="h-5 w-5 text-white/90" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-dld-violet">{meta.label}</div>
          <div className="truncate text-sm font-bold text-gray-900 group-hover:text-dld-violet dark:text-white">{link.title}</div>
          <div className="line-clamp-1 text-[11px] text-gray-500">{link.note}</div>
        </div>
        <ArrowRight className="h-4 w-4 flex-shrink-0 text-gray-300 transition group-hover:translate-x-0.5 group-hover:text-dld-violet" />
      </GlassCard>
    </Link>
  );
}

export function CrossNetworkSection({ data }: { data: EpisodeData }) {
  return (
    <section className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="Related conversations" subtitle="Every entity and topic in this episode, linked to where it lives elsewhere on dLogos.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.crossLinks.map((l) => (
            <CrossCard key={l.id} link={l} />
          ))}
        </div>
      </V3SectionHeader>
    </section>
  );
}
