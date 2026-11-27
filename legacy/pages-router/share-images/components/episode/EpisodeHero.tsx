"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { Sparkles } from "lucide-react";
import { GlassCard, PodcastGradientBorder } from "@/components/v3";
import { EpisodeWaveformPlayer } from "../../../../../components/episode/EpisodeWaveformPlayer";
import { EpisodeSaveButton } from "../../../../../components/episode/EpisodeSaveButton";
import { ShareMomentButton } from "./ShareMomentButton";
import { EpisodeStatsStrip } from "../../../../../components/episode/EpisodeStatsStrip";
import { useEpisodeComments } from "@/hooks/useEpisodeComments";
import { formatMs } from "@/lib/episodes/time";
import { profileUrl } from "@/lib/seo/profileUrl";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { initialsFromName } from "@/utils/utils";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import type { EpisodePageData } from "@/lib/episodes/loadEpisodePage";

/** How many timestamped fan comments to surface on the waveform. */
const MAX_TIMELINE_MARKERS = 30;
/** Description length above which we offer a More/Less toggle. */
const DESCRIPTION_CLAMP = 260;

export function EpisodeHero({ data }: { data: EpisodePageData }) {
  const { episode, podcast, rating, campaignGuest, chapters } = data;
  const [expanded, setExpanded] = useState(false);

  const heroImage = episode.image_url || podcast.image_url;
  const proxiedImage = heroImage ? getProxiedImageUrl(heroImage) : null;

  // Timestamped fan comments become teal markers along the waveform.
  const { comments } = useEpisodeComments(episode.audio_url ? episode.id : null);
  const markers = useMemo(() => {
    const list = comments?.comments ?? [];
    return list
      .filter((c) => c.timestamp_ms !== null)
      .slice(0, MAX_TIMELINE_MARKERS)
      .map((c) => ({
        timestamp_ms: c.timestamp_ms as number,
        label: c.content,
        avatarUrl: c.author.image_url,
        initials: initialsFromName(c.author.name ?? c.author.username),
      }));
  }, [comments]);

  const description = episode.description ?? "";
  const isClamped = description.length > DESCRIPTION_CLAMP;

  return (
    <section
      id="overview"
      className="scroll-mt-28 bg-gradient-to-b from-dld-violet/[0.06] to-transparent dark:from-dld-violet/[0.08]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 pb-8">
        <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] items-start">
          {/* LEFT — artwork + campaign provenance */}
          <div className="flex flex-col gap-3">
            <PodcastGradientBorder className="w-full">
              {proxiedImage ? (
                <div className="relative aspect-square w-full overflow-hidden rounded-[8px]">
                  <Image
                    src={proxiedImage}
                    alt={episode.title}
                    fill
                    sizes="(min-width: 1024px) 320px, 45vw"
                    className="object-cover"
                  />
                </div>
              ) : (
                <div className="flex aspect-square w-full items-center justify-center rounded-[8px] bg-gradient-to-br from-dld-violet/20 to-purple-900/30">
                  <span className="text-3xl font-bold text-dld-violet/60">
                    {episode.title.slice(0, 2).toUpperCase()}
                  </span>
                </div>
              )}
            </PodcastGradientBorder>
            {/* Social proof — favorites / listen-later / rating / notes */}
            <EpisodeStatsStrip stats={data.stats} rating={rating} />
            {campaignGuest?.profileSlug && (
              <NextLink
                href={profileUrl(campaignGuest.profileSlug)}
                className="text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk hover:underline"
              >
                Fan-funded · born from a campaign for {campaignGuest.name} →
              </NextLink>
            )}
          </div>

          {/* RIGHT — eyebrow, title, meta, player, description */}
          <div className="min-w-0">
            <NextLink
              href={`/podcasts/${podcast.slug}`}
              className="text-xs font-semibold uppercase tracking-wider text-dld-violet hover:underline"
            >
              {podcast.name}
            </NextLink>

            <h1 className="font-author mt-2 text-3xl font-bold leading-tight sm:text-5xl">
              {episode.title}
            </h1>

            {/* meta chips */}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
              {episode.date_published && (
                <span>{new Date(episode.date_published).toLocaleDateString("en-US")}</span>
              )}
              {episode.duration_seconds && (
                <>
                  <span aria-hidden className="text-gray-300 dark:text-gray-600">
                    ·
                  </span>
                  <span>{formatMs(episode.duration_seconds * 1000)}</span>
                </>
              )}
              {rating.count > 0 && rating.average !== null && (
                <>
                  <span aria-hidden className="text-gray-300 dark:text-gray-600">
                    ·
                  </span>
                  <span className="font-semibold text-dld-goldInk">
                    ★ {rating.average} ({rating.count})
                  </span>
                </>
              )}
            </div>

            {/* This episode's taxonomy (episodes.categories + episodes.tags). Its own
                row rather than another entry in the meta line above: that line is plain
                text separated by "·", and dropping pills into it would mix two kinds of
                chrome. The podcast page's episode CARDS render the same data through
                TaxonomyChips' compact `text` variant, where a pill would crowd the row. */}
            <TaxonomyChips
              categories={episode.categories}
              tags={episode.tags}
              className="mt-3"
            />

            {/* player */}
            <div className="mt-6">
              {episode.audio_url ? (
                <EpisodeWaveformPlayer
                  audioUrl={episode.audio_url}
                  title={episode.title}
                  episodeId={episode.id}
                  durationSeconds={episode.duration_seconds}
                  chapters={chapters}
                  markers={markers}
                />
              ) : (
                <GlassCard hover={false} className="px-4 py-3">
                  <p className="text-sm text-gray-500">
                    No audio available for this episode.
                  </p>
                </GlassCard>
              )}
            </div>

            {/* actions — promoted out of the right rail so marking an episode
                is one glance away from the player */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <EpisodeSaveButton
                episodeId={episode.id}
                kind="favorite"
                surface="episode_hero"
                variant="pill"
              />
              <EpisodeSaveButton
                episodeId={episode.id}
                kind="watchlist"
                surface="episode_hero"
                variant="pill"
              />
              {episode.audio_url && (
                <ShareMomentButton
                  episode={{ id: episode.id, title: episode.title, slug: episode.slug }}
                  podcast={{ slug: podcast.slug, name: podcast.name }}
                  artworkUrl={episode.image_url || podcast.image_url}
                />
              )}
            </div>

            {/* description — AI summary is the primary copy when present; the
                RSS description is demoted behind a "From the show" collapse.
                No summary → the RSS description renders as before (fallback for
                episodes processed before AI summaries shipped). */}
            {episode.ai_summary ? (
              <div className="mt-6">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-dld-goldInk">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  The episode in 30 seconds
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
                  {episode.ai_summary}
                </p>
                {description && (
                  <div className="mt-4">
                    {expanded && (
                      <p className="text-gray-600 dark:text-gray-300">{description}</p>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      className="mt-1 text-sm font-medium text-dld-violet hover:underline"
                    >
                      {expanded ? "Less — From the show" : "From the show"}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              description && (
                <div className="mt-6">
                  <p
                    className={`text-gray-600 dark:text-gray-300 ${
                      isClamped && !expanded ? "line-clamp-3" : ""
                    }`}
                  >
                    {description}
                  </p>
                  {isClamped && (
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      className="mt-1 text-sm font-medium text-dld-violet hover:underline"
                    >
                      {expanded ? "Less" : "More"}
                    </button>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
