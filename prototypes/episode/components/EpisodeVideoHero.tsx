"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Bookmark, BookmarkCheck, Heart, Pause, Play, Star } from "lucide-react";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { Button } from "@/components/ui/atoms/button/Button";
import type { EpisodeData, EpisodeSpeaker, TimelineComment } from "./types";
import { useEpisodePlayer, formatTimestamp } from "./playerContext";

interface EpisodeVideoHeroProps {
  data: EpisodeData;
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return `${n}`;
}

function StatCell({ value, label }: { value: string; label: string }) {
  return (
    <div className="px-4 py-3 text-center sm:px-6 sm:py-4">
      <div className="text-xl font-bold tabular-nums text-gray-900 dark:text-white sm:text-2xl">{value}</div>
      <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-gray-500 sm:text-xs">{label}</div>
    </div>
  );
}

/** Ringed avatar for the player — gold for the guest, purple (podcast hue) for the host. */
function PlayerAvatar({ speaker, ring }: { speaker: EpisodeSpeaker; ring: "gold" | "purple" }) {
  const ringClass =
    ring === "gold"
      ? "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3"
      : "bg-gradient-to-br from-[#a78bfa] via-[#7c3aed] to-[#6d28d9]";
  return (
    <div className="flex flex-col items-center">
      <div className={`h-16 w-16 rounded-full p-[2px] sm:h-20 sm:w-20 ${ringClass}`}>
        <div className="h-full w-full rounded-full bg-neutral-950 p-[2px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={speaker.image} alt={speaker.name} className="h-full w-full rounded-full object-cover" />
        </div>
      </div>
      <div className="mt-2 text-xs font-semibold text-white">{speaker.name}</div>
      <div className="text-[10px] text-white/60">{speaker.roleLabel}</div>
    </div>
  );
}

/** Read-only or interactive star row. */
function Stars({ value, size = 14, onRate }: { value: number; size?: number; onRate?: (v: number) => void }) {
  const [hover, setHover] = React.useState(0);
  return (
    <div className="inline-flex items-center" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => {
        const active = (hover || value) >= i - 0.25;
        const half = !hover && value >= i - 0.75 && value < i - 0.25;
        return (
          <button
            key={i}
            type={onRate ? "button" : undefined}
            disabled={!onRate}
            onMouseEnter={() => onRate && setHover(i)}
            onClick={() => onRate?.(i)}
            className={onRate ? "cursor-pointer p-0.5" : "p-0"}
            aria-label={onRate ? `Rate ${i} stars` : undefined}
          >
            <Star
              style={{ width: size, height: size }}
              className={active ? "fill-dld-gold2 text-dld-gold2" : half ? "fill-dld-gold2/50 text-dld-gold2" : "fill-transparent text-gray-400 dark:text-gray-600"}
            />
          </button>
        );
      })}
    </div>
  );
}

/** SoundCloud-style fan timeline: waveform + comment-avatar markers + scrubber. */
function FanTimeline({ data }: { data: EpisodeData }) {
  const { currentSeconds, seek } = useEpisodePlayer();
  const pct = Math.min(100, (currentSeconds / data.durationSeconds) * 100);
  const onScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    seek(Math.round(((e.clientX - rect.left) / rect.width) * data.durationSeconds));
  };
  return (
    <div className="bg-neutral-950 px-4 pb-4 pt-3">
      {/* waveform + pinned fan comments */}
      <div className="relative">
        <div className="flex h-12 items-center gap-[2px]" onClick={onScrub} role="presentation">
          {data.heatmap.map((v, i) => {
            const played = (i / data.heatmap.length) * 100 <= pct;
            const h = Math.max(12, v * 100);
            return (
              <div key={i} className="flex h-full flex-1 cursor-pointer items-center">
                <div className={`w-full rounded-full ${played ? "bg-dld-violet/85" : "bg-white/15"}`} style={{ height: `${h}%` }} />
              </div>
            );
          })}
        </div>
        {/* fan comment markers */}
        {data.timelineComments.map((c) => (
          <TimelineMarker key={c.id} comment={c} durationSeconds={data.durationSeconds} onSeek={seek} />
        ))}
      </div>

      {/* scrub line */}
      <div className="group relative mt-2 h-1.5 cursor-pointer rounded-full bg-white/12" onClick={onScrub}>
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-dld-violet to-purple-400" style={{ width: `${pct}%` }} />
        {data.keyMoments.map((m) => (
          <span key={m.id} className="absolute top-1/2 h-2.5 w-[2px] -translate-y-1/2 rounded bg-white/40" style={{ left: `${(m.seconds / data.durationSeconds) * 100}%` }} title={m.title} />
        ))}
        <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dld-violet bg-white shadow" style={{ left: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-white/50">
        <span>{formatTimestamp(currentSeconds)}</span>
        <span className="inline-flex items-center gap-1 text-dld-gold2/70">
          <Heart className="h-3 w-3" /> {data.timelineComments.length} fan reactions on the timeline
        </span>
        <span>{data.durationLabel}</span>
      </div>
    </div>
  );
}

function TimelineMarker({ comment, durationSeconds, onSeek }: { comment: TimelineComment; durationSeconds: number; onSeek: (s: number) => void }) {
  const left = `${(comment.seconds / durationSeconds) * 100}%`;
  return (
    <button
      type="button"
      onClick={() => onSeek(comment.seconds)}
      className="group/marker absolute -bottom-1 z-10 -translate-x-1/2"
      style={{ left }}
      aria-label={`Fan reaction at ${formatTimestamp(comment.seconds)}`}
    >
      <span className="block h-5 w-5 overflow-hidden rounded-full border border-white/70 bg-neutral-800 shadow ring-2 ring-neutral-950">
        {comment.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={comment.avatar} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[8px] font-bold text-white">{comment.initials}</span>
        )}
      </span>
      {/* tooltip */}
      <span className="pointer-events-none invisible absolute bottom-7 left-1/2 z-20 w-44 -translate-x-1/2 opacity-0 transition group-hover/marker:visible group-hover/marker:opacity-100">
        <span className="block rounded-lg bg-white px-2.5 py-1.5 text-left text-[11px] leading-snug text-gray-800 shadow-xl dark:bg-neutral-800 dark:text-gray-100">
          <span className="font-mono text-[9px] text-dld-violet">{formatTimestamp(comment.seconds)}</span>
          <br />
          {comment.text}
        </span>
      </span>
    </button>
  );
}

export function EpisodeVideoHero({ data }: EpisodeVideoHeroProps) {
  const { playing, seek, togglePlay } = useEpisodePlayer();
  const [host, guest] = data.speakers;
  const [saved, setSaved] = React.useState(false);
  const [faved, setFaved] = React.useState(false);
  const [yourRating, setYourRating] = React.useState(0);

  return (
    <section id="episode-hero" className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent" />
      <div className="relative mx-auto max-w-[1440px] px-4 pb-4 pt-6 sm:px-6 md:px-10 md:pt-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
          {/* PLAYER (left) */}
          <div className="lg:w-[58%]">
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-neutral-950 shadow-lg shadow-dld-violet/10 dark:border-dld-white/10">
              <div className="relative aspect-video w-full">
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(circle at 26% 32%, rgba(130,107,255,0.28), transparent 55%), radial-gradient(circle at 78% 28%, rgba(124,58,237,0.22), transparent 55%), linear-gradient(135deg,#0b0b12,#14141f)",
                  }}
                />
                {/* guest (gold) — blinker play/pause — host (purple) */}
                <div className="absolute inset-0 flex items-center justify-center gap-4 sm:gap-8">
                  <PlayerAvatar speaker={guest} ring="gold" />
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={playing ? "Pause episode" : "Play episode"}
                    className="group relative flex h-16 w-16 items-center justify-center"
                  >
                    {playing ? (
                      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-gray-900 shadow-2xl transition group-hover:scale-105">
                        <Pause className="h-6 w-6" />
                      </span>
                    ) : (
                      <>
                        <BlinkerArrow size="lg" duration={3000} />
                        <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-gray-900 shadow-2xl transition group-hover:scale-105">
                          <Play className="ml-0.5 h-5 w-5" />
                        </span>
                      </>
                    )}
                  </button>
                  <PlayerAvatar speaker={host} ring="purple" />
                </div>
              </div>
              <FanTimeline data={data} />
            </div>
          </div>

          {/* INFO (right) */}
          <div className="min-w-0 flex-1">
            <span className="rounded-md bg-gray-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white dark:bg-white dark:text-neutral-900">
              Ep {data.episodeNumber}
            </span>
            <h1 className="font-author mt-3 text-3xl font-bold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-4xl">
              {data.title}
            </h1>
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">{data.description}</p>

            {/* canonical pairing: guest → blinker → podcast */}
            <div className="mt-5 flex items-center gap-3">
              <Link href={guest.href ?? "#"} className="flex items-center gap-2 transition hover:opacity-90">
                <GoldRingAvatar name={guest.name} imageUrl={guest.image} size="md" />
                <div className="leading-tight">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">{guest.name}</div>
                  <div className="text-[10px] text-gray-500">{guest.roleLabel}</div>
                </div>
              </Link>
              <BlinkerArrow size="md" duration={4000} />
              <Link href={`/podcasts/${data.podcast.slug}`} className="flex items-center gap-2 transition hover:opacity-90">
                <div className="h-10 w-10">
                  <PodcastGradientBorder>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={data.podcast.image} alt={data.podcast.name} className="h-full w-full rounded-[8px] object-cover" />
                  </PodcastGradientBorder>
                </div>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-gray-900 dark:text-white">{data.podcast.name}</div>
                  <div className="text-[10px] text-gray-500">{data.publishedLabel}</div>
                </div>
              </Link>
            </div>

            {/* how fans shaped it: votes / questions / topics */}
            <div className="mt-5 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:backdrop-blur-sm">
              <div className="grid grid-cols-3 divide-x divide-gray-100 dark:divide-dld-white/5">
                <StatCell value={compact(data.shapedBy.votesCount)} label="Votes to nominate" />
                <StatCell value={compact(data.shapedBy.questionsSubmitted)} label="Questions asked" />
                <StatCell value={`${data.shapedBy.topicsCount}`} label="Topics voted up" />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-gray-500">
              {compact(data.reactions.plays)} plays · {compact(data.reactions.fanReactions)} reactions · {data.reactions.wouldRecommendPct}% would recommend
            </p>

            {/* rating */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-gray-200 bg-white px-4 py-3 dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
              <div className="flex items-center gap-2">
                <span className="font-author text-2xl font-extrabold text-gray-900 dark:text-white">{data.rating.average.toFixed(1)}</span>
                <div>
                  <Stars value={data.rating.average} />
                  <div className="text-[10px] text-gray-500">{compact(data.rating.count)} fan ratings</div>
                </div>
              </div>
              <div className="h-8 w-px bg-gray-200 dark:bg-dld-white/10" />
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{yourRating ? "Your rating" : "Rate it"}</div>
                <Stars value={yourRating} size={18} onRate={setYourRating} />
              </div>
            </div>

            {/* CTAs */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={() => seek(data.personalAsk.seconds)}>
                <Play className="h-4 w-4" />
                Play episode
              </Button>
              <button
                type="button"
                onClick={() => setSaved((v) => !v)}
                aria-pressed={saved}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                  saved
                    ? "border-dld-violet/50 bg-dld-violet/10 text-dld-violet"
                    : "border-gray-200 text-gray-700 hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-200"
                }`}
              >
                {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                {saved ? "Saved" : "Watchlist"}
              </button>
              <button
                type="button"
                onClick={() => setFaved((v) => !v)}
                aria-pressed={faved}
                aria-label="Favorite"
                className={`inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border transition ${
                  faved
                    ? "border-rose-400/50 bg-rose-500/10 text-rose-500"
                    : "border-gray-200 text-gray-500 hover:border-rose-400/50 hover:text-rose-500 dark:border-dld-white/10"
                }`}
              >
                <Heart className={`h-4 w-4 ${faved ? "fill-current" : ""}`} />
              </button>
              <Link
                href={data.shapedBy.campaignHref}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 transition hover:text-dld-violet"
              >
                See the nomination
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="mt-2 text-[11px] text-gray-500">
              {data.shapedBy.fansCount.toLocaleString()} fans nominated {guest.name.split(" ")[0]}, voted up the topics, and wrote the questions.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
