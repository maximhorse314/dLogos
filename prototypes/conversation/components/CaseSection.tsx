"use client";

import React from "react";
import type { ConversationData, ConversationSpeaker, Duo } from "./types";
import { DuoRingAvatar } from "./DuoRingAvatar";
import { duoTextClasses } from "./duoTokens";
import { SectionShell } from "./SectionShell";

interface CaseSectionProps {
  data: ConversationData;
}

function PerspectiveCard({ speaker, duo }: { speaker: ConversationSpeaker; duo: Duo }) {
  const kickerTint = duoTextClasses(duo);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <DuoRingAvatar duo={duo} src={speaker.image} alt={speaker.name} size={44} glow={false} />
        <div>
          <div className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${kickerTint}`}>
            {speaker.perspectiveKicker}
          </div>
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{speaker.name}</div>
        </div>
      </div>
      <p className="font-dm-sans mt-4 text-sm font-semibold leading-snug text-gray-900 dark:text-white">
        {speaker.stance}
      </p>
      <div className="font-dm-sans mt-3 space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-300">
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
      id="context"
      kicker="Why this matters"
      title="The Case for This Conversation"
      subtitle="Two positions, argued in public for years — never to each other."
    >
      {/* Hook callout — the nomination page's signature purple pull-quote */}
      <div className="rounded-r-lg border-l-4 border-purple-500 bg-purple-50 p-4 dark:bg-purple-950/30">
        <p className="font-dm-sans text-sm leading-relaxed text-gray-800 dark:text-gray-200">
          {data.hook}
        </p>
      </div>

      <div className="font-dm-sans mt-5 max-w-3xl space-y-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
        {data.whyNow.map((para, i) => (
          <p key={i}>{para}</p>
        ))}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <PerspectiveCard speaker={data.speakerA} duo="A" />
        <PerspectiveCard speaker={data.speakerB} duo="B" />
      </div>
    </SectionShell>
  );
}
