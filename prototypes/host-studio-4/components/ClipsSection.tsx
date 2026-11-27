"use client";

import React from "react";
import { Lock, Play, Radio } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { formatCount } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface ClipsSectionProps {
  studio: StudioState;
}

const CARD = "rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900";

/**
 * Clips and the fan-facing channel. What the tools COST is deliberately not
 * here and no longer anywhere: the runtime price card was cut, since a price
 * list is not something a host should scroll past to feature an episode.
 *
 * The premium set is BLURRED rather than hidden: a host has to be able to see
 * that something real is behind the lock, and the label says premium preview so
 * the blur never reads as a rendering fault. Clip text describes each moment
 * rather than quoting it, because inventing a sentence and attributing it to a
 * real guest is the one thing this prototype must not do.
 */
export function ClipsSection({ studio }: ClipsSectionProps) {
  const { clips, podcast } = studio.data;
  const episodes = studio.episodes;
  const episode = (id: string) => episodes.find((e) => e.id === id) ?? null;

  const sample = clips.find((c) => !c.premium) ?? null;
  const locked = clips.filter((c) => c.premium);

  const sampleEpisode = sample ? episode(sample.episodeId) : null;

  return (
    <>
      {/* Clips & segments */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Clips and segments</span>
            <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
              The moments worth cutting
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              The moments worth cutting: a question that changed the room, an answer that earned the silence
              after it.
            </p>
          </div>
          <span className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:border-white/10 dark:text-gray-500">
            {formatCount(clips.length)} found
          </span>
        </div>

        {sample && (
          <div data-clip-sample={sample.id} className={CARD}>
            <div className="flex flex-wrap items-start gap-4">
              {sampleEpisode && (
                /* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */
                <img
                  src={imageUrlOr(sampleEpisode.artworkUrl, "")}
                  alt=""
                  className="h-16 w-16 flex-shrink-0 rounded-lg object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                    {sample.kind}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                    {sample.timestamp} · {sample.duration}
                  </span>
                </div>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-800 dark:text-gray-100">
                  {sample.moment}
                </p>
                {sampleEpisode && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{sampleEpisode.title}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    data-clip-play={sample.id}
                    onClick={() =>
                      toast("Prototype: playback not mocked", {
                        description: "In the real studio this plays the segment and offers a vertical cut.",
                      })
                    }
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" /> Play the moment
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-clip-share={sample.id}
                    onClick={() =>
                      toast.success("Clip queued for your channel", {
                        description: "Prototype: nothing is published.",
                      })
                    }
                  >
                    Put it on your channel
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="relative">
          <div className="grid gap-3 sm:grid-cols-2">
            {locked.map((c) => {
              const ep = episode(c.episodeId);
              return (
                <div
                  key={c.id}
                  data-clip-locked={c.id}
                  aria-hidden
                  className="pointer-events-none select-none rounded-xl border border-gray-200 bg-white p-4 blur-[6px] dark:border-white/10 dark:bg-gray-900"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      {c.kind}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                      {c.timestamp} · {c.duration}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-gray-700 dark:text-gray-200">{c.moment}</p>
                  {ep && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{ep.title}</p>}
                </div>
              );
            })}
          </div>

          <div className="absolute inset-0 flex items-center justify-center">
            <div
              data-clip-unlock
              className="max-w-sm rounded-xl border border-gray-200 bg-white/95 p-5 text-center shadow-lg backdrop-blur dark:border-white/10 dark:bg-gray-900/95"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
                Premium preview
              </span>
              <h4 className="font-author mt-2 text-base font-semibold text-gray-900 dark:text-white">
                {formatCount(locked.length)} more moments found in this catalog
              </h4>
              <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                Clip detection across all {formatCount(945)} episodes, with vertical cuts and captions, is a
                premium tool. The blurred cards are real results, held back.
              </p>
              <Button
                size="sm"
                className="mt-3"
                data-clip-unlock-cta
                onClick={() =>
                  toast.success("Premium requested", {
                    description: "Prototype: your dLogos contact picks this up. Nothing is charged.",
                  })
                }
              >
                <Lock className="mr-1.5 h-3.5 w-3.5" /> Unlock clip detection
              </Button>
            </div>
          </div>
        </div>

        <p className="text-xs text-gray-400 dark:text-gray-500">
          Episodes and timestamps are real. Each moment is described, not quoted: no words are put in a guest&rsquo;s
          mouth. Illustrative.
        </p>
      </section>

      {/* Channel: the fan view */}
      <section className="space-y-4">
        <div>
          <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Your channel</span>
          <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
            Where the clips land
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Where the clips land. This is the fan view, shown here so you can see what you are publishing into.
          </p>
        </div>

        <div data-channel-preview className={`${CARD} max-w-md`}>
          <div className="flex items-center gap-3 border-b border-gray-100 pb-3 dark:border-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */}
            <img
              src={imageUrlOr(podcast.imageUrl ?? "", "")}
              alt=""
              className="h-10 w-10 flex-shrink-0 rounded-lg object-cover"
            />
            <div className="min-w-0 flex-1">
              <div className="font-author truncate font-semibold text-gray-900 dark:text-white">
                {podcast.name}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400">
                Official clips · {formatCount(studio.data.totalFans)} fans
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
              <Radio className="h-3 w-3" /> Live
            </span>
          </div>

          <ul className="mt-3 space-y-3">
            {clips.slice(0, 3).map((c) => {
              const ep = episode(c.episodeId);
              return (
                <li key={`ch-${c.id}`} data-channel-clip={c.id} className="flex gap-3">
                  <span className="relative flex h-12 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-gray-100 dark:bg-white/[0.06]">
                    {ep && (
                      /* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */
                      <img
                        src={imageUrlOr(ep.artworkUrl, "")}
                        alt=""
                        className="h-full w-full object-cover opacity-80"
                      />
                    )}
                    <Play aria-hidden className="absolute h-4 w-4 text-white drop-shadow" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-gray-900 dark:text-white">
                      {c.kind}
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                      {c.duration} · {ep ? ep.dateLabel : ""}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="mt-3 border-t border-gray-100 pt-3 text-[11px] text-gray-400 dark:border-white/5 dark:text-gray-500">
            Fan view. Nothing here is editable from this screen.
          </p>
        </div>
      </section>

    </>
  );
}
