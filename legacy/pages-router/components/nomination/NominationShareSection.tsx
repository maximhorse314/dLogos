"use client";

import React, { useRef, useState } from "react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { ShareSocialButtons } from "@/components/engage/ShareSocialButtons";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "@/components/nomination/EditableSectionHeading";
import {
  EditableSectionSubheading,
  type EditableSectionSubheadingHandle,
} from "@/components/nomination/EditableSectionSubheading";
import { generateDisplayName } from "@/utils/utils";
import type { ShareToneId } from "@/lib/share-templates/types";
import type { Podcast } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";
import { getPodcastShareTag } from "@/components/podcast/v3/universal-share/shareMessageUtils";

/** An admin-uploaded custom slot (c1..c9). */
const isCustomSlotCode = (param: string) => /^c[1-9]$/.test(param);

interface NominationShareSectionProps {
  podcast: Podcast | null;
  speaker: UserIdentity | null;
  /** Vote count to render in the share preview image. */
  voteCount?: number;
  // Editable-heading hooks (spread from buildSectionTitleHandlers in the page)
  customTitle?: string;
  /**
   * The nomination's `podcast_nomination_metadata.custom_title` — the SHARE
   * CARD's admin heading override. DISTINCT from `customTitle` above, which is
   * this SECTION's page_config heading ("Share this campaign" retitled) and
   * must never be baked into gd.jpg. ShareImagePreview re-uploads the default
   * card to its storage path, so omitting this re-bakes a custom-titled card
   * title-less.
   */
  cardCustomTitle?: string | null;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
  isAdmin?: boolean;
  /**
   * When true, draw a temporary gold glimmer ring around the share-template
   * carousel. Driven by the Champion Hub's "Pick a share card"
   * button to draw the user's eye after it scrolls them here.
   */
  highlight?: boolean;
  /** Gold sponsors for the sponsored "Presented by" card (or example set in promo). */
  sponsors?: Array<{ name: string; logoUrl?: string | null }>;
  /** When true, the sponsored card is the default share template. */
  sponsoredDefault?: boolean;
  /** Booster's referral/invite code — keys the boosted card + its share param. */
  boostRefCode?: string;
  /** Booster card content (amount + identity). */
  boostData?: {
    amountLabel?: string;
    boosterName?: string;
    boosterHandle?: string;
    boosterAvatarUrl?: string;
  };
  /** When true (the viewer boosted), the boosted card is the default share template. */
  boostedDefault?: boolean;
  /**
   * The nominee's `guestPageKeys` identity — the SLUG the page seeds every
   * cache entry under. Passed straight through to ShareImagePreview so its
   * custom-slide query reads the entry getServerSideProps already filled
   * instead of refetching the same endpoint under a handle-keyed entry.
   */
  slideCacheKey?: string | null;
}

const DEFAULT_TITLE = "Share this nomination";

export function NominationShareSection({
  podcast,
  speaker,
  voteCount,
  customTitle,
  cardCustomTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
  isAdmin,
  highlight,
  sponsors,
  sponsoredDefault,
  boostRefCode,
  boostData,
  boostedDefault,
  slideCacheKey,
}: NominationShareSectionProps) {
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);

  // Param code the share-image carousel is currently parked on. Defaults to
  // "gd" (guest default); custom slides emit c1..c9 via onToneSelect so the
  // share URL + OG deep link follow whichever template the user swiped to.
  const [selectedParamCode, setSelectedParamCode] = useState<string>("gd");

  const speakerHandle = speaker?.x_handle?.replace(/^@/, "") ?? "";
  const speakerName =
    generateDisplayName(speaker ?? undefined) || speakerHandle || "this guest";

  const baseUrl =
    typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
  // Clean canonical page URL with no ?t= template param — the base for the
  // share URL below, and the value shared when the user is parked on a tone
  // card (those all render the default "gd" OG image for crawlers, so a param
  // would add nothing).
  const cleanShareUrl =
    podcast?.slug && speakerHandle
      ? `${baseUrl}/podcasts/${podcast.slug}/guests/${speakerHandle.toLowerCase()}`
      : podcast?.slug
        ? `${baseUrl}/podcasts/${podcast.slug}`
        : baseUrl;
  // The share URL used by Copy link AND every social intent, so what you see in
  // the carousel is what previews when shared. Only the admin-uploaded custom
  // templates (c1..c9) have their own OG image wired server-side, so only those
  // carry a ?t= deep link; tone cards keep the clean URL (they render "gd"
  // regardless).
  const shareUrl =
    podcast?.slug && speakerHandle
      ? isCustomSlotCode(selectedParamCode) || selectedParamCode.startsWith("boost-")
        ? `${cleanShareUrl}?t=${selectedParamCode}`
        : cleanShareUrl
      : podcast?.slug
        ? `${cleanShareUrl}?t=pd`
        : baseUrl;

  const speakerTag = speakerHandle ? `@${speakerHandle}` : speakerName;
  const podcastTag = podcast ? getPodcastShareTag(podcast) : "this podcast";
  const defaultMessage = `Help make this happen: ${speakerTag} on ${podcastTag}. Vote via @dLogosxyz`;
  const fullShareText = `${defaultMessage}\n\n${shareUrl}`;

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
          isAdmin ? (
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
          ) : undefined
        }
      >
        <div className="flex flex-col md:flex-row md:items-center gap-6 md:gap-12 pt-2">
          {/* Left: share preview image */}
          {speakerHandle && (
            <div className="w-full md:max-w-[420px] md:flex-shrink-0">
              <ShareImagePreview
                highlight={highlight}
                podcastSlug={podcast?.slug}
                xHandle={speakerHandle}
                podcastId={podcast?.id}
                slideCacheKey={slideCacheKey}
                // The preview lives in a `md:max-w-[420px]` column; full-bleed
                // (minus the carousel's 84% peek) below that breakpoint.
                slideSizes="(min-width: 768px) 420px, 88vw"
                generationData={{
                  guestName: speakerName,
                  podcastName: podcast?.name ?? "Podcast",
                  voteCount: voteCount ?? 0,
                  guestImageUrl: speaker?.image_url ?? undefined,
                  podcastImageUrl: podcast?.image_url ?? undefined,
                  customTitle: cardCustomTitle ?? null,
                }}
                selectedTone={"default" as ShareToneId}
                onToneSelect={(_toneId, paramCode) => setSelectedParamCode(paramCode)}
                sponsors={sponsors}
                sponsoredDefault={sponsoredDefault}
                boostRefCode={boostRefCode}
                boostData={boostData}
                boostedDefault={boostedDefault}
              />
            </div>
          )}

          {/* Right: 3×2 labeled grid */}
          <div className="flex-1 flex justify-center">
            <ShareSocialButtons
              shareUrl={shareUrl}
              shareText={fullShareText}
              withLabels
              size="lg"
              className="grid grid-cols-3 gap-x-10 sm:gap-x-12 gap-y-7"
              surface="page"
              target={{
                kind: "guest",
                podcastId: podcast?.id ?? "unknown",
                nomineeSlug: speaker?.slug ?? undefined,
                nomineeXHandle: speaker?.x_handle ?? (speakerHandle ? `@${speakerHandle}` : "@unknown"),
                podcastName: podcast?.name ?? undefined,
                podcastSlug: podcast?.slug ?? undefined,
                nomineeProfileId: speaker?.id ?? undefined,
                nomineeName: speakerName,
                voteCount,
              }}
            />
          </div>
        </div>
      </V3SectionHeader>
    </section>
  );
}
