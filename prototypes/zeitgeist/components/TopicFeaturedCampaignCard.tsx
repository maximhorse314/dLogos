"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import type { TopicData } from "./types";

interface TopicFeaturedCampaignCardProps {
  data: TopicData;
}

/**
 * Static featured-campaign card (speaker → podcast pairing) for the topic page.
 * Visually mirrors the production `SaylorHeroCard` — gold-ring speaker → blinker
 * arrow → purple-ring podcast — but is fully hardcoded from `data.featuredCampaign`
 * (no live API). Renders nothing on topics without a featured campaign.
 */
export function TopicFeaturedCampaignCard({ data }: TopicFeaturedCampaignCardProps) {
  const campaign = data.featuredCampaign;

  // Track image-load failures so a stale/broken src falls through to initials
  // instead of leaking the browser's broken-image icon (matches SaylorHeroCard).
  const [speakerBroken, setSpeakerBroken] = useState(false);
  const [podBroken, setPodBroken] = useState(false);
  useEffect(() => {
    setSpeakerBroken(false);
    setPodBroken(false);
  }, [campaign?.speakerImage, campaign?.podcastImage]);

  if (!campaign) return null;

  const showSpeaker = !speakerBroken;
  const showPod = !podBroken;

  return (
    <section className="border-b border-neutral-200 px-6 py-8 dark:border-neutral-900">
      <div className="mb-4 text-center">
        <div className="font-mono text-[10px] font-bold uppercase tracking-[1.5px] text-dld-gold2">
          {campaign.eyebrow ?? "Featured campaign"}
        </div>
      </div>

      <Link
        href={campaign.href}
        className="group block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#090909]"
      >
        <div className="relative overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition-all duration-300 hover:border-dld-violet/25 hover:shadow-md dark:border-dld-white/10 dark:bg-dld-white/[0.02] dark:shadow-none dark:backdrop-blur-sm dark:hover:shadow-none">
          {/* Gold racing line — "live competition" signal */}
          <div className="h-px animate-pulse bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent" />

          <div className="px-6 py-7 sm:px-8 sm:py-9">
            <div className="flex flex-col items-center gap-7 md:flex-row md:items-start md:gap-10">
              {/* LEFT — speaker → podcast pairing */}
              <div className="flex flex-shrink-0 items-center gap-3 sm:gap-4">
                {/* Speaker — gold ring */}
                <div className="flex-shrink-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md shadow-dld-gold2/15 transition-shadow duration-300 group-hover:shadow-lg group-hover:shadow-dld-gold2/25">
                  <div className="h-[96px] w-[96px] overflow-hidden rounded-full bg-white p-[2px] dark:bg-neutral-950 sm:h-[112px] sm:w-[112px]">
                    {showSpeaker ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={campaign.speakerImage}
                        alt={campaign.speakerName}
                        onError={() => setSpeakerBroken(true)}
                        className="h-full w-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20">
                        <span className="text-2xl font-bold text-dld-gold2">{campaign.speakerInitials}</span>
                      </div>
                    )}
                  </div>
                </div>

                <BlinkerArrow size="md" duration={4000} />

                {/* Podcast — purple ring */}
                <div
                  className="flex-shrink-0 rounded-2xl p-[2px] shadow-md shadow-dld-violet/15 transition-shadow duration-300 group-hover:shadow-lg group-hover:shadow-dld-violet/25"
                  style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                >
                  <div className="h-[96px] w-[96px] overflow-hidden rounded-[14px] bg-white p-[2px] dark:bg-[#090909] sm:h-[112px] sm:w-[112px]">
                    {showPod ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={campaign.podcastImage}
                        alt={campaign.podcastName}
                        onError={() => setPodBroken(true)}
                        className="h-full w-full rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center rounded-xl bg-gradient-to-br from-dld-violet/20 to-dld-violet/5">
                        <span className="text-2xl font-bold text-dld-violet">{campaign.podcastInitials}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* RIGHT — title, caption, stats, CTA */}
              <div className="min-w-0 flex-1 text-center md:text-left">
                <h2 className="font-author text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                  <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
                    {campaign.speakerName}
                  </span>{" "}
                  <span className="font-normal text-gray-500">on</span>{" "}
                  <span
                    className="bg-clip-text text-transparent"
                    style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
                  >
                    {campaign.podcastName}
                  </span>
                </h2>

                <p className="mx-auto mt-2 max-w-2xl font-dm-sans text-sm leading-relaxed text-gray-500 dark:text-gray-400 sm:text-[15px] md:mx-0">
                  {campaign.caption}
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-4 md:justify-start">
                  <div className="inline-flex items-center gap-2 rounded-full border border-dld-gold2/30 bg-gradient-to-br from-dld-gold1/15 via-dld-gold2/10 to-dld-gold3/15 px-3 py-1.5">
                    <Trophy className="h-3.5 w-3.5 text-dld-gold2" />
                    <span className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">
                      {campaign.votesCount.toLocaleString()}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {campaign.votesCount === 1 ? "vote" : "votes"}
                    </span>
                  </div>
                </div>

                <div className="mt-5">
                  <span className="inline-flex items-center rounded-lg bg-dld-violet px-5 py-2.5 font-author text-sm font-medium text-white transition-all duration-200 group-hover:shadow-md group-hover:shadow-dld-violet/20 group-active:scale-95">
                    {campaign.ctaLabel ?? "View nomination"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Link>
    </section>
  );
}
