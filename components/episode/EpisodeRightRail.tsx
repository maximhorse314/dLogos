"use client";

import React from "react";
import Image from "next/image";
import { Link2, Check } from "lucide-react";
import { GlassCard, GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { RateThisEpisode } from "./RateThisEpisode";
import { GenerateBreakdownCard } from "./EpisodeBreakdownSections";
import { useShare } from "@/hooks/useShare";
import { useSpeakerAvatar } from "@/hooks/queries/useSpeakerAvatar";
import { imageUrlOr } from "@/lib/images/renderable";

/** Imagery for the share-card preview: gold guest » purple podcast pairing. */
export interface ShareVisual {
  guestName: string | null;
  guestImage: string | null;
  podcastName: string;
  podcastImage: string | null;
  episodeImage: string | null;
}

interface EpisodeRightRailProps {
  episodeId: string;
  episodeTitle: string;
  shareUrl: string;
  hasBreakdown: boolean;
  visual: ShareVisual;
}

/**
 * Share card — prototype-inspired preview (gold-ring guest » purple-bordered
 * podcast on a violet glow) with Post / Copy link through the share chokepoint.
 */
export function ShareEpisodeCard({
  episodeId,
  episodeTitle,
  shareUrl,
  visual,
}: {
  episodeId: string;
  episodeTitle: string;
  shareUrl: string;
  visual: ShareVisual;
}) {
  const { share, copied } = useShare({
    target: { kind: "content", contentType: "episode", contentId: episodeId, title: episodeTitle, url: shareUrl },
    surface: "episode_right_rail",
    url: shareUrl,
    text: `Listening to "${episodeTitle}" on dLogos`,
  });

  // When the page data carries no guest photo (title-parsed guests), resolve
  // one from profiles search by name — same lookup the transcript avatars use.
  const resolvedGuestImage = useSpeakerAvatar(visual.guestImage ? null : visual.guestName);
  const guestImage = visual.guestImage ?? resolvedGuestImage;

  const podcastArt = visual.podcastImage ?? visual.episodeImage;
  const soloArt = visual.episodeImage ?? visual.podcastImage;
  const caption = visual.guestName
    ? `${visual.guestName} on ${visual.podcastName}`
    : episodeTitle;

  return (
    <GlassCard hover={false} className="p-5">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-gray-500">
        Share this episode
      </p>

      {/* Preview — the pairing that travels with the link */}
      <div
        className="mb-3 rounded-xl px-4 py-5"
        style={{
          background:
            "radial-gradient(circle at 22% 32%, rgba(130,107,255,0.28), transparent 55%), radial-gradient(circle at 80% 22%, rgba(124,58,237,0.22), transparent 55%), linear-gradient(135deg,#0b0b12,#15151f)",
        }}
      >
        <div className="flex items-center justify-center gap-3">
          {visual.guestName ? (
            <>
              <GoldRingAvatar name={visual.guestName} imageUrl={guestImage} size="xl" />
              <BlinkerArrow size="md" duration={4000} />
              {podcastArt && (
                <div className="h-16 w-16">
                  <PodcastGradientBorder>
                    <Image
                      src={imageUrlOr(podcastArt)}
                      alt={visual.podcastName}
                      width={64}
                      height={64}
                      sizes="64px"
                      className="h-full w-full rounded-[10px] object-cover"
                    />
                  </PodcastGradientBorder>
                </div>
              )}
            </>
          ) : (
            soloArt && (
              <div className="h-20 w-20">
                <PodcastGradientBorder>
                  <Image
                    src={imageUrlOr(soloArt)}
                    alt={visual.podcastName}
                    width={80}
                    height={80}
                    sizes="80px"
                    className="h-full w-full rounded-[10px] object-cover"
                  />
                </PodcastGradientBorder>
              </div>
            )
          )}
        </div>
        <p className="mt-4 text-center text-sm font-bold leading-snug text-white line-clamp-2">
          {caption}
        </p>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => share("x")}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-200 dark:border-dld-white/10 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-dld-violet/40 hover:text-dld-violet transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          Post
        </button>
        <button
          onClick={() => share("copy_link")}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-gray-200 dark:border-dld-white/10 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-dld-violet/40 hover:text-dld-violet transition-colors"
        >
          {copied ? <Check className="h-4 w-4 text-dld-violet" /> : <Link2 className="h-4 w-4" />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </GlassCard>
  );
}

/**
 * The rail cards themselves — shared between the sticky desktop rail and the
 * inline mobile mirror so the markup lives in exactly one place. Each consumer
 * supplies its own wrapper (sticky `<aside>` vs. a mobile grid).
 */
export function EpisodeRailCards({
  episodeId,
  episodeTitle,
  shareUrl,
  hasBreakdown,
  visual,
}: EpisodeRightRailProps) {
  return (
    <>
      <GenerateBreakdownCard episodeId={episodeId} hasBreakdown={hasBreakdown} />
      <GlassCard hover={false} className="p-5">
        <RateThisEpisode
          episodeId={episodeId}
          episodeTitle={episodeTitle}
          shareUrl={shareUrl}
        />
      </GlassCard>
      <ShareEpisodeCard
        episodeId={episodeId}
        episodeTitle={episodeTitle}
        shareUrl={shareUrl}
        visual={visual}
      />
    </>
  );
}

/**
 * Desktop sticky rail. Hidden below `lg` — the page renders an inline mobile
 * mirror (`EpisodeMobileRail`) above the section column instead. Offset matches
 * the spec: site navbar (47px) + 4rem breathing room.
 */
export function EpisodeRightRail(props: EpisodeRightRailProps) {
  return (
    <aside className="hidden lg:block lg:sticky lg:top-[calc(47px+4rem)] space-y-6 self-start">
      <EpisodeRailCards {...props} />
    </aside>
  );
}

/**
 * Mobile / tablet mirror of the rail. Rendered inline after the hero (before
 * the sections) in a responsive 2-up grid that collapses to one column on the
 * narrowest screens. The `GenerateBreakdownCard` self-hides once a breakdown
 * exists, so the grid naturally reflows.
 */
export function EpisodeMobileRail(props: EpisodeRightRailProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:hidden">
      <EpisodeRailCards {...props} />
    </div>
  );
}
