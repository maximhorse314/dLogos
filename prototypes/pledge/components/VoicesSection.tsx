"use client";

import React from "react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { SectionShell } from "./SectionShell";
import type { Voice } from "./types";

interface VoicesSectionProps {
  voices: Voice[];
}

/**
 * "What People Are Saying" — the live page's community-voice section, kept
 * exactly as it is on the real page. Not a money surface: this is where the
 * page stays a nomination page rather than becoming a pledge page.
 */
export function VoicesSection({ voices }: VoicesSectionProps) {
  return (
    <SectionShell id="voices" title="What People Are Saying">
      <div className="grid gap-4 sm:grid-cols-3">
        {voices.map((voice) => (
          <figure
            key={voice.id}
            className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]"
          >
            <blockquote className="font-dm-sans text-sm leading-relaxed text-gray-700 dark:text-gray-300">
              &ldquo;{voice.text}&rdquo;
            </blockquote>
            <figcaption className="mt-4 flex items-center gap-2.5">
              <HexagonVoterAvatar alt={voice.name} initials={voice.initials} size="xs" />
              <span className="font-dm-sans text-sm font-semibold text-gray-900 dark:text-white">{voice.name}</span>
              <span className="font-dm-sans text-xs text-gray-400 dark:text-gray-500">{voice.when}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </SectionShell>
  );
}
