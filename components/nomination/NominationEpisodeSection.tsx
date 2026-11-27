"use client";

import { PodcastImage } from "@/components/ui/PodcastImage";
import NextLink from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { NominationData } from "./nom-types";
import { profileUrl } from "@/lib/seo/profileUrl";
import { NomineeAvatar } from "./NomineeAvatar";

interface Props {
  nominationData: NominationData;
}

/**
 * Guest + podcast cards for "The Case for This Conversation" section. Renders
 * the cards only (no section/header) so it can be embedded inside Context.
 * Blurbs come from the speaker's bio and the podcast description, with generic
 * fallbacks so every nomination page renders a complete pair of cards.
 */
export function NominationEpisodeCards({ nominationData }: Props) {
  const { speaker, podcast } = nominationData;

  const speakerBlurb =
    speaker.bio?.trim() ||
    `Nominated by the dLogos community for a long-form conversation on ${podcast.name}.`;
  const podcastBlurb =
    podcast.description?.trim() ||
    (podcast.host
      ? `Long-form conversations hosted by ${podcast.host}.`
      : `Long-form, in-depth conversations on ${podcast.name}.`);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* Guest — gold ring */}
      <NextLink
        href={profileUrl(speaker.slug || speaker.handle)}
        className="group relative flex items-start gap-4 rounded-2xl border border-[#342249]/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] p-4 hover:border-dld-gold2/60 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(37,22,51,0.10)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all duration-200"
      >
        <div className="relative w-20 h-20 flex-shrink-0">
          <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
            <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[3px] overflow-hidden">
              <NomineeAvatar src={speaker.image} name={speaker.name} initialsClassName="text-lg" sizes="80px" />
            </div>
          </div>
        </div>
        <div className="min-w-0 pr-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk">
            Guest
          </div>
          <div className="font-author text-lg font-bold text-gray-900 dark:text-white truncate">
            {speaker.name}
          </div>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300 line-clamp-3">
            {speakerBlurb}
          </p>
        </div>
        <ArrowUpRight className="absolute top-3 right-3 w-4 h-4 text-gray-400 group-hover:text-dld-goldInk transition-colors" />
      </NextLink>

      {/* Podcast — purple ring */}
      <NextLink
        href={`/podcasts/${podcast.slug}`}
        className="group relative flex items-start gap-4 rounded-2xl border border-[#342249]/10 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] p-4 hover:border-dld-violet/60 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(37,22,51,0.10)] dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.45)] transition-all duration-200"
      >
        <div className="relative w-20 h-20 flex-shrink-0">
          <div
            className="absolute inset-0 rounded-2xl p-[2px]"
            style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
          >
            <div className="w-full h-full rounded-xl bg-white dark:bg-[#0e0b16] p-[3px]">
              <PodcastImage
                src={podcast.image}
                alt={podcast.name}
                width={120}
                height={120}
                className="w-full h-full object-cover rounded-lg"
              />
            </div>
          </div>
        </div>
        <div className="min-w-0 pr-5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-dld-violet">
            Podcast
          </div>
          <div className="font-author text-lg font-bold text-gray-900 dark:text-white truncate">
            {podcast.name}
          </div>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300 line-clamp-3">
            {podcastBlurb}
          </p>
        </div>
        <ArrowUpRight className="absolute top-3 right-3 w-4 h-4 text-gray-400 group-hover:text-dld-violet transition-colors" />
      </NextLink>
    </div>
  );
}
