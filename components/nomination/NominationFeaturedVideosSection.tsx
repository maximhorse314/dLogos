"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Megaphone, Mic, Star } from "lucide-react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "@/components/nomination/EditableSectionHeading";
import {
  EditableSectionSubheading,
  type EditableSectionSubheadingHandle,
} from "@/components/nomination/EditableSectionSubheading";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { generateDisplayName, getInitials } from "@/utils/utils";
import { splitVideosForFeaturedSection } from "@/components/nomination/featuredVideos";
import type { NominationVideo } from "@/hooks/useNominationVideos";
import type { UserIdentity } from "@/interfaces/petition";

// Lazy-load the playback dialog so the MUX player chunk is only fetched when a
// viewer actually taps a tile.
const TestimonialPlaybackDialog = dynamic(
  () =>
    import("@/components/podcast/v2/TestimonialPlaybackDialog").then(
      (m) => m.TestimonialPlaybackDialog,
    ),
  { ssr: false },
);

interface NominationFeaturedVideosSectionProps {
  videos: NominationVideo[];
  speaker: UserIdentity | null;
  userFirstName?: string;
  /** CTA handler — wires through to the engage quick-vote / record flow. */
  onAddYourVoice: () => void;
  isAdmin?: boolean;
  /** Admin-only: feature / unfeature a specific video by id. */
  onToggleVideoFeature?: (videoId: string) => void | Promise<void>;
  // Editable-heading hooks (spread from buildSectionTitleHandlers in the page)
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
}

const DEFAULT_TITLE = "Featured Videos";

interface PlaybackState {
  playbackId: string;
  mediaType: "video" | "audio";
  voterName: string;
  voterAvatarUrl?: string | null;
}

function getVoterName(video: NominationVideo): string {
  const sig = video.signature;
  if (!sig) return "Supporter";
  const fromDisplay = sig.display_name?.trim();
  if (fromDisplay) return fromDisplay;
  const composed = `${sig.first_name ?? ""} ${sig.last_name ?? ""}`.trim();
  return composed || "Supporter";
}

export function NominationFeaturedVideosSection({
  videos,
  speaker,
  userFirstName,
  onAddYourVoice,
  isAdmin,
  onToggleVideoFeature,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
}: NominationFeaturedVideosSectionProps) {
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  const [playback, setPlayback] = useState<PlaybackState | null>(null);

  const { featured, candidates } = splitVideosForFeaturedSection(videos);
  const hasFeatured = featured.length > 0;
  const showCandidateTray = !!isAdmin && candidates.length > 0;

  const greetName = (userFirstName ?? "").trim();
  const speakerName = speaker ? generateDisplayName(speaker).trim() : "";
  const ctaPrompt = greetName
    ? `${greetName}, can you share why you care?`
    : speakerName
      ? `Can you share why ${speakerName} matters to you?`
      : "Can you share why you care?";
  const emptyHeadline = "Be the first to add your voice to this conversation";

  const openPlayback = (video: NominationVideo) =>
    setPlayback({
      playbackId: video.mux_playback_id!,
      mediaType: video.media_type,
      voterName: getVoterName(video),
      voterAvatarUrl: video.signature?.signer?.avatar_url ?? null,
    });

  return (
    <section className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      <V3SectionHeader
        title={DEFAULT_TITLE}
        collapsible={false}
        subtitle={
          <EditableSectionSubheading
            ref={subheadingRef}
            defaultSubtitle={null}
            customSubtitle={customSubtitle}
            onSave={onSaveSubtitle}
          />
        }
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle={DEFAULT_TITLE}
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={onAddYourVoice}
              className="whitespace-nowrap"
            >
              <Megaphone className="w-4 h-4" />
              Add your voice
            </Button>
            {isAdmin && (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
              />
            )}
          </div>
        }
      >
        <div className="pt-4">
          {hasFeatured ? (
            <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-color:#7c3aed_transparent] [scrollbar-width:thin]">
              {featured.map((video) => (
                <VideoTile
                  key={video.id}
                  video={video}
                  onPlay={() => openPlayback(video)}
                  isAdmin={isAdmin}
                  onToggleFeature={onToggleVideoFeature}
                />
              ))}
              <AddYourVoiceTile prompt={ctaPrompt} onClick={onAddYourVoice} />
            </div>
          ) : (
            <FeaturedEmptyCard headline={emptyHeadline} onAddYourVoice={onAddYourVoice} />
          )}

          {showCandidateTray && (
            <AdminCandidateTray
              candidates={candidates}
              onPlay={openPlayback}
              onToggleFeature={onToggleVideoFeature}
            />
          )}
        </div>
      </V3SectionHeader>

      {playback && (
        <TestimonialPlaybackDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setPlayback(null);
          }}
          mediaType={playback.mediaType}
          playbackId={playback.playbackId}
          voterName={playback.voterName}
          voterAvatarUrl={playback.voterAvatarUrl}
        />
      )}
    </section>
  );
}

interface VideoTileProps {
  video: NominationVideo;
  onPlay: () => void;
  isAdmin?: boolean;
  /** Candidate tiles render dimmed until hovered. */
  dimmed?: boolean;
  onToggleFeature?: (videoId: string) => void | Promise<void>;
}

// Portrait tile: full-bleed poster (or audio gradient) behind a full-size play
// button, with a non-interactive voter chip and an optional admin star on top.
// Structured as a div with sibling buttons (not nested buttons) so the DOM stays
// valid and the star never triggers playback.
function VideoTile({ video, onPlay, isAdmin, dimmed, onToggleFeature }: VideoTileProps) {
  const voterName = getVoterName(video);
  const initials = getInitials(voterName);
  const posterUrl =
    video.media_type === "video" && video.mux_playback_id
      ? `https://image.mux.com/${video.mux_playback_id}/thumbnail.jpg?width=400&height=600&fit_mode=smartcrop`
      : null;
  const showStar = !!isAdmin && !!onToggleFeature;

  return (
    <div
      className={`group relative shrink-0 snap-start w-[148px] sm:w-[180px] aspect-[3/4] rounded-xl overflow-hidden border border-gray-200 dark:border-dld-white/10 bg-gray-100 dark:bg-dld-white/[0.04] ${
        dimmed ? "opacity-60 hover:opacity-100 transition-opacity" : ""
      }`}
    >
      {posterUrl ? (
        <Image
          src={posterUrl}
          alt=""
          fill
          /* The card is 148px wide, 180px from sm up. Mux is already asked for a
             400px thumbnail above; this is what stops the browser decoding all
             400 of them to paint 180. */
          sizes="(min-width: 640px) 180px, 148px"
          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          loading="lazy"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-dld-violet/30 to-dld-violet/10">
          <Mic className="w-10 h-10 text-dld-violet" />
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

      <button
        type="button"
        onClick={onPlay}
        aria-label={`Play ${video.media_type} from ${voterName}`}
        className="absolute inset-0 z-10 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-violet/60"
      />

      <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-20 flex items-center gap-2">
        <HexagonVoterAvatar
          src={video.signature?.signer?.avatar_url ?? undefined}
          alt={voterName}
          initials={initials}
          size="sm"
        />
        <span className="min-w-0 truncate text-xs font-semibold text-white drop-shadow">
          {voterName}
        </span>
      </div>

      {showStar && (
        <button
          type="button"
          onClick={() => onToggleFeature!(video.id)}
          aria-label={video.is_featured ? "Remove from featured" : "Feature this video"}
          title={video.is_featured ? "Remove from featured" : "Feature this video"}
          className="absolute top-2 right-2 z-30 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/55 hover:bg-black/70 text-dld-goldInk focus:outline-none focus:ring-2 focus:ring-dld-gold2/60"
        >
          <Star className={`w-4 h-4 ${video.is_featured ? "fill-current" : ""}`} />
        </button>
      )}
    </div>
  );
}

interface AddYourVoiceTileProps {
  prompt: string;
  onClick: () => void;
}

// Restrained CTA tile shown at the end of a populated strip.
function AddYourVoiceTile({ prompt, onClick }: AddYourVoiceTileProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group shrink-0 snap-start w-[200px] sm:w-[240px] aspect-[3/4] rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20 cursor-pointer focus:outline-none focus:ring-2 focus:ring-dld-violet/40 transition-colors flex flex-col items-center justify-center gap-3 px-5 text-center"
      aria-label="Add your voice"
    >
      <Megaphone className="w-6 h-6 text-dld-goldInk" />
      <p className="text-[15px] leading-relaxed text-gray-900 dark:text-white">{prompt}</p>
      {/* The secondary recipe (soft fill, ink), inline because a button cannot
          nest inside this tile's own <button>. */}
      <span className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-dld-btn2 text-dld-ink group-hover:bg-dld-btn2Hover text-sm font-medium font-author transition-colors">
        Add your voice
      </span>
    </button>
  );
}

interface FeaturedEmptyCardProps {
  headline: string;
  onAddYourVoice: () => void;
}

// Full-width encouraging card shown when no videos are featured yet — visible to
// everyone (visitors and admins).
function FeaturedEmptyCard({ headline, onAddYourVoice }: FeaturedEmptyCardProps) {
  return (
    <div className="w-full rounded-2xl border border-[#342249]/10 dark:border-dld-white/10 bg-gradient-to-br from-dld-gold1/10 via-white to-white dark:from-dld-gold2/[0.06] dark:via-dld-white/[0.03] dark:to-dld-white/[0.03] px-6 py-10 sm:py-12 flex flex-col items-center text-center gap-4">
      <span className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-dld-gold2/15 text-dld-goldInk">
        <Megaphone className="w-7 h-7" />
      </span>
      <div className="space-y-1.5 max-w-md">
        <h3 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">
          {headline}
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Record a short video telling everyone why this dialogue should happen. Your clip gets featured right here.
        </p>
      </div>
      <Button variant="primary" size="lg" onClick={onAddYourVoice} className="whitespace-nowrap">
        <Megaphone className="w-4 h-4" />
        Add your voice
      </Button>
    </div>
  );
}

interface AdminCandidateTrayProps {
  candidates: NominationVideo[];
  onPlay: (video: NominationVideo) => void;
  onToggleFeature?: (videoId: string) => void | Promise<void>;
}

// Admin-only tray of approved-but-unfeatured videos. Tapping a tile previews it;
// tapping the star promotes it into the public strip.
function AdminCandidateTray({ candidates, onPlay, onToggleFeature }: AdminCandidateTrayProps) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-gray-300 dark:border-dld-white/15 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        Feature supporter videos · tap the star to add to the strip
      </p>
      <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory [scrollbar-width:thin]">
        {candidates.map((video) => (
          <VideoTile
            key={video.id}
            video={video}
            onPlay={() => onPlay(video)}
            isAdmin
            dimmed
            onToggleFeature={onToggleFeature}
          />
        ))}
      </div>
    </div>
  );
}
