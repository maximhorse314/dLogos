"use client";

import React from "react";
import { Mic } from "lucide-react";
import { GoldRingAvatar } from "@/components/v3";
import { Card, CardContent } from "@/components/ui/card";
import type { TopicData, TopicSpeakerInConvo } from "./types";

interface TopicSpeakersInConvoSectionProps {
  data: TopicData;
}

function SpeakerInConvoCard({ speaker }: { speaker: TopicSpeakerInConvo }) {
  return (
    <Card className="w-[270px] flex-shrink-0 border border-gray-200 transition hover:border-dld-gold2/50 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:hover:shadow-none">
      <CardContent className="flex h-full flex-col items-center p-4 text-center">
        <GoldRingAvatar name={speaker.name} imageUrl={speaker.image} size="xl" />
        <h3 className="mt-3 text-sm font-bold text-neutral-900 dark:text-white">{speaker.name}</h3>
        <div className="text-[11px] text-neutral-500">{speaker.handle}</div>
        {speaker.tagline && (
          <p className="mt-2 line-clamp-2 text-xs leading-snug text-neutral-600 dark:text-neutral-400">
            {speaker.tagline}
          </p>
        )}
        <div className="mt-3 flex w-full items-center justify-between rounded-md border border-amber-300/60 bg-amber-50 px-2.5 py-2 text-[11px] dark:border-amber-400/30 dark:bg-amber-400/5">
          <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300">
            <Mic className="h-3 w-3" /> {speaker.recentMentionsCount} recent mentions
          </span>
          <span className="text-neutral-500">{speaker.lastSeenLabel}</span>
        </div>
        {speaker.lastPodcastName && (
          <div className="mt-1.5 truncate text-[10px] text-neutral-500">
            last on <span className="font-medium text-neutral-700 dark:text-neutral-300">{speaker.lastPodcastName}</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function TopicSpeakersInConvoSection({ data }: TopicSpeakersInConvoSectionProps) {
  return (
    <section className="border-b border-neutral-200 px-6 py-10 dark:border-neutral-900">
      <div className="text-xs uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-600">
        In the conversation · Speakers
      </div>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-neutral-900 dark:text-white sm:text-3xl">
        Voices already on the record.
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Speakers who&apos;ve recently weighed in on this topic on a recorded show.
      </p>

      <div className="mt-5 flex gap-4 overflow-x-auto pb-2">
        {data.speakersInConvo.map((s) => (
          <SpeakerInConvoCard key={s.id} speaker={s} />
        ))}
      </div>
    </section>
  );
}
