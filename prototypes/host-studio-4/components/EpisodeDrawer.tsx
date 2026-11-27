"use client";

import React from "react";
import { Check, ExternalLink, Eye, EyeOff, Link2, Lock, Pin, Play, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { copyText } from "./copyText";
import { SidePanel } from "./SidePanel";
import { buildShowNotesText } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface EpisodeDrawerProps {
  studio: StudioState;
}

/** Section heading, same shape as the guest panel's. */
function SectionHead({ children }: { children: React.ReactNode }) {
  return <h4 className="font-author text-base font-semibold text-gray-900 dark:text-white">{children}</h4>;
}

/**
 * The episode side panel: the shared SidePanel shell, filled with an episode.
 *
 * Transcribe and Feature on page are the two actions worth a click from the
 * board, so they sit as buttons directly under the header rather than behind
 * the row's overflow menu. The breakdown (takeaways, chapters, export) only
 * exists once a transcript does, so it is gated on that; an untranscribed
 * episode gets an honest prompt in its place instead of an empty section.
 */
export function EpisodeDrawer({ studio }: EpisodeDrawerProps) {
  const episode = studio.episodes.find((e) => e.id === studio.openEpisodeId) ?? null;
  if (!episode) return null;

  const pinned = studio.pinnedEpisodeId === episode.id;
  const running = studio.transcribingId === episode.id;
  const showUrl = `https://dlogos.xyz/podcasts/${studio.data.podcast.slug}`;
  const clips = studio.data.clips.filter((c) => c.episodeId === episode.id);

  return (
    <SidePanel
      name="episode-panel"
      id={episode.id}
      label={episode.title}
      kicker="Episode"
      onClose={() => studio.openEpisode(null)}
    >
      {/* 1 — artwork + title + meta */}
      <div>
        <div className="flex flex-wrap items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim. */}
          <img
            src={imageUrlOr(episode.artworkUrl, "")}
            alt=""
            className="h-16 w-16 flex-shrink-0 rounded-lg object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {pinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-semibold text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                  <Pin className="h-3 w-3" /> Pinned
                </span>
              )}
              {episode.featured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#947845]/10 px-2 py-0.5 text-[11px] font-semibold text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]">
                  <Star className="h-3 w-3" fill="currentColor" /> Featured
                </span>
              )}
              {episode.hidden && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-white/10 dark:text-gray-400">
                  <EyeOff className="h-3 w-3" /> Hidden
                </span>
              )}
            </div>
            <h3 className="font-author mt-1 text-lg font-semibold leading-snug text-gray-900 dark:text-white">
              {episode.title}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {episode.dateLabel} · {episode.duration}
              {episode.guestName && (
                <>
                  {" · "}
                  {episode.guestProfileUrl ? (
                    <a
                      href={episode.guestProfileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-dld-violet hover:underline"
                    >
                      {episode.guestName} ↗
                    </a>
                  ) : (
                    episode.guestName
                  )}
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* 2 — the two actions worth a click */}
      <div className="flex flex-wrap gap-2">
        {episode.transcribed ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5" /> Transcribed
          </span>
        ) : running ? (
          <div className="inline-flex items-center gap-2 rounded-lg border border-dld-violet/30 px-3.5 py-2 text-sm font-medium text-dld-violet dark:text-violet-300">
            <span
              aria-hidden
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
            Transcribing…
          </div>
        ) : (
          <Button size="sm" data-panel-transcribe onClick={() => studio.generateTranscription(episode.id)}>
            Transcribe
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          data-panel-feature
          onClick={() => studio.toggleEpisodeFeatured(episode.id)}
        >
          <Star className="mr-1.5 h-3.5 w-3.5" fill={episode.featured ? "currentColor" : "none"} />
          {episode.featured ? "Unfeature" : "Feature on page"}
        </Button>
      </div>

      {/* 3 — the breakdown, once there is a transcript to have one */}
      <section>
        <SectionHead>Episode details</SectionHead>
        {episode.transcribed ? (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span
                data-panel-breakdown-chip
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
              >
                <Check className="h-3 w-3" />
                {episode.takeaways} takeaways · {episode.chapters} chapters
              </span>
              <button
                type="button"
                onClick={() =>
                  toast("Prototype: breakdown view not mocked", {
                    description: "In the real product this opens the episode's AI breakdown page.",
                  })
                }
                className="text-xs font-medium text-dld-violet hover:underline"
              >
                View breakdown →
              </button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              data-panel-export
              onClick={() =>
                void copyText(buildShowNotesText(episode), "Show notes copied", "Paste them straight into your episode description.")
              }
            >
              Export show notes
            </Button>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-dashed border-gray-300 p-5 dark:border-white/15">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No transcript yet. Generate one to unlock takeaways, chapters and a shareable breakdown page.
            </p>
          </div>
        )}
      </section>

      {/* 4 — clips found in this episode */}
      <section data-panel-clips>
        <SectionHead>Clips from this episode</SectionHead>
        {clips.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">No clips found in this episode yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {clips.map((c) =>
              c.premium ? (
                <div
                  key={c.id}
                  data-panel-clip-locked={c.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
                >
                  <div aria-hidden className="pointer-events-none select-none blur-[5px]">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                        {c.kind}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                        {c.timestamp} · {c.duration}
                      </span>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-gray-700 dark:text-gray-200">{c.moment}</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-3 dark:border-white/5">
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      1 moment found. Clip detection is a premium tool.
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-panel-clip-unlock={c.id}
                      onClick={() =>
                        toast.success("Premium requested", {
                          description: "Prototype: your dLogos contact picks this up. Nothing is charged.",
                        })
                      }
                    >
                      <Lock className="mr-1.5 h-3.5 w-3.5" /> Unlock
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  key={c.id}
                  data-panel-clip={c.id}
                  className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-dld-violet/10 px-2 py-0.5 text-[11px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
                      {c.kind}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                      {c.timestamp} · {c.duration}
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] leading-relaxed text-gray-800 dark:text-gray-100">{c.moment}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      data-panel-clip-play={c.id}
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
                      onClick={() =>
                        toast.success("Clip queued for your channel", { description: "Prototype: nothing is published." })
                      }
                    >
                      Put it on your channel
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>
        )}
        <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
          Each moment is described, not quoted: no words are put in a guest&rsquo;s mouth. Illustrative.
        </p>
      </section>

      {/* 5 — secondary, page-facing controls */}
      <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-5 dark:border-white/5">
        <button
          type="button"
          data-panel-pin
          onClick={() => studio.pinEpisode(episode.id)}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          <Pin className="h-3.5 w-3.5" /> {pinned ? "Unpin" : "Pin to top"}
        </button>
        <button
          type="button"
          data-panel-hide
          onClick={() => studio.toggleEpisodeHidden(episode.id)}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          {episode.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {episode.hidden ? "Unhide" : "Hide from page"}
        </button>
        <button
          type="button"
          data-panel-copy
          onClick={() => void copyText(episode.listenUrl, "Episode link copied")}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          <Link2 className="h-3.5 w-3.5" /> Copy link
        </button>
        <a
          href={showUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" /> View public page ↗
        </a>
      </div>

      <p className="text-xs text-gray-400 dark:text-gray-500">
        Episodes are real, pulled from this show&rsquo;s feed. Transcript, feature and pin states are prototype
        state only. Nothing is written anywhere.
      </p>
    </SidePanel>
  );
}
