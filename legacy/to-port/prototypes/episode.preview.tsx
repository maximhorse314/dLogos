import React from "react";
import {
  AskTheEpisode,
  AsksAnsweredSection,
  AsksMeterCard,
  CrossNetworkSection,
  EpisodeDiscussionSection,
  EpisodePlayerProvider,
  EpisodeRightRail,
  EpisodeSectionNav,
  EpisodeShareCard,
  EpisodeSummarySection,
  EpisodeVideoHero,
  FactChecksSection,
  FanWallSection,
  FollowUpsSection,
  KeyMomentsSection,
  PersonalQuestionCard,
  SponsorsCard,
  TranscriptSection,
  episodeData,
} from "@/prototypes/episode/components";

/**
 * Canonical fan-shaped episode page: Lex Fridman × Dario Amodei.
 *
 * v2: rebuilt to the real dLogos design system, guest-page split-panel
 * (scrolling left column + sticky 356px right rail), GlassCard surfaces,
 * dld-violet accent with gold reserved for rings/premium, the shared
 * BlinkerArrow, and V3SectionHeader section titles.
 *
 * Preview-only via the .preview.tsx extension (excluded from prod build).
 */
export default function EpisodePreviewPage() {
  return (
    <EpisodePlayerProvider durationSeconds={episodeData.durationSeconds}>
      <div className="min-h-screen bg-white text-gray-900 dark:bg-[#0e0b16] dark:text-white">
        <EpisodeSectionNav data={episodeData} />
        <EpisodeVideoHero data={episodeData} />

        <div className="mx-auto max-w-[1440px] px-4 pb-20 sm:px-6 md:px-10">
          <div className="grid grid-cols-1 gap-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_356px] lg:gap-20">
            {/* LEFT: scrolling content */}
            <div className="min-w-0 divide-y divide-gray-200 dark:divide-white/10">
              {/* fan band — who shaped it, at the very top, no header */}
              <FanWallSection data={episodeData} />

              {/* mobile: surface the rail's highest-value cards near the top */}
              <div className="space-y-6 py-8 lg:hidden">
                <PersonalQuestionCard data={episodeData} />
                <AsksMeterCard data={episodeData} />
              </div>

              <EpisodeSummarySection data={episodeData} />
              <AskTheEpisode data={episodeData} />
              <KeyMomentsSection data={episodeData} />
              <AsksAnsweredSection data={episodeData} />
              <TranscriptSection data={episodeData} />
              <FactChecksSection data={episodeData} />
              <CrossNetworkSection data={episodeData} />
              <EpisodeDiscussionSection data={episodeData} />
              <FollowUpsSection data={episodeData} />

              {/* mobile: sponsors only live in the rail on desktop */}
              <div className="py-8 lg:hidden">
                <SponsorsCard data={episodeData} />
              </div>

              <EpisodeShareCard data={episodeData} />
            </div>

            {/* RIGHT: sticky rail (desktop) */}
            <EpisodeRightRail data={episodeData} />
          </div>
        </div>
      </div>
    </EpisodePlayerProvider>
  );
}
