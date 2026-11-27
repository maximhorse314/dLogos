"use client";

import React from "react";
import { Plus, Users } from "lucide-react";
import { GlassCard, GoldRingAvatar, V3SectionHeader } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import type { EpisodeData, FollowUp } from "./types";

function FollowUpCard({ fu }: { fu: FollowUp }) {
  return (
    <GlassCard className="flex flex-col p-4">
      <div className="flex items-center gap-3">
        <GoldRingAvatar name={fu.guest} imageUrl={fu.image} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-gray-900 dark:text-white">{fu.guest}</div>
          <div className="truncate text-[11px] text-gray-500">{fu.handle}</div>
        </div>
      </div>
      <p className="mt-3 flex-1 text-xs leading-relaxed text-gray-600 dark:text-gray-300">{fu.pitch}</p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
          <Users className="h-3 w-3" />
          {fu.interestedCount.toLocaleString()} want this
        </span>
        <Button variant="primary" size="sm" className="!h-8 !px-3 !text-xs">
          <Plus className="h-3 w-3" />
          Nominate
        </Button>
      </div>
    </GlassCard>
  );
}

export function FollowUpsSection({ data }: { data: EpisodeData }) {
  return (
    <section id="followups" className="scroll-mt-28 py-10 sm:py-12">
      <V3SectionHeader title="Keep the conversation going" subtitle="The conversations this episode set up. Nominate a guest to kick off the next campaign.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {data.followUps.map((fu) => (
            <FollowUpCard key={fu.id} fu={fu} />
          ))}
        </div>
      </V3SectionHeader>
    </section>
  );
}
