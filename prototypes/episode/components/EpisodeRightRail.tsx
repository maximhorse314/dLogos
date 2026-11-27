"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, Play, Plus, Share2, Sparkles, Twitter } from "lucide-react";
import { GlassCard, GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Button } from "@/components/ui/atoms/button/Button";
import { SponsorWordmark } from "@/prototypes/sponsored-nomination/components";
import type { EpisodeData } from "./types";
import { useEpisodePlayer } from "./playerContext";

function scrollToId(id: string) {
  const scroller =
    (document.querySelector("main.h-screen.overflow-y-auto") as HTMLElement | null) ||
    (document.scrollingElement as HTMLElement);
  const el = document.getElementById(id);
  if (!el || !scroller) return;
  const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 140;
  scroller.scrollTo({ top, behavior: "smooth" });
}

/** Premium "you" card: gold-accented, the emotional payoff + jump-to-moment. */
export function PersonalQuestionCard({ data }: { data: EpisodeData }) {
  const { seek } = useEpisodePlayer();
  const p = data.personalAsk;
  return (
    <GlassCard hover={false} className="overflow-hidden p-0">
      <div className="h-1 w-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
      <div className="p-5">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-dld-gold2/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-dld-gold2">
          <Sparkles className="h-3 w-3" />
          Welcome back, {p.fanName}
        </div>
        <h3 className="font-author mt-3 text-xl font-bold leading-tight text-gray-900 dark:text-white">Your question made it in.</h3>
        <blockquote className="mt-2 border-l-2 border-dld-gold2 pl-3 text-sm italic text-gray-700 dark:text-gray-300">
          &ldquo;{p.question}&rdquo;
        </blockquote>
        <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <BadgeCheck className="h-4 w-4" />
          Answered at {p.timestamp}
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <Button variant="primary" size="sm" className="w-full" onClick={() => seek(p.seconds)}>
            <Play className="h-3.5 w-3.5" />
            Jump to your moment
          </Button>
          <button
            type="button"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share your card
          </button>
        </div>
      </div>
    </GlassCard>
  );
}

/** Asks-delivered meter. Links to the full scorecard. */
export function AsksMeterCard({ data }: { data: EpisodeData }) {
  const addressed = data.fanAsks.filter((a) => a.status === "addressed").length;
  const total = data.fanAsks.length;
  const pct = Math.round((addressed / total) * 100);
  return (
    <GlassCard hover={false} className="p-5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">The campaign, delivered</div>
      <div className="mt-2 flex items-end gap-3">
        <span className="font-author text-4xl font-extrabold leading-none text-emerald-600 dark:text-emerald-400">{pct}%</span>
        <span className="pb-1 text-xs text-gray-500">
          {addressed} of {total}
          <br />asks addressed
        </span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dld-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500" style={{ width: `${pct}%` }} />
      </div>
      <button
        type="button"
        onClick={() => scrollToId("asks")}
        className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300"
      >
        See every ask
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </GlassCard>
  );
}

/** Made possible by: sponsor chips. */
export function SponsorsCard({ data }: { data: EpisodeData }) {
  return (
    <GlassCard hover={false} className="p-5">
      <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-dld-gold2">
        <Sparkles className="h-3 w-3" />
        Made possible by
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {data.sponsors.map((s) => (
          <SponsorWordmark key={s.id} sponsor={s} size="sm" />
        ))}
      </div>
    </GlassCard>
  );
}

/** Compact share card: mini pairing preview + actions. */
export function ShareRailCard({ data }: { data: EpisodeData }) {
  const guest = data.speakers[1] ?? data.speakers[0];
  return (
    <GlassCard hover={false} className="p-5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">Share this episode</div>
      <div className="relative mt-3 overflow-hidden rounded-xl bg-neutral-950 p-4">
        <div
          className="absolute inset-0"
          style={{ background: "radial-gradient(circle at 80% 12%, rgba(130,107,255,0.25), transparent 55%), linear-gradient(135deg,#0b0b12,#15151f)" }}
        />
        <div className="relative flex items-center justify-center gap-3">
          <GoldRingAvatar name={guest.name} imageUrl={guest.image} size="md" />
          <BlinkerArrow size="sm" duration={4000} />
          <div className="h-10 w-10">
            <PodcastGradientBorder>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={data.podcast.image} alt={data.podcast.name} className="h-full w-full rounded-[8px] object-cover" />
            </PodcastGradientBorder>
          </div>
        </div>
        <p className="relative mt-3 text-center text-[10px] font-semibold leading-tight text-white">
          {guest.name} on {data.podcast.name} · Ep {data.episodeNumber}
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300">
          <Twitter className="h-3.5 w-3.5" />
          Post
        </button>
        <button type="button" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-600 transition hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-300">
          <Share2 className="h-3.5 w-3.5" />
          Copy link
        </button>
      </div>
    </GlassCard>
  );
}

/** Fund-the-follow-up quick CTA: top suggested guest. */
export function FollowUpCtaCard({ data }: { data: EpisodeData }) {
  const fu = data.followUps[0];
  if (!fu) return null;
  return (
    <GlassCard hover={false} className="p-5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gray-500">What&apos;s next</div>
      <div className="mt-3 flex items-center gap-3">
        <GoldRingAvatar name={fu.guest} imageUrl={fu.image} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-gray-900 dark:text-white">{fu.guest}</div>
          <div className="truncate text-[11px] text-gray-500">{fu.interestedCount.toLocaleString()} want this</div>
        </div>
      </div>
      <p className="mt-2.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">{fu.pitch}</p>
      <Button variant="primary" size="sm" className="mt-3 w-full">
        <Plus className="h-3.5 w-3.5" />
        Nominate {fu.guest.split(" ")[0]}
      </Button>
      <button
        type="button"
        onClick={() => scrollToId("followups")}
        className="mt-2 inline-flex w-full items-center justify-center gap-1 text-[11px] font-medium text-gray-500 transition hover:text-dld-violet"
      >
        See all follow-ups
        <ArrowUpRight className="h-3 w-3" />
      </button>
    </GlassCard>
  );
}

/** Desktop sticky rail composing all cards. */
export function EpisodeRightRail({ data }: { data: EpisodeData }) {
  return (
    <aside className="hidden lg:block">
      <div
        className="sticky space-y-6 overflow-y-auto pb-24 pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ top: "calc(47px + 2rem)", maxHeight: "calc(100vh - 47px - 2rem)" }}
      >
        <PersonalQuestionCard data={data} />
        <AsksMeterCard data={data} />
        <FollowUpCtaCard data={data} />
        <SponsorsCard data={data} />
        <ShareRailCard data={data} />
      </div>
    </aside>
  );
}
