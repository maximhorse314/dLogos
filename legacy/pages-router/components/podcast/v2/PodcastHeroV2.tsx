"use client";

import React, { useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/atoms/button/Button";
import { ArrowRight, ChevronUp, Loader2, Link2, Pencil, Check, X } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { generateDisplayName, getHighResTwitterAvatar, generatePodGuestUrl, cn } from "@/utils/utils";
import { stripHtml } from "@/utils/stripHtml";
import type { Podcast, PodcastNomination, PodcastPageConfig } from "@/interfaces/podcast";
import { NominationStatusBadge } from "./NominationStatusBadge";
import { PodcastActivityFeedV2 } from "./PodcastActivityFeedV2";
import { useQuickVote } from "@/hooks/useQuickVote";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { useAuthState } from "@/hooks/useAuthState";
import { useAccessToken } from "@/hooks/useAccessToken";
import { getSpeakerProfilePath } from "@/utils/url-helpers";

// Social Icons
const XIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const YouTubeIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
  </svg>
);

const ApplePodcastsIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M12 0C5.372 0 0 5.372 0 12s5.372 12 12 12 12-5.372 12-12S18.628 0 12 0zm0 3.6c4.638 0 8.4 3.762 8.4 8.4 0 2.97-1.543 5.577-3.87 7.07-.146.093-.32.093-.466 0a.376.376 0 01-.162-.31c0-.13.066-.25.174-.32 2.048-1.318 3.404-3.618 3.404-6.24 0-4.084-3.316-7.4-7.4-7.4S4.6 7.916 4.6 12c0 2.622 1.356 4.922 3.404 6.24.108.07.174.19.174.32a.376.376 0 01-.162.31c-.146.093-.32.093-.466 0C5.223 17.377 3.68 14.77 3.68 12c0-4.638 3.762-8.4 8.32-8.4zm0 3.6c2.65 0 4.8 2.15 4.8 4.8 0 1.542-.73 2.912-1.862 3.79-.134.104-.32.104-.454 0a.334.334 0 01-.138-.272c0-.118.056-.228.152-.296.91-.704 1.502-1.806 1.502-3.022 0-2.096-1.704-3.8-3.8-3.8S8.2 9.704 8.2 12c0 1.216.592 2.318 1.502 3.022.096.068.152.178.152.296a.334.334 0 01-.138.272c-.134.104-.32.104-.454 0A4.79 4.79 0 017.4 12c0-2.65 2.15-4.8 4.6-4.8zm0 3.6c.662 0 1.2.538 1.2 1.2 0 .468-.27.874-.66 1.07v5.33c0 .332-.27.6-.6.6-.33 0-.6-.268-.6-.6v-5.33c-.39-.196-.66-.602-.66-1.07 0-.662.538-1.2 1.32-1.2z"/>
  </svg>
);

const SpotifyIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
  </svg>
);

const SubstackIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z"/>
  </svg>
);

const RSSIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M6.18 15.64a2.18 2.18 0 0 1 2.18 2.18C8.36 19 7.38 20 6.18 20C5 20 4 19 4 17.82a2.18 2.18 0 0 1 2.18-2.18M4 4.44A15.56 15.56 0 0 1 19.56 20h-2.83A12.73 12.73 0 0 0 4 7.27V4.44m0 5.66a9.9 9.9 0 0 1 9.9 9.9h-2.83A7.07 7.07 0 0 0 4 12.93V10.1z"/>
  </svg>
);

type SocialLink = { name: string; url: string };

const SOCIAL_ICON_BY_NAME: Record<string, React.ComponentType<{ className?: string }>> = {
  x: XIcon,
  twitter: XIcon,
  youtube: YouTubeIcon,
  "apple podcasts": ApplePodcastsIcon,
  spotify: SpotifyIcon,
  substack: SubstackIcon,
  rss: RSSIcon,
};

interface PodcastHeroV2Props {
  podcast: Podcast;
  topNominations: PodcastNomination[];
  totalNominees: number;
  totalVotes: number;
  totalTopics?: number;
  totalQuestions?: number;
  onSuggestGuest: () => void;
  onVote: (nomination: PodcastNomination) => void;
  onRequireAuth: () => void;
  mutateNominations: () => void;
  isLoading?: boolean;
  hostImageUrl?: string;
  hostDisplayName?: string;
  topicEngagements?: Map<string, boolean>;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  isAdmin?: boolean;
  heroConfig?: PodcastPageConfig["hero"];
  onImageUpdate?: (imageUrl: string) => void;
}

// Button state type
type ButtonState = "vote" | "shape" | "rally";

// Votable nomination row component
function VotableNominationRow({
  nomination,
  podcast,
  podcastSlug,
  podcastId,
  onVoteSuccess,
  onRequireAuth,
  mutateNominations,
  hasEngagedWithTopics = false,
  onShapeClick,
  onRallyClick,
  isAdmin,
}: {
  nomination: PodcastNomination;
  podcast: Podcast;
  podcastSlug: string;
  podcastId: string;
  onVoteSuccess: (nomination: PodcastNomination) => void;
  onRequireAuth: () => void;
  mutateNominations: () => void;
  hasEngagedWithTopics?: boolean;
  onShapeClick?: (nomination: PodcastNomination) => void;
  onRallyClick?: (nomination: PodcastNomination) => void;
  isAdmin?: boolean;
}) {
  const { userSignedIn } = useAuthState();
  const [optimisticVoteCount, setOptimisticVoteCount] = useState<number | null>(null);

  // Read-only (d12): tells this row whether to show Vote vs Shape/Rally.
  // Casting goes through useEngageQuickVote below, never this hook's write
  // methods — they no longer exist (see docs/tech-debt.md).
  const { hasVoted, isLoading } = useQuickVote({
    podcastId,
    xHandle: nomination.x_handle || "",
  });

  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: () => {
      setOptimisticVoteCount((nomination.votes_count || 0) + 1);
      mutateNominations();
      onVoteSuccess(nomination);
    },
  });

  const displayName = generateDisplayName(nomination.nominee) || nomination.x_handle || "Anonymous";
  const avatarUrl = getHighResTwitterAvatar(nomination.nominee?.image_url || nomination.image_url || "");
  const initials = displayName.slice(0, 2).toUpperCase();
  const xHandleForUrl = nomination.x_handle?.startsWith("@")
    ? nomination.x_handle
    : `@${nomination.x_handle || ""}`;
  const guestUrl = generatePodGuestUrl(podcastSlug, xHandleForUrl);
  const speakerProfileUrl = getSpeakerProfilePath(nomination.nominee || { x_handle: nomination.x_handle });

  // Determine button state
  const buttonState: ButtonState = useMemo(() => {
    if (!hasVoted) return "vote";
    if (!hasEngagedWithTopics) return "shape";
    return "rally";
  }, [hasVoted, hasEngagedWithTopics]);

  const handleVoteClick = () => {
    if (!userSignedIn) {
      onRequireAuth();
      return;
    }

    quickVoteEngage.trigger({
      speaker: {
        id: nomination.nominee?.id,
        slug: nomination.nominee?.slug,
        x_handle: nomination.x_handle || undefined,
        first_name: nomination.nominee?.first_name,
        last_name: nomination.nominee?.last_name,
        image_url: nomination.nominee?.image_url,
      } as never,
      podcast,
    });
  };

  const handleButtonClick = async () => {
    if (!userSignedIn) {
      onRequireAuth();
      return;
    }

    switch (buttonState) {
      case "vote":
        await handleVoteClick();
        break;
      case "shape":
        onShapeClick?.(nomination);
        break;
      case "rally":
        onRallyClick?.(nomination);
        break;
    }
  };

  // Use optimistic count if set, otherwise use actual count
  const displayVoteCount = optimisticVoteCount !== null ? optimisticVoteCount : (nomination.votes_count || 0);

  return (
    <div className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        {/* Avatar with gold ring */}
        <Link href={guestUrl || "#"} className="relative w-10 h-10 flex-shrink-0">
          <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
            <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
              {avatarUrl ? (
                <Image
                  src={avatarUrl}
                  alt={displayName}
                  width={36}
                  height={36}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-900/50 dark:to-amber-800/50 flex items-center justify-center text-xs font-semibold text-amber-700 dark:text-amber-300">
                  {initials}
                </div>
              )}
            </div>
          </div>
        </Link>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            {speakerProfileUrl ? (
              <Link href={speakerProfileUrl} className="font-semibold text-sm text-gray-900 transition hover:text-amber-700 dark:text-white dark:hover:text-amber-300 truncate">
                {displayName}
              </Link>
            ) : (
              <span className="font-semibold text-sm text-gray-900 dark:text-white truncate">
                {displayName}
              </span>
            )}
            {(nomination.status !== "accepted" || isAdmin) && (
              <NominationStatusBadge
                podcastId={podcastId}
                xHandle={nomination.x_handle || ""}
                status={nomination.status || "accepted"}
                statusUrl={nomination.status_url}
                statusNote={nomination.status_note}
                isAdmin={isAdmin}
                onStatusChange={mutateNominations}
                size="sm"
              />
            )}
          </div>
          {speakerProfileUrl ? (
            <Link href={speakerProfileUrl} className="text-xs text-gray-500 transition hover:text-amber-700 dark:text-gray-400 dark:hover:text-amber-300">
              @{nomination.x_handle?.replace("@", "")}
            </Link>
          ) : (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              @{nomination.x_handle?.replace("@", "")}
            </span>
          )}
        </div>
      </div>

      {/* Vote/Shape/Rally button - outside Link to prevent event conflicts */}
      <button
        onClick={handleButtonClick}
        disabled={isLoading}
        className={cn(
          "flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-all",
          buttonState === "vote"
            ? "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
            : "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border border-amber-300 dark:border-amber-700"
        )}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : buttonState === "vote" ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="text-sm font-medium">{displayVoteCount}</span>
          </>
        ) : (
          <span className="text-sm font-medium">{buttonState === "shape" ? "Shape" : "Rally"}</span>
        )}
      </button>
      {quickVoteEngage.modal}
    </div>
  );
}

export function PodcastHeroV2({
  podcast,
  topNominations,
  totalNominees,
  totalVotes,
  totalTopics = 0,
  totalQuestions = 0,
  onSuggestGuest,
  onVote,
  onRequireAuth,
  mutateNominations,
  isLoading = false,
  hostImageUrl,
  hostDisplayName,
  topicEngagements,
  onShapeClick,
  onRallyClick,
  isAdmin,
  heroConfig,
  onImageUpdate,
}: PodcastHeroV2Props) {
  const heroTitle = podcast.hero_title || `Help ${podcast.name} Find Their Next Great Guest`;
  const heroDescription =
    podcast.hero_description ||
    stripHtml(podcast.description) ||
    `Vote and nominate the guests you want to hear on ${podcast.name}.`;
  const hosts = podcast.hosts ?? [];
  const hostName = hosts[0]?.name || podcast.host || hostDisplayName || null;

  const { accessToken } = useAccessToken();

  // Admin image upload state
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const [isImageHovered, setIsImageHovered] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingImageFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPendingImagePreview(objectUrl);
  };

  const handleCancelImageEdit = () => {
    setPendingImageFile(null);
    if (pendingImagePreview) URL.revokeObjectURL(pendingImagePreview);
    setPendingImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handleSaveImage = async () => {
    if (!pendingImageFile || !accessToken) return;
    setIsSavingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", pendingImageFile);
      formData.append("podcastId", podcast.id);
      const res = await fetch("/api/v2/podcasts/upload-image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        const newUrl = data.data?.url;
        if (newUrl) onImageUpdate?.(newUrl);
        toast({ title: "Podcast image updated" });
        handleCancelImageEdit();
      } else {
        const errData = await res.json().catch(() => ({}));
        toast({ variant: "destructive", title: errData.error || "Failed to upload image" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to upload image" });
    } finally {
      setIsSavingImage(false);
    }
  };

  const hostInitials =
    hostName
      ?.split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "H";
  const socialLinks: SocialLink[] = Array.isArray(podcast.social_links)
    ? podcast.social_links.filter((link): link is SocialLink => !!link?.name && !!link?.url)
    : [];

  return (
    <div className="relative dark:bg-gray-950">
      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-8">
        <div className="dark:bg-gray-950 rounded-lg p-5 sm:p-6 md:p-8">
          <div className="flex flex-col lg:flex-row gap-6 sm:gap-8 lg:gap-10">
            {/* Left: Podcast Image + Social Links */}
            <div className="flex-shrink-0">
              <div
                className="relative w-28 h-28 sm:w-32 sm:h-32 md:w-36 md:h-36 lg:w-40 lg:h-40 mx-auto lg:mx-0"
                onMouseEnter={() => isAdmin && setIsImageHovered(true)}
                onMouseLeave={() => isAdmin && setIsImageHovered(false)}
              >
                {pendingImagePreview ? (
                  <img
                    src={pendingImagePreview}
                    alt={podcast.name}
                    className="w-full h-full object-cover rounded-lg"
                  />
                ) : podcast.image_url ? (
                  <Image
                    src={podcast.image_url}
                    alt={podcast.name}
                    fill
                    sizes="(min-width: 1024px) 160px, (min-width: 640px) 128px, 112px"
                    className="object-cover rounded-lg"
                    priority
                  />
                ) : (
                  <div className="w-full h-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center text-purple-500 text-4xl rounded-lg">
                    🎙
                  </div>
                )}
                {/* Admin pencil overlay */}
                {isAdmin && !pendingImageFile && (
                  <div
                    className={cn(
                      "absolute inset-0 rounded-lg flex items-center justify-center bg-black/40 transition-opacity cursor-pointer",
                      isImageHovered ? "opacity-100" : "opacity-0"
                    )}
                    onClick={() => imageInputRef.current?.click()}
                    title="Change podcast image"
                  >
                    <Pencil className="w-6 h-6 text-white" />
                  </div>
                )}
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageFileChange}
                />
              </div>
              {/* Save / Cancel buttons after file selected */}
              {pendingImageFile && (
                <div className="flex items-center gap-1.5 mt-2 justify-center lg:justify-start">
                  <button
                    onClick={handleSaveImage}
                    disabled={isSavingImage}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-600 text-white text-xs font-medium hover:bg-purple-700 disabled:opacity-50 transition-colors"
                  >
                    {isSavingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Save
                  </button>
                  <button
                    onClick={handleCancelImageEdit}
                    disabled={isSavingImage}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 text-xs font-medium hover:bg-gray-300 dark:hover:bg-gray-600 disabled:opacity-50 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                </div>
              )}

              {/* Social Links */}
              {socialLinks.length > 0 && (
                <div className="flex items-center justify-center lg:justify-start gap-3 mt-6">
                  {socialLinks.map((link) => {
                    const Icon = SOCIAL_ICON_BY_NAME[link.name.toLowerCase()] || Link2;
                    return (
                      <a
                        key={`${link.name}-${link.url}`}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
                        title={link.name}
                      >
                        <Icon className="w-5 h-5" />
                      </a>
                    );
                  })}
                </div>
              )}

              {/* Hosted by — hosts are edited in Admin Hub → Manage → Podcast Hosts. */}
              {(hostName || isAdmin) && (
                <div className="flex items-center justify-center lg:justify-start gap-2 mt-3">
                  {hostName ? (
                    <>
                      <span className="text-xs text-gray-400 dark:text-gray-500">Hosted by</span>
                      {hostImageUrl ? (
                        <Image
                          src={getHighResTwitterAvatar(hostImageUrl)}
                          alt={hostName}
                          width={20}
                          height={20}
                          className="w-5 h-5 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-purple-100 dark:bg-purple-900/50 flex items-center justify-center text-[10px] font-semibold text-purple-600 dark:text-purple-400">
                          {hostInitials}
                        </div>
                      )}
                      <span className="text-xs font-medium text-gray-600 dark:text-gray-400">
                        {hosts.length > 0
                          ? hosts.map((host, i) => (
                              <React.Fragment key={host.id}>
                                {i > 0 && ", "}
                                <Link
                                  href={`/profiles/${host.slug}`}
                                  className="hover:text-purple-600 dark:hover:text-purple-400 transition-colors"
                                >
                                  {host.name}
                                </Link>
                              </React.Fragment>
                            ))
                          : hostName}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-gray-400 dark:text-gray-500">No host set</span>
                  )}
                </div>
              )}
            </div>

            {/* Middle: Content */}
            <div className="flex-1 space-y-4 sm:space-y-5">
              {/* Title */}
              <div className="space-y-2">
                <h1 className="font-author text-3xl sm:text-4xl md:text-5xl font-bold text-gray-900 dark:text-white text-center lg:text-left">
                  {podcast.name}
                </h1>
                {/* <p className="text-sm font-medium text-gray-500 dark:text-gray-400 text-center lg:text-left">
                  {heroTitle}
                </p> */}
              </div>

              {/* Description */}
              <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400 leading-relaxed text-center lg:text-left">
                {heroDescription}
              </p>

              {/* CTA Button */}
              <div className="flex justify-center lg:justify-start pt-2">
                <Button
                  onClick={onSuggestGuest}
                  variant="primary"
                  size="lg"
                  className="gap-2"
                >
                  Nominate a Guest
                </Button>
              </div>
            </div>

            {/* Right: Top 3 Leaderboard */}
            {heroConfig?.show_top_nominees !== false && <div className="lg:w-72 flex-shrink-0">
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-200 dark:border-gray-800">
                  <h2 className="font-author text-lg font-semibold text-gray-900 dark:text-white">
                    Top Nominees
                  </h2>
                </div>

                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {isLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                    </div>
                  ) : topNominations.length === 0 ? (
                    <div className="px-5 py-8 text-center">
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        No suggestions yet. Be the first!
                      </p>
                    </div>
                  ) : (
                    topNominations.map((nomination, index) => {
                      const engagementKey = `${podcast.id}:${nomination.x_handle}`;
                      const hasEngaged = topicEngagements?.get(engagementKey) || false;
                      return (
                        <VotableNominationRow
                          key={nomination.x_handle || index}
                          nomination={nomination}
                          podcast={podcast}
                          podcastSlug={podcast.slug}
                          podcastId={podcast.id}
                          onVoteSuccess={onVote}
                          onRequireAuth={onRequireAuth}
                          mutateNominations={mutateNominations}
                          hasEngagedWithTopics={hasEngaged}
                          onShapeClick={onShapeClick}
                          onRallyClick={onRallyClick}
                          isAdmin={isAdmin}
                        />
                      );
                    })
                  )}
                </div>

                {/* View All link */}
                <button
                  onClick={() => {
                    document.getElementById("leaderboard-section")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="flex items-center justify-between w-full px-4 py-3 border-t border-gray-100 dark:border-gray-800 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                >
                  <span>View All</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            }
          </div>
        </div>

        {/* Stats Row */}
        {heroConfig?.show_stats !== false && <div className="flex items-center justify-center gap-8 sm:gap-12 mt-6 py-6 rounded-2xl border border-gray-200 dark:border-gray-800">
          <div className="flex flex-col items-center gap-y-1">
            <span className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
              {totalNominees.toLocaleString()}
            </span>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              nominees
            </span>
          </div>

          <div className="w-px h-10 bg-gray-200 dark:bg-gray-700" />

          <div className="flex flex-col items-center gap-y-1">
            <span className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
              {totalVotes.toLocaleString()}
            </span>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              votes
            </span>
          </div>

          <div className="w-px h-10 bg-gray-200 dark:bg-gray-700" />

          <div className="flex flex-col items-center gap-y-1">
            <span className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
              {totalTopics.toLocaleString()}
            </span>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              topics
            </span>
          </div>

          <div className="w-px h-10 bg-gray-200 dark:bg-gray-700" />

          <div className="flex flex-col items-center gap-y-1">
            <span className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
              {totalQuestions.toLocaleString()}
            </span>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
              questions
            </span>
          </div>
        </div>}

        {/* Activity Feed - inside hero, same width */}
        {heroConfig?.show_activity_feed !== false && (
          <PodcastActivityFeedV2 podcastId={podcast.id} podcastSlug={podcast.slug} className="mt-6" />
        )}
      </div>
    </div>
  );
}

export default PodcastHeroV2;
