"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { SectionShell } from "./SectionShell";
import type { PotPairing } from "./types";

interface CaseSectionProps {
  pairing: PotPairing;
  guestBlurb: string;
  podcastBlurb: string;
  prose: string[];
}

/**
 * "The Case for This Conversation", same anatomy as the live page: the
 * guest/podcast card pair (kicker + name + blurb + ↗) followed by the case
 * prose. Sets up why the pot below it deserves money.
 */
export function CaseSection({ pairing, guestBlurb, podcastBlurb, prose }: CaseSectionProps) {
  return (
    <SectionShell id="context" title="The Case for This Conversation">
      <div className="grid gap-4 sm:grid-cols-2">
        <a
          href={pairing.nominationHref}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative rounded-2xl border border-gray-200 bg-white p-5 transition-colors hover:border-gray-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25"
        >
          <ArrowUpRight className="absolute right-4 top-4 h-4 w-4 text-gray-400 transition-colors group-hover:text-gray-700 dark:group-hover:text-white" />
          <div className="flex items-start gap-4">
            <GoldRingAvatar name={pairing.guestName} imageUrl={imageUrlOr(pairing.guestImageUrl)} size="lg" />
            <div className="min-w-0">
              <div className="font-dm-sans text-[11px] font-bold uppercase tracking-[0.14em] text-dld-violet dark:text-purple-300">
                Guest
              </div>
              <div className="font-author mt-1 text-lg font-bold text-gray-900 dark:text-white">
                {pairing.guestName}
              </div>
              <p className="font-dm-sans mt-1 line-clamp-3 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                {guestBlurb}
              </p>
            </div>
          </div>
        </a>

        <a
          href={"/podcasts/the-joe-rogan-experience-684639a4"}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative rounded-2xl border border-gray-200 bg-white p-5 transition-colors hover:border-gray-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25"
        >
          <ArrowUpRight className="absolute right-4 top-4 h-4 w-4 text-gray-400 transition-colors group-hover:text-gray-700 dark:group-hover:text-white" />
          <div className="flex items-start gap-4">
            <PodcastGradientBorder>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrlOr(pairing.showImageUrl)}
                alt={pairing.showName}
                className="h-[52px] w-[52px] rounded-[8px] object-cover"
              />
            </PodcastGradientBorder>
            <div className="min-w-0">
              <div className="font-dm-sans text-[11px] font-bold uppercase tracking-[0.14em] text-dld-violet dark:text-purple-300">
                Podcast
              </div>
              <div className="font-author mt-1 text-lg font-bold text-gray-900 dark:text-white">
                {pairing.showName}
              </div>
              <p className="font-dm-sans mt-1 line-clamp-3 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                {podcastBlurb}
              </p>
            </div>
          </div>
        </a>
      </div>

      <div className="mt-6 space-y-4">
        {prose.map((paragraph, i) => (
          <p key={i} className="font-dm-sans text-[15px] leading-relaxed text-gray-700 dark:text-gray-300">
            {paragraph}
          </p>
        ))}
      </div>
    </SectionShell>
  );
}
