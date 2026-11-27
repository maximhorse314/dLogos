"use client";

import React from "react";
import type { GatheringData, GatheringSpeaker } from "./types";
import { RingAvatar } from "./RingAvatar";
import { SectionShell } from "./SectionShell";

interface CaseSectionProps {
  data: GatheringData;
}

function PerspectiveCard({ speaker }: { speaker: GatheringSpeaker }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <RingAvatar src={speaker.image} alt={speaker.name} size={44} sizeClassName="h-11 w-11" glow={false} />
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-dld-gold2">
            {speaker.perspectiveKicker}
          </div>
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{speaker.name}</div>
        </div>
      </div>
      <div className="font-dm-sans mt-4 space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
        {speaker.perspective.map((para, i) => (
          <p key={i}>{para}</p>
        ))}
      </div>
    </div>
  );
}

export function CaseSection({ data }: CaseSectionProps) {
  return (
    <SectionShell
      id="conversation"
      kicker="Why this pairing"
      title="The Conversation"
      subtitle="Two people who changed the same fight from opposite ends of it."
    >
      <div className="rounded-r-lg border-l-4 border-purple-500 bg-purple-50 p-4 dark:bg-purple-950/30">
        <p className="font-dm-sans text-sm leading-relaxed text-gray-800 dark:text-gray-200">
          {data.hook}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <PerspectiveCard speaker={data.speakerA} />
        <PerspectiveCard speaker={data.speakerB} />
      </div>
    </SectionShell>
  );
}
