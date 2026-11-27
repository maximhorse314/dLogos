"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { ConversationData, ConversationVoice } from "./types";
import { SectionShell } from "./SectionShell";

interface VoicesSectionProps {
  data: ConversationData;
}

function XGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function VoiceCard({ voice }: { voice: ConversationVoice }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <HexagonVoterAvatar
          src={voice.avatar ?? null}
          alt={voice.name}
          initials={voice.initials}
          size="sm"
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-gray-900 dark:text-white">
            {voice.name}
          </div>
          <div className="truncate text-xs text-gray-500">
            {voice.handle} · {voice.whenLabel}
          </div>
        </div>
        <XGlyph className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-gray-600" />
      </div>
      <p className="font-dm-sans mt-3 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
        {voice.text}
      </p>
    </div>
  );
}

export function VoicesSection({ data }: VoicesSectionProps) {
  if (data.voices.length === 0) return null;
  return (
    <SectionShell
      id="voices"
      kicker="Voices"
      title="What People Are Saying"
      subtitle="From the feeds of the people voting for this conversation."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {data.voices.map((v) => (
          <VoiceCard key={v.id} voice={v} />
        ))}
      </div>
    </SectionShell>
  );
}
