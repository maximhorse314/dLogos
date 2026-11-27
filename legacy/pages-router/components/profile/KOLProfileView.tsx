import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import useSWR from "swr";
import Confetti from "react-confetti";
import { KOLActivityData } from "@/interfaces/profile";
import {
  Profile,
  KOLSupporter,
  KOLActivity,
  UserIdentity,
} from "@/interfaces/petition";
import { PodcastNomination, PodcastNominationVote, PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { Avatar as ShadcnAvatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Avatar as DesignAvatar } from "@/components/ui/atoms/avatars/Avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { HexagonFanStack } from "@/components/ui/molecules/HexagonFanStack";
import { Button } from "@/components/ui/atoms/button/Button";
import { GlassCard } from "@/components/v3";
import Text from "@/components/ui/atoms/typography/Text";
import { TooltipProvider } from "@/components/ui/tooltip";
import { toast } from "@/components/ui/use-toast";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { UniversalShare } from "@/components/podcast/v3/universal-share";
import type { Podcast as PodcastType } from "@/interfaces/podcast";
import { AtomicTopics } from "@/components/AtomicTopics";
import { V3SectionNav } from "@/components/podcast/v3/V3SectionNav";
import { NominateModal } from "@/components/nominate/NominateModal";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { PageSpin } from "@/components/play/PageSpin";
import { V3LiveActivityBand } from "@/components/podcast/v3/V3LiveActivityBand";
import { PageSwipe } from "@/components/play/PageSwipe";
import { speakerSpinCopy, speakerSwipeCopy } from "@/components/play/playCopy";
import { TopThreePodium, pickTopThree, type PodiumItem } from "@/components/nomination/TopThreePodium";
import { SaylorHeroCard } from "@/components/explore/SaylorHeroCard";
import type { V3Activity, V3Section } from "@/components/podcast/v3/types";
import {
  Users,
  Star,
  Share,
  ExternalLink,
  Loader2,
  Search,
  Activity,
  Wand2,
  Podcast,
  ChevronUp,
  Trophy,
  Heart,
  Eye,
  AlertTriangle,
  Pencil,
  Check,
  X,
  LogOut,
} from "lucide-react";
import { captureEvent } from "@/utils/analytics";
import { NominationLeaderboardSkeleton } from "@/components/podcast/v3/skeletons/NominationLeaderboardSkeleton";
import { useTopicEngagement } from "@/hooks/useTopicEngagement";
import {
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_SPEAKER_FAVORITE,
} from "@/constants";
import Link from "next/link";
import { PodcastImage } from "@/components/ui/PodcastImage";
import {
  generateDisplayName,
  getInitials,
  getAvatarImageUrl,
  generateProfileUrl,
  generatePodGuestUrl,
  generatePodcastUrl,
  formatNumber,
} from "@/utils/utils";
import { useKOLFavorite } from "@/hooks/useKOLFavorite";
import { useAutoSeedMissingInfo } from "@/hooks/useAutoSeedMissingInfo";
import { isTaxonomySatisfied } from "@/constants/taxonomy";
import { useRouter } from "next/router";
import { useAuthState } from "@/hooks/useAuthState";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useLogout } from "@/hooks/useLogout";
import { useAccessToken } from "@/hooks/useAccessToken";
import { NominationRowVoteButton, nominationVoteKey, votedKey } from "@/components/nomination/NominationRowVoteButton";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import { speakerBoardVoteTarget } from "@/components/nomination/leaderboardVoteTarget";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { useSpeakerStats } from "@/hooks/useSpeakerStats";
import { useSpeakerTopFans } from "@/hooks/useSpeakerTopFans";
import { useSpeakerNominations } from "@/hooks/useSpeakerNominations";
import { countWithVote, useJustVoted, type JustVoted } from "@/hooks/useJustVoted";
import type { StoredUserInfo } from "@/utils/userStorage";
import { NominationMoneyBadges } from "@/components/pledges/NominationMoneyBadges";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import { ApiResponse } from "@/types/api";
import { Input } from "@/components/ui/input";
import { NominationEmbeddedMediaSection } from "@/components/nomination/NominationEmbeddedMediaSection";
import { PodcastEmbeddedMediaGrid } from "@/components/podcast/PodcastEmbeddedMediaGrid";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import { DeepDiveSection } from "@/components/podcast/DeepDiveSection";
import { useSpeakerCampaigns } from "@/hooks/useSpeakerCampaigns";
import { CampaignTopicsSection } from "@/components/campaign/CampaignTopicsSection";
import { AdminEditButton } from "@/components/admin/AdminEditButton";
// Admin-only furniture on a public page: lazy, so neither the hub nor its live
// data source reaches the chunk every visitor downloads.
const AdminHubMount = dynamic(() => import("@/components/admin/hub/AdminHubMount").then((m) => m.AdminHubMount), { ssr: false, loading: () => null });
import { speakerHubEntity } from "@/components/admin/hub/pageEntity";
import type { HubToolHost } from "@/components/admin/hub/types";
import { SocialIcon } from "@/components/podcast/v3/SocialIcon";
import { inferPlatformFromUrl } from "@/components/podcast/v3/socialPlatform";
import {
  buildSpeakerLayoutRows,
  speakerSectionTitleOverride,
  speakerSectionSubtitleOverride,
  type SpeakerSectionId,
} from "@/lib/profile/sections";
import { subtitleOr } from "@/lib/pageLayout/sectionManifest";
import { PageShareSection } from "@/components/share/PageShareSection";
import type { ShareSubject } from "@/components/share/pageShareLogic";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { usePageWelcome } from "@/components/nomination/welcome/usePageWelcome";
import { buildSpeakerWelcome } from "@/components/nomination/welcome/pageWelcomeLogic";
import { trackWelcomeAction } from "@/components/nomination/welcome/welcomeAnalytics";
// The first-visit welcome renders only for newcomers, so its code loads on demand.
const SpeakerWelcomeModal = dynamic(
  () => import("@/components/nomination/welcome/PageWelcomeModals").then((m) => m.SpeakerWelcomeModal),
  { ssr: false },
);

const kolActivityFetcher = async (url: string) => {
  const response = await fetch(url);
  const result: ApiResponse<KOLActivityData> = await response.json();

  if (!response.ok || !result.success || !result.data) {
    throw new Error(result.error || "Failed to fetch activity data");
  }

  return result.data;
};

const getKolActivityActor = (activity: KOLActivity): UserIdentity | undefined => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return (activity as any).voter;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return (activity as any).fan;
    default:
      return undefined;
  }
};

const getKOLActivityTitleJSX = (activity: KOLActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      const voteActivity = activity as any;
      return `${generateDisplayName(voteActivity.voter)} voted for`;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      const favoriteActivity = activity as any;
      return `Favorited by ${generateDisplayName(favoriteActivity.fan)}`;
    default:
      return "Activity";
  }
};

const getKOLActivityDescription = (activity: KOLActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return (activity as any).podcast_name;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return "";
    default:
      return "";
  }
};

const getKOLActivityLink = (activity: KOLActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      const voteActivity = activity as any;
      return `/podcasts/${voteActivity.podcast_slug}`;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return "#";
    default:
      return "#";
  }
};

const getKOLActivityIcon = (activity: KOLActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return {
        icon: Wand2,
        iconColor: "text-dld-violet",
        iconBg: "bg-blue-100 dark:bg-blue-500/10",
      };
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return {
        icon: Star,
        iconColor: "text-yellow-500",
        iconBg: "bg-yellow-100 dark:bg-yellow-500/10",
      };
    default:
      return {
        icon: Podcast,
        iconColor: "text-dld-violet",
        iconBg: "bg-purple-100 dark:bg-purple-500/10",
      };
  }
};

const SPEAKER_SECTIONS: V3Section[] = [
  { id: "hero", label: "Overview" },
  { id: "topics", label: "Topics" },
  { id: "nominations", label: "Podcasts" },
  { id: "media", label: "Media" },
  { id: "dive-deeper", label: "Dive Deeper" },
  { id: "activity", label: "Activity" },
  { id: "fans", label: "Fans" },
  { id: "share", label: "Share" },
];

function StatLine({ value, one, many, hint }: { value: number; one: string; many: string; hint?: string }) {
  // A zero is left out, as on the podcast page: it reads as broken rather than as a fact worth the space.
  if (!value) return null;
  return (
    <span className="text-[14px] text-gray-500 dark:text-gray-400" title={hint}>
      <span className="font-author text-[20px] font-semibold tabular-nums text-gray-900 dark:text-white">{formatNumber(value)}</span> {value === 1 ? one : many}
    </span>
  );
}

function SpeakerRankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-xs font-bold text-gray-950">{rank}</span>;
  }
  if (rank === 2) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-gray-300 via-gray-100 to-gray-400 text-xs font-bold text-gray-950">{rank}</span>;
  }
  if (rank === 3) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-xs font-bold text-white">{rank}</span>;
  }
  return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-gray-100 text-xs font-bold text-gray-500 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400">{rank}</span>;
}

type SpeakerSocialChannel = { platform: string; label: string; href: string };

// Personal-brand social channels for specific speakers, keyed by canonical
// x_handle (lowercase, no "@"). Personal accounts only — not their podcast or
// company channels. Capped at 6 to fit the profile social row.
const HARDCODED_SPEAKER_SOCIALS: Record<string, SpeakerSocialChannel[]> = {
  joerogan: [
    { platform: "x", label: "X", href: "https://x.com/joerogan" },
    { platform: "instagram", label: "Instagram", href: "https://instagram.com/joerogan" },
    { platform: "youtube", label: "YouTube", href: "https://www.youtube.com/@joerogan" },
    { platform: "facebook", label: "Facebook", href: "https://facebook.com/JOEROGAN" },
    { platform: "website", label: "Website", href: "https://joerogan.com" },
  ],
  saylor: [
    { platform: "x", label: "X", href: "https://x.com/saylor" },
    { platform: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/mjsaylor/" },
    { platform: "youtube", label: "YouTube", href: "https://www.youtube.com/channel/UCeMr7Ji0skwzjp5D21BOO6Q" },
    { platform: "instagram", label: "Instagram", href: "https://www.instagram.com/michael_saylor" },
    { platform: "facebook", label: "Facebook", href: "https://www.facebook.com/Saylor" },
    { platform: "website", label: "Website", href: "https://www.michael.com" },
  ],
};

function SpeakerHeroV3({
  profile,
  profileName,
  isAdmin = false,
  customTitle = null,
  defaultName,
  onSaveTitle,
  stats,
  isFavorited,
  favoriteLoading,
  onVote,
  onFavorite,
  pledgeSummary,
  topShows,
  topShowsLoading,
  onOpenShows,
}: {
  profile: Profile;
  profileName: string;
  isAdmin?: boolean;
  customTitle?: string | null;
  defaultName?: string;
  onSaveTitle?: (newTitle: string | null) => Promise<boolean>;
  stats: {
    nominations: number;
    votes: number;
    fans: number;
    topics: number;
  };
  isFavorited: boolean;
  favoriteLoading: boolean;
  onVote: () => void;
  onFavorite: () => void;
  /**
   * Everything pledged behind this speaker across every show (P6a U4), or
   * null/undefined when there is none and while the read is in flight.
   *
   * NOT a stat cell. The three cells are a fixed 3-column grid whose dividers
   * encode that count, so a fourth would have to be a second row containing one
   * cell -- and it would be an empty labelled slot on every speaker page on the
   * platform, since no speaker has pledges. A line that is simply absent is the
   * honest shape (g146 is the sibling trap: a grid whose column count is encoded
   * twice).
   */
  pledgeSummary?: { total_amount_cents: number; nomination_count: number } | null;
  /** The three shows fans most want this person on, for the podium (best first). */
  topShows: PodiumItem[];
  topShowsLoading?: boolean;
  /** Down to the board of every show fans want them on. */
  onOpenShows: () => void;
}) {
  const [bioExpanded, setBioExpanded] = useState(false);

  // Admin inline title editing
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleEditValue, setTitleEditValue] = useState("");
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const placeholderName = defaultName ?? profileName;

  const handleTitleEditStart = () => {
    setTitleEditValue(customTitle || "");
    setIsEditingTitle(true);
  };
  const handleTitleEditCancel = () => {
    setIsEditingTitle(false);
  };
  const handleTitleEditSave = async () => {
    if (!onSaveTitle) return;
    const trimmed = titleEditValue.trim();
    // Empty or same-as-default clears the override (saves null).
    const newTitle = trimmed && trimmed !== placeholderName ? trimmed : null;
    setIsSavingTitle(true);
    const ok = await onSaveTitle(newTitle);
    setIsSavingTitle(false);
    if (ok) setIsEditingTitle(false);
  };
  const speakerHandle = profile.x_handle?.startsWith("@") ? profile.x_handle : profile.x_handle ? `@${profile.x_handle}` : null;
  const avatarUrl = getAvatarImageUrl(profile.image_url) || undefined;

  const canonicalHandle = (profile.x_handle ?? "").replace(/^@/, "").toLowerCase();
  // Seeded/admin-managed socials (profiles.social_links) take priority over the
  // hardcoded per-handle map and the auto-derived x/website fallback.
  const seededSocials = (profile.social_links ?? [])
    .filter((s) => s?.url?.trim())
    .map((s) => ({ platform: inferPlatformFromUrl(s.url), label: s.name || "Link", href: s.url }));
  const socialLinks: SpeakerSocialChannel[] = seededSocials.length
    ? seededSocials
    : HARDCODED_SPEAKER_SOCIALS[canonicalHandle] ?? [
        ...(speakerHandle ? [{ platform: "x", label: "X", href: `https://x.com/${speakerHandle.replace("@", "")}` }] : []),
        ...(profile.website ? [{ platform: "website", label: "Website", href: profile.website }] : []),
      ];

  // Hardcoded campaign-donation experiment for Lily Tang Williams (@lily4liberty).
  // Anedot's hosted form sends X-Frame-Options: SAMEORIGIN, so it can't be
  // iframed — the gold CTA opens it in a new tab instead.
  const isLilyCampaign = canonicalHandle === "lily4liberty";
  const handleDonateToCampaign = () => {
    captureEvent("donate_to_campaign:click", { x_handle: canonicalHandle, source: "profile_header" });
    window.open(
      "https://secure.anedot.com/d1c9ea5a-433a-4d4f-a932-0750f65e247b/d1a7f952-d522-46af-9d1b-2abe8dfaf9a8",
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="relative overflow-hidden py-6 sm:py-12">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:gap-8">
          <div className="flex shrink-0 flex-col items-center gap-3 md:items-start">
            <div className="relative">
              <div className="absolute -inset-3 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 opacity-25 blur-2xl" />
              <DesignAvatar
                src={avatarUrl || ""}
                alt={profileName}
                name={profileName}
                size="size-36 sm:size-44"
                variant="circle"
                isSpeaker
                className="relative shadow-2xl shadow-dld-gold2/10"
              />
            </div>

            <div className="flex w-full max-w-[176px] flex-wrap items-center justify-center gap-1.5">
              {socialLinks.slice(0, 6).map((social) => (
                <a
                  key={social.platform}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-gray-100 text-gray-500 transition-colors hover:text-gray-900 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400 dark:hover:bg-dld-white/10 dark:hover:text-white"
                  title={social.label}
                >
                  <SocialIcon platform={social.platform} />
                </a>
              ))}
              <button
                onClick={onFavorite}
                disabled={favoriteLoading}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 ${
                  isFavorited
                    ? "border-dld-gold2/40 bg-dld-gold2/10 text-dld-goldInk"
                    : "border-gray-200 bg-gray-100 text-gray-500 hover:text-gray-900 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400 dark:hover:bg-dld-white/10 dark:hover:text-white"
                }`}
                title={isFavorited ? "Unfavorite speaker" : "Favorite speaker"}
              >
                <Star className="h-4 w-4" fill={isFavorited ? "currentColor" : "none"} />
              </button>
            </div>
          </div>

          <div className="min-w-0 flex-1">
            
            {isAdmin && isEditingTitle ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={titleEditValue}
                  onChange={(e) => setTitleEditValue(e.target.value)}
                  placeholder={placeholderName}
                  className="w-full border-b-2 border-dld-violet/50 bg-transparent pb-1 font-author text-4xl font-bold leading-tight text-gray-900 outline-none focus:border-dld-violet dark:text-white sm:text-5xl"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleTitleEditSave();
                    if (e.key === "Escape") handleTitleEditCancel();
                  }}
                />
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTitleEditSave}
                    disabled={isSavingTitle}
                    className="flex items-center gap-1 rounded-lg bg-dld-violet px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-dld-violet/90 disabled:opacity-50"
                  >
                    {isSavingTitle ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                    Save
                  </button>
                  <button
                    onClick={handleTitleEditCancel}
                    disabled={isSavingTitle}
                    className="flex items-center gap-1 rounded-lg bg-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                  >
                    <X className="h-3 w-3" />
                    Cancel
                  </button>
                  <span className="text-xs text-gray-400">Empty = default name</span>
                </div>
              </div>
            ) : (
              <div className="group relative inline-block">
                <h1 className="font-author text-4xl font-bold leading-tight text-gray-900 dark:text-white sm:text-5xl">
                  {profileName}
                </h1>
                {isAdmin && onSaveTitle && (
                  <button
                    onClick={handleTitleEditStart}
                    className="absolute -right-8 top-1 rounded p-1 opacity-0 transition-opacity hover:bg-gray-200 group-hover:opacity-100 dark:hover:bg-gray-700"
                    title="Edit name"
                  >
                    <Pencil className="h-4 w-4 text-gray-400" />
                  </button>
                )}
              </div>
            )}
            {(profile.hosted_podcasts?.length ?? 0) > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                <Podcast className="h-3.5 w-3.5 text-dld-violet" />
                <span>
                  Hosts{" "}
                  {profile.hosted_podcasts!.map((show, i, all) => (
                    <React.Fragment key={show.id}>
                      {i > 0 && (i === all.length - 1 ? " & " : ", ")}
                      <Link
                        href={`/podcasts/${show.slug}`}
                        className="font-medium text-dld-violet underline-offset-2 hover:underline"
                      >
                        {show.name}
                      </Link>
                    </React.Fragment>
                  ))}
                </span>
              </p>
            )}

            {/* The speaker's taxonomy — profiles.categories + profiles.tags, flattened
                into ONE undifferentiated row by TaxonomyChips. This replaced a violet
                pill row built from the legacy profiles.fields + profiles.interests
                columns, which no seeding section writes: two chip rows of different
                colour in one hero read as two different kinds of fact, which is exactly
                the distinction the flattening exists to remove. */}
            <TaxonomyChips
              categories={profile.categories}
              tags={profile.tags}
              max={6}
              className="mt-4 gap-1.5"
            />

            <div className="mt-4 max-w-2xl">
              <p className={`text-sm leading-relaxed text-gray-700 dark:text-gray-300 ${bioExpanded ? "" : "line-clamp-3"}`}>
                {profile.bio || "Fans are building the signal for where this speaker should appear next."}
              </p>
              {profile.bio && profile.bio.length > 220 && (
                <button
                  onClick={() => setBioExpanded((value) => !value)}
                  className="mt-1 flex items-center gap-1 text-xs text-gray-500 transition-colors hover:text-gray-800 dark:hover:text-gray-300"
                >
                  {bioExpanded ? "Less" : "More"}
                </button>
              )}
              {/* The speaker's numbers, one line under the bio (2026-09-28). Hidden when every one is zero. */}
              <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 empty:hidden" data-hero-stats>
                <StatLine value={stats.nominations} one="show nominated on" many="shows nominated on" hint="Podcasts where fans want this speaker booked" />
                <StatLine value={stats.votes} one="vote" many="votes" hint="Community votes across all podcast nominations" />
                <StatLine value={stats.fans} one="fan" many="fans" hint="Unique fans backing this speaker" />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-3">
            <TopThreePodium
              kind="show"
              items={topShows}
              openLabel="See every show"
              loading={topShowsLoading}
              onOpen={onOpenShows}
            />
            <Button variant="primary" size="lg" className="md:!h-9 md:!text-base" onClick={onVote}>
              <ChevronUp className="h-4 w-4" />
              Vote for {profile.first_name || "Speaker"}
            </Button>
            {isLilyCampaign && (
              <button
                type="button"
                onClick={handleDonateToCampaign}
                className="group relative inline-flex h-12 items-center justify-center gap-2 overflow-hidden rounded-lg px-6 bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 font-author text-[15px] font-semibold text-dld-black ring-1 ring-dld-gold3/60 ring-offset-0 shadow-[0_4px_18px_-4px_rgba(255,204,95,0.55)] transition-all duration-200 hover:shadow-[0_6px_24px_-4px_rgba(255,204,95,0.75)] active:scale-[0.98] md:!h-9"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 -translate-x-full skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/55 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
                />
                <span className="relative z-10 flex items-center gap-2">
                  <Heart className="h-4 w-4" fill="currentColor" />
                  Donate to Campaign
                </span>
              </button>
            )}
            {/* Rally fans removed per review 2026-08-11: one primary action on
                the hero. Sharing lives on the nav's share icon, which opens the
                same modal this button did. */}
          </div>
        </div>


        {/* What fans have pledged behind this speaker (P6a U4). Mounts only when
            there is money: `pledgeSummary` is null when there is none and absent
            while the read is in flight, so nothing renders a frame around a zero.
            The figure comes from the ROUTE, not from summing the loaded board --
            that list paginates at twelve. */}
        {pledgeSummary && pledgeSummary.total_amount_cents > 0 && (
          <p className="mt-3 text-[13px] font-medium text-dld-goldInk dark:text-dld-gold2">
            {PLEDGE_DISCOVERY_COPY.speakerAggregate(
              formatCents(pledgeSummary.total_amount_cents),
              profileName,
              pledgeSummary.nomination_count,
            )}
          </p>
        )}

        {(profile.x_handle ?? "").replace(/^@/, "").toLowerCase() === "saylor" && (
          <div className="mt-8">
            <SaylorHeroCard />
          </div>
        )}
      </div>
    </div>
  );
}

function SpeakerNominationsSection({
  profile,
  nominations,
  searchTerm,
  setSearchTerm,
  sortBy,
  setSortBy,
  hasMore,
  isLoading,
  isLoadingMore,
  error,
  onRetry,
  totalCount,
  onLoadMore,
  onStartVote,
  onRequireAuth,
  onShare,
  onVoteChange,
  onShapeClick,
  onRallyClick,
  engagements,
  glowPodcastId = null,
}: {
  profile: Profile;
  nominations: PodcastNomination[];
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  sortBy: "rank" | "votes";
  setSortBy: (value: "rank" | "votes") => void;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: unknown;
  onRetry: () => void;
  totalCount: number;
  onLoadMore: () => void;
  onStartVote: () => void;
  onRequireAuth: () => void;
  onShare: (nomination: PodcastNomination) => void;
  onVoteChange: () => void;
  onShapeClick: (nomination: PodcastNomination) => void;
  onRallyClick: (nomination: PodcastNomination) => void;
  engagements: Map<string, boolean>;
  /** The show a vote just landed on (hooks/useJustVoted.ts): its row glows and its count pops. */
  glowPodcastId?: string | null;
}) {
  // One engage modal for the whole board (see NominationRowVoteButton on why it
  // can't live inside a row), plus a latch so a row settles the moment its
  // deferred vote commits rather than a signatures-read round-trip later.
  const [justVotedFor, setJustVotedFor] = useState<Set<string>>(new Set());
  const quickVoteEngage = useEngageQuickVote({
    onVoteSuccess: (target) => {
      const key = votedKey(target);
      if (key) setJustVotedFor((prev) => new Set(prev).add(key));
      onVoteChange();
    },
  });

  /*
   * This board varies the podcast, not the speaker — the speaker is whoever's page
   * this is.
   *
   * It used to fall back to `{ id: nomination.podcast_id }` when the row carried no
   * embedded podcast, which was harmless while the vote only needed an id. It is not
   * any more: the flow's quick entry LOCKS the pair, and a show with no slug and no
   * name does not adapt, so a fan who pressed one show's Vote button would land on a
   * picker asking which show they meant. The builder is shared with the podcast
   * page's board so the two cannot drift about it.
   */
  const toTarget = (nomination: PodcastNomination): SignatureTarget =>
    speakerBoardVoteTarget(profile, nomination);
  const rowIdentifier = profile.slug ?? profile.x_handle?.replace(/^@/, "").toLowerCase() ?? "";

  const top3 = nominations.slice(0, 3);
  const showInitialLoading = isLoading && nominations.length === 0;
  const showError = !!error && nominations.length === 0 && !isLoading;

  return (
    <V3SectionHeader
      title={`Where Fans Want ${profile.first_name || "This Speaker"} Next`}
      subtitle="A live leaderboard of shows where community demand is already forming"
      rightContent={
        <Button variant="primary" size="sm" className="!h-9 px-4 text-sm" onClick={onStartVote}>
          Vote
        </Button>
      }
    >
      {showInitialLoading && (
        <NominationLeaderboardSkeleton count={5} />
      )}

      {showError && (
        <div
          role="alert"
          className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50/60 px-6 py-8 text-center dark:border-red-900/40 dark:bg-red-950/20"
        >
          <AlertTriangle className="h-5 w-5 text-red-500 dark:text-red-400" aria-hidden />
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              We couldn&apos;t load the leaderboard
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Something went wrong fetching nominations. Please try again.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}

      {!showInitialLoading && !showError && (
        <>
      {top3.length === 3 && (
        <div className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.02] dark:backdrop-blur-sm">
          <div className="h-px animate-pulse bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent" />
          <div className="px-5 pb-3 pt-4">
            <p className="text-base font-semibold leading-tight text-gray-900 dark:text-white">The Frontrunners</p>
            <p className="mt-0.5 text-xs text-gray-500">Top podcasts competing for this guest signal</p>
          </div>
          <div className="grid grid-cols-3 items-end gap-2 px-4 pb-5">
            {[top3[1], top3[0], top3[2]].map((nomination) => {
              const rank = nominations.indexOf(nomination) + 1;
              const podcast = nomination.podcast;
              const barHeight = rank === 1 ? "h-24" : rank === 2 ? "h-16" : "h-12";
              return (
                <Link
                  key={`${nomination.podcast_id}-${nomination.x_handle}-podium`}
                  href={generatePodGuestUrl(podcast?.slug, nomination.slug || nomination.x_handle) || generatePodcastUrl(podcast?.slug) || "#"}
                  className="group flex flex-col items-center"
                >
                  <PodcastImage
                    src={getAvatarImageUrl(podcast?.image_url) || ""}
                    alt={podcast?.name || "Podcast"}
                    width={64}
                    height={64}
                    className="h-14 w-14 rounded-xl object-cover shadow-lg transition-transform group-hover:scale-105"
                  />
                  <p className="mt-2 max-w-[92px] truncate text-center text-xs font-semibold text-gray-900 dark:text-white">
                    {podcast?.name || "Podcast"}
                  </p>
                  <p className="mb-2 text-[11px] text-dld-goldInk">{formatNumber(nomination.votes_count || 0)} votes</p>
                  <div className={`w-full max-w-28 rounded-t-md border-x border-t border-dld-gold2/30 bg-gradient-to-b from-dld-gold2/20 to-dld-gold2/5 ${barHeight}`} />
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center gap-1.5">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search podcasts..."
            className="h-9 w-full rounded-lg border border-gray-200 bg-gray-50 pl-8 pr-3 text-sm text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-dld-violet/50 dark:border-dld-white/10 dark:bg-dld-white/[0.06] dark:text-white"
          />
        </div>
        <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
          {(["rank", "votes"] as const).map((option) => (
            <button
              key={option}
              onClick={() => setSortBy(option)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                sortBy === option
                  ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-gray-300"
              }`}
            >
              {option === "rank" ? "Top" : "Votes"}
            </button>
          ))}
        </div>
      </div>

      <div className="hidden overflow-hidden rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm md:block">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 dark:border-dld-white/5 dark:bg-dld-white/[0.02]">
              <th className="w-12 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">#</th>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Podcast</th>
              <th className="w-24 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Votes</th>
              <th className="w-40 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Recent Fans</th>
              <th className="w-36 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
            {nominations.map((nomination, index) => {
              const podcast = nomination.podcast;
              const voters = Array.isArray(nomination.votes) ? nomination.votes : [];
              const voteCount = nomination.votes_count || voters.length;
              return (
                <tr
                  key={`${nomination.podcast_id}-${nomination.x_handle}`}
                  data-vote-glow={glowPodcastId === nomination.podcast_id || undefined}
                  className={`transition-colors hover:bg-gray-50 dark:hover:bg-dld-white/[0.02]${glowPodcastId === nomination.podcast_id ? " motion-safe:animate-vote-glow" : ""}`}
                >
                  <td className="px-4 py-3"><SpeakerRankBadge rank={index + 1} /></td>
                  <td className="px-4 py-3">
                    <Link href={generatePodGuestUrl(podcast?.slug, nomination.x_handle) || "#"} className="flex items-center gap-3">
                      <PodcastImage src={getAvatarImageUrl(podcast?.image_url) || ""} alt={podcast?.name || "Podcast"} width={48} height={48} className="h-12 w-12 rounded-lg object-cover" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{podcast?.name || "Unnamed Podcast"}</p>
                      </div>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span
                      data-board-votes
                      className={`inline-block text-sm font-semibold text-gray-900 dark:text-white${glowPodcastId === nomination.podcast_id ? " motion-safe:animate-vote-pop" : ""}`}
                    >
                      {formatNumber(voteCount)}
                    </span>
                    {/* The pledge position sits UNDER the vote count rather than in
                        its own column: a column reserves header space on every
                        speaker board for a figure almost no row has, which is the
                        empty labelled slot the display law forbids. Absent at zero
                        -- the chip owns that guard (P6a U4). */}
                    <NominationMoneyBadges
                      podcastId={nomination.podcast_id}
                      xHandle={nomination.x_handle || null}
                      pledgeTotalCents={nomination.pledge_total_cents}
                      boostTotalCents={nomination.boost_total_cents}
                      className="mt-0.5 justify-end"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end">
                      {voters.length > 0 ? (
                        <div className="flex items-center">
                          {/* House fan stack (HexagonFanStack). Light takes the
                              --fan-stack-gap default (this card reads as paper);
                              dark is the card's own lifted white/3% panel, which
                              the page-level default would miss. */}
                          <HexagonFanStack
                            fans={voters.slice(0, 4).map((vote, voteIndex) => ({
                              id: vote.id || voteIndex,
                              name: generateDisplayName(vote.voter),
                              imageUrl: vote.voter?.image_url,
                            }))}
                            size={28}
                            className="dark:[--fan-stack-gap:#15121d]"
                            ariaLabel="Fans who voted"
                          />
                          {voteCount > 4 && <span className="ml-1.5 text-sm font-semibold text-gray-500">+{voteCount - 4}</span>}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-500">No fans yet</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end">
                      <NominationRowVoteButton
                        podcastId={nomination.podcast_id}
                        nomineeIdentifier={rowIdentifier}
                        justVoted={justVotedFor.has(nominationVoteKey(nomination.podcast_id, rowIdentifier))}
                        onVote={() => quickVoteEngage.trigger(toTarget(nomination))}
                        onRequireAuth={onRequireAuth}
                        onShape={() => onShapeClick(nomination)}
                        onRally={() => onRallyClick(nomination)}
                        hasEngagedWithTopics={engagements.get(`${nomination.podcast_id}:${profile.x_handle}`)}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 md:hidden">
        {nominations.map((nomination, index) => {
          const podcast = nomination.podcast;
          const voters = Array.isArray(nomination.votes) ? nomination.votes : [];
          const voteCount = nomination.votes_count || voters.length;
          return (
            <div
              key={`${nomination.podcast_id}-${nomination.x_handle}-mobile`}
              data-vote-glow={glowPodcastId === nomination.podcast_id || undefined}
              className={`flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:hover:bg-dld-white/[0.05]${glowPodcastId === nomination.podcast_id ? " motion-safe:animate-vote-glow" : ""}`}
            >
              <Link href={generatePodGuestUrl(podcast?.slug, nomination.x_handle) || "#"} className="flex min-w-0 flex-1 items-center gap-3">
                <SpeakerRankBadge rank={index + 1} />
                <PodcastImage src={getAvatarImageUrl(podcast?.image_url) || ""} alt={podcast?.name || "Podcast"} width={44} height={44} className="h-11 w-11 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{podcast?.name || "Unnamed Podcast"}</p>
                  <p className="text-xs text-gray-500">{formatNumber(voteCount)} {voteCount === 1 ? "vote" : "votes"}</p>
                  {/* Same chip, same guard (P6a U4). */}
                  <NominationMoneyBadges
                    podcastId={nomination.podcast_id}
                    xHandle={nomination.x_handle || null}
                    pledgeTotalCents={nomination.pledge_total_cents}
                    boostTotalCents={nomination.boost_total_cents}
                  />
                </div>
              </Link>
              <button
                onClick={(event) => {
                  onShare(nomination);
                }}
                className="p-1 text-gray-400 transition-colors hover:text-dld-violet"
                aria-label="Share nomination"
              >
                <Share className="h-3.5 w-3.5" />
              </button>
              <NominationRowVoteButton
                podcastId={nomination.podcast_id}
                nomineeIdentifier={rowIdentifier}
                justVoted={justVotedFor.has(nominationVoteKey(nomination.podcast_id, rowIdentifier))}
                onVote={() => quickVoteEngage.trigger(toTarget(nomination))}
                onRequireAuth={onRequireAuth}
                onShape={() => onShapeClick(nomination)}
                onRally={() => onRallyClick(nomination)}
                hasEngagedWithTopics={engagements.get(`${nomination.podcast_id}:${profile.x_handle}`)}
              />
            </div>
          );
        })}
      </div>

      {(hasMore || isLoadingMore) && (
        <div className="mt-4 flex justify-center">
          <button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-5 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-60 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:text-gray-300 dark:hover:bg-dld-white/[0.06] dark:hover:text-white"
          >
            {isLoadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isLoadingMore ? "Loading..." : "Load More"}
          </button>
        </div>
      )}

      <p className="mt-4 text-center text-sm text-gray-500 dark:text-gray-400">
        Showing {nominations.length} of {totalCount} nominations
      </p>
        </>
      )}

      {/* Once, outside every row — see NominationRowVoteButton on portal events. */}
      {quickVoteEngage.modal}
    </V3SectionHeader>
  );
}

function TopFansSection({ fans }: { fans: any[] }) {
  return (
    <V3SectionHeader title="Featured Fans" subtitle="People repeatedly backing this speaker across podcast nominations">
      {fans.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 dark:border-dld-white/5 dark:bg-dld-white/[0.02]">
                <th className="w-12 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">#</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Fan</th>
                <th className="w-28 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Signatures</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
              {fans.map((fan, index) => {
                const fanName = fan.is_public ? fan.display_name : "Anonymous";
                return (
                  <tr key={fan.signer_id || `fan-${index}`} className="transition-colors hover:bg-gray-50 dark:hover:bg-dld-white/[0.02]">
                    <td className="px-4 py-3"><SpeakerRankBadge rank={index + 1} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <HexagonVoterAvatar src={getAvatarImageUrl(fan.signer?.image_url)} alt={fanName} initials={getInitials(fanName)} size="sm" />
                        <div>
                          <p className="text-sm font-medium text-gray-900 dark:text-white">{fanName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="text-sm font-bold text-dld-violet">{formatNumber(fan.signature_count || 0)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 py-12 text-center dark:border-white/[0.06]">
          <Users className="h-8 w-8 text-gray-400 dark:text-gray-600" />
          <p className="text-sm text-gray-400 dark:text-gray-600">No fans yet</p>
        </div>
      )}
    </V3SectionHeader>
  );
}

interface KOLProfileViewProps {
  profile: Profile;
  onProfileUpdate?: (updatedProfile: Profile) => void;
  initialProfileMedia?: any[];
  initialProfileLinks?: PodcastEmbeddedMedia[];
}

export const KOLProfileView: React.FC<KOLProfileViewProps> = ({ profile, onProfileUpdate, initialProfileMedia = [], initialProfileLinks = [] }) => {
  const router = useRouter();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [selectedNominee, setSelectedNominee] = useState<PodcastNomination | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSpeakerShareModal, setShowSpeakerShareModal] = useState(false);  // header "Share" button
  const [showVoteModal, setShowVoteModal] = useState(false);
  /* One answer for every pledging surface on this page (`lib/pledging/pledgingUi`). */
  const pledgingUi = usePledgingUiEnabled();
  const [showAtomicTopics, setShowAtomicTopics] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<"rank" | "votes">("rank");
  const [activeSection, setActiveSection] = useState("hero");
  const activeSectionRef = useRef("hero");
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const scrollIgnoreRef = useRef(false);
  const scrollIgnoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Pagination state for nominations
  const ITEMS_PER_PAGE = 12;
  const [page, setPage] = useState(1);
  const [allNominations, setAllNominations] = useState<PodcastNomination[]>([]);

  // Confetti state
  const [showConfetti, setShowConfetti] = useState(false);
  const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });

  // Window dimensions for confetti
  useEffect(() => {
    const updateDimensions = () => {
      setWindowDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  // Auth state
  const { userInfo, userSignedIn } = useAuthState();
  const { accessToken } = useAccessToken();
  // Admin controls, off while the admin is viewing the page as a fan.
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = !!(userSignedIn && adminControls);
  // A claimed speaker profile shares the signed-in user's profile id, same
  // check ProfileLayout's analytics call and FanProfileView both use.
  const isProfileOwner = userInfo?.id === profile.id;
  const logout = useLogout();

  // Auto-seed this speaker's categories/tags on mount if either is missing — the
  // speaker-only scope of the same pipeline that seeds topics on the nomination and
  // podcast pages. There's no standalone-speaker topics concept, so `existingTopics`
  // is always empty and `podcastId` is deliberately omitted (see hooks/useAutoSeedMissingInfo).
  useAutoSeedMissingInfo({
    profileId: profile.id,
    existingTopics: [],
    isLoadingExisting: false,
    taxonomyLikelySatisfied: isTaxonomySatisfied(profile.categories, profile.tags),
  });

  // Admin-editable display-name override (custom_title). The name shown on the
  // page heading, SEO title, and default share image all derive from this.
  // Seed from the profile and re-sync when SSR/SWR delivers a new profile.
  const [localCustomTitle, setLocalCustomTitle] = useState<string | null>(profile.custom_title ?? null);
  useEffect(() => {
    setLocalCustomTitle(profile.custom_title ?? null);
  }, [profile.custom_title]);

  // Admin-replaced speaker photo override. Null until an admin uploads a new
  // photo via "Replace photo" — set to a cache-busted URL so the
  // default share image regenerates with the new photo immediately instead of
  // waiting for profile.image_url to refresh (this page is ISR, see g30).
  const [localSpeakerImageUrl, setLocalSpeakerImageUrl] = useState<string | null>(null);
  useEffect(() => {
    setLocalSpeakerImageUrl(null);
  }, [profile.image_url]);

  // The name derived purely from first/last/handle (no override) — used as the
  // edit placeholder and to know what "empty = default" resolves to.
  const defaultProfileName = useMemo(
    () => generateDisplayName({ ...profile, custom_title: null }),
    [profile],
  );

  const handleSaveCustomTitle = useCallback(
    async (newTitle: string | null): Promise<boolean> => {
      if (!accessToken) {
        toast({ title: "Authentication required", variant: "destructive" });
        return false;
      }
      const identifier =
        profile.username || profile.slug || profile.x_handle?.replace(/^@/, "");
      if (!identifier) {
        toast({ title: "Cannot edit: profile has no URL identifier", variant: "destructive" });
        return false;
      }
      try {
        const res = await fetch(`/api/v2/profiles/${encodeURIComponent(identifier)}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ custom_title: newTitle }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || data.error || "Failed to save");
        setLocalCustomTitle(newTitle);
        toast({ title: "Name updated" });
        return true;
      } catch (err) {
        console.error("Failed to update speaker title:", err);
        toast({ title: "Failed to update name", variant: "destructive" });
        return false;
      }
    },
    [accessToken, profile.username, profile.slug, profile.x_handle],
  );

  // Fetch speaker nominations with pagination (signatures-based)
  const {
    nominations: fetchedNominations,
    isLoading: nominationsLoading,
    error: nominationsError,
    mutate: mutateNominations,
    pledgeSummary: speakerPledgeSummary,
  } = useSpeakerNominations({
    // Slug-first identifier — the speaker routes resolve slug-or-handle, and
    // X-less speakers only have a slug.
    xHandle: profile.slug || profile.x_handle || undefined,
    page,
    limit: ITEMS_PER_PAGE,
    limitSignatures: 5,
    includeSignatures: true,
    includePodcast: true,
  });

  // Fetch speaker stats (signatures-based)
  const {
    stats: speakerStats,
    isLoading: speakerStatsLoading,
    activeNominations: totalPodcastsCount,
    totalSignatures: totalVotesCount,
    fanCount: totalVotersCount,
    mutate: mutateSpeakerStats
  } = useSpeakerStats({
    // Slug-first identifier — the speaker routes resolve slug-or-handle, and
    // X-less speakers only have a slug.
    xHandle: profile.slug || profile.x_handle || undefined,
  });

  // Fetch top fans (signatures-based)
  const {
    fans: topFans,
    isLoading: topFansLoading,
    mutate: mutateTopFans
  } = useSpeakerTopFans({
    // Slug-first identifier — the speaker routes resolve slug-or-handle, and
    // X-less speakers only have a slug.
    xHandle: profile.slug || profile.x_handle || undefined,
    limit: 10,
  });

  // A vote for this person cast anywhere on the page (Spin, Swipe, the board's own buttons) lands on the board at
  // once: the show's count steps up and its row glows, then the board and the stats refetch. A vote that started a
  // nomination on a new show adds that row.
  const allNominationsRef = useRef(allNominations);
  allNominationsRef.current = allNominations;
  const { voted: justVoted, glowKey: voteGlowPodcastId } = useJustVoted({
    keyOf: (cast) => {
      const handle = profile.x_handle ? `@${profile.x_handle.replace(/^@/, "").toLowerCase()}` : null;
      const mine = (!!cast.nomineeSlug && cast.nomineeSlug === profile.slug) || (!!handle && cast.nomineeXHandle === handle);
      return mine ? cast.podcastId : null;
    },
    countOf: (podcastId) => allNominationsRef.current.find((n) => n.podcast_id === podcastId)?.votes_count ?? null,
    refresh: () => {
      mutateNominations();
      mutateSpeakerStats();
      mutateTopFans();
    },
  });
  const boardNominations = useMemo(
    () => withJustVotedShows(allNominations, justVoted, profile, userInfo),
    [allNominations, justVoted, profile, userInfo]
  );

  // Fetch activity data
  const activityUsername =
    profile?.username ||
    profile?.slug ||
    (profile?.x_handle ? profile.x_handle.replace(/^@/, "") : undefined);

  const {
    data: activityData,
    error: activityError,
    isLoading: isActivityLoading,
  } = useSWR<KOLActivityData>(
    activityUsername
      ? `/api/v2/profiles/${encodeURIComponent(activityUsername)}/activity`
      : null,
    kolActivityFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 120000,
      focusThrottleInterval: 180000,
      errorRetryCount: 2,
      errorRetryInterval: 3000,
    }
  );

  const kolActivityFeed: KOLActivity[] = activityData?.unified_activity_feed || [];
  // The podium: the three shows fans most want this person on, from the board's loaded rows.
  const topShows = useMemo<PodiumItem[]>(
    () =>
      pickTopThree(boardNominations.filter((n) => n.podcast?.name), (n) => n.votes_count ?? 0).map((n) => ({
        key: n.podcast_id,
        name: n.podcast?.name ?? "",
        imageUrl: n.podcast?.image_url ?? null,
        votes: n.votes_count ?? 0,
      })),
    [boardNominations]
  );

  const heroActivityItems = useMemo<V3Activity[]>(() => (
    kolActivityFeed.slice(0, 16).map((activity) => {
      const actor = getKolActivityActor(activity);
      const named = actor ? generateDisplayName(actor) : "";
      // A fan with no name on record reads as "A fan", never "Unknown" or "Someone" on the live band.
      const actorName = named && named !== "Unknown" ? named : "A fan";
      const description = getKOLActivityDescription(activity);
      return {
        id: activity.activity_id,
        type: activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE ? "vote" : "share",
        actor: {
          name: actorName,
          handle: actor?.x_handle || "",
          avatar: actor?.image_url || "",
        },
        target: description || profile.first_name || "this speaker",
        detail: description,
        // The raw timestamp: the ticker formats it itself (TimeAgoDisplay) and the live band reads its age. A
        // "Sep 12" string parses as the year 2001, which is how the ticker used to read "25 years ago".
        createdAt: activity.activity_timestamp,
      };
    })
  ), [kolActivityFeed, profile.first_name]);

  // KOL favorite hook
  const {
    isFavorited,
    isLoading: isFavoriteLoading,
    toggleFavorite
  } = useKOLFavorite(profile.slug || profile.x_handle || "");

  useEffect(() => {
    const updateActiveSection = () => {
      if (scrollIgnoreRef.current) return;
      const refLine = window.innerHeight / 3;
      let bestId = "hero";
      let bestTop = -Infinity;
      sectionRefs.current.forEach((el, id) => {
        if (!el.offsetParent) return;
        const top = el.getBoundingClientRect().top;
        if (top <= refLine && top > bestTop) {
          bestTop = top;
          bestId = id;
        }
      });
      if (bestId !== activeSectionRef.current) {
        activeSectionRef.current = bestId;
        setActiveSection(bestId);
      }
    };

    const desktopEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const desktopContainer = desktopEl && desktopEl.clientHeight > 0 ? desktopEl : null;
    desktopContainer?.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("scroll", updateActiveSection, { passive: true, capture: true });
    updateActiveSection();

    return () => {
      desktopContainer?.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("scroll", updateActiveSection, true);
    };
  }, []);

  const registerRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) {
      sectionRefs.current.set(id, el);
    } else {
      sectionRefs.current.delete(id);
    }
  }, []);

  const handleSectionClick = useCallback((sectionId: string) => {
    const el = sectionRefs.current.get(sectionId);
    if (!el) return;

    activeSectionRef.current = sectionId;
    setActiveSection(sectionId);
    scrollIgnoreRef.current = true;
    if (scrollIgnoreTimerRef.current) clearTimeout(scrollIgnoreTimerRef.current);
    scrollIgnoreTimerRef.current = setTimeout(() => {
      scrollIgnoreRef.current = false;
    }, 800);

    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const container = scrollEl && scrollEl.clientHeight > 0 ? scrollEl : null;
    if (container) {
      const stickyOffset = 140;
      const offsetTop =
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        stickyOffset;
      container.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // Fetch campaigns where this speaker has been nominated
  const {
    campaigns: speakerCampaigns,
    isLoading: campaignsLoading,
    voteSpeaker,
  } = useSpeakerCampaigns(profile.x_handle);

  // Speaker-scoped embedded media — keep an SWR hook so admin edits in the
  // section's manage-media dropdown refetch instead of staying on stale SSR.
  const speakerMediaXHandle = profile.x_handle
    ? (profile.x_handle.startsWith("@") ? profile.x_handle : `@${profile.x_handle}`)
    : undefined;
  const {
    media: speakerEmbeddedMedia,
    mutate: mutateSpeakerEmbeddedMedia,
  } = useEmbeddedMedia({
    xHandle: speakerMediaXHandle,
    assetType: "media",
    showOnNomination: false,
    showOnSpeaker: true,
    fallbackData: initialProfileMedia,
  });

  // The speaker's sd.jpg is ensured on the server (services/shareImages); this
  // parked Pages copy no longer mints it in the browser.

  // Topic engagement hook for 3-state button
  const nominationKeys = useMemo(() =>
    allNominations.map((nom: PodcastNomination) => ({
      podcastId: nom.podcast_id!,
      speakerXHandle: profile.x_handle || ""
    })),
    [allNominations, profile.x_handle]
  );

  const { engagements, setEngaged, mutate: mutateEngagements } = useTopicEngagement({
    nominations: nominationKeys,
    enabled: userSignedIn && nominationKeys.length > 0
  });

  // Append nominations when fetched (for pagination) - deduplicate to prevent duplicates
  // Map signatures to votes format for backwards compatibility with the board rows
  useEffect(() => {
    if (fetchedNominations?.length) {
      // Map signatures to votes format for backwards compatibility
      const mappedNominations = fetchedNominations.map((nom: any) => ({
        ...nom,
        // Every nomination here belongs to the page's speaker — stamp the
        // canonical identity so links/vote hooks work for X-less speakers.
        slug: nom.slug ?? profile.slug ?? null,
        nominee: nom.nominee ?? profile,
        // Map signatures to votes format for the board rows
        votes: (nom.signatures || []).map((sig: any) => ({
          id: sig.id,
          voter_id: sig.signer_id,
          voter: sig.signer ? {
            id: sig.signer.id,
            image_url: sig.signer.image_url,
            x_handle: sig.signer.x_handle,
            first_name: sig.signer.first_name,
            last_name: sig.signer.last_name,
          } : {
            id: sig.signer_id,
            first_name: sig.first_name,
            last_name: sig.last_name,
          },
          comment: sig.comment,
          created_at: sig.created_at,
        })),
      }));

      if (page === 1) {
        setAllNominations(mappedNominations);
      } else {
        setAllNominations(prev => {
          const existingKeys = new Set(
            prev.map(n => `${n.podcast_id}:${n.x_handle}`)
          );
          const newItems = mappedNominations.filter(
            (n: PodcastNomination) => !existingKeys.has(`${n.podcast_id}:${n.x_handle}`)
          );
          return [...prev, ...newItems];
        });
      }
    } else if (page === 1) {
      setAllNominations([]);
    }
  }, [fetchedNominations, page, profile]);

  // Reset pagination when search term changes
  useEffect(() => {
    setPage(1);
    setAllNominations([]);
  }, [searchTerm]);

  // Has more nominations to load
  const hasMoreNominations = fetchedNominations?.length === ITEMS_PER_PAGE;

  // Confetti handler
  const handleVoteConfetti = useCallback(() => {
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 4000);
  }, []);

  // Shape button handler (opens AtomicTopics)
  const handleShapeClick = useCallback((nomination: PodcastNomination) => {
    setSelectedNominee(nomination);
    setShowAtomicTopics(true);
  }, []);

  // Rally button handler (opens share modal)
  const handleRallyClick = useCallback((nomination: PodcastNomination) => {
    setSelectedNominee(nomination);
    setShowShareModal(true);
  }, []);

  // Handle engagement change from AtomicTopics (uses selectedNominee)
  const handleEngagementChange = useCallback(() => {
    if (selectedNominee?.podcast_id && profile.x_handle) {
      setEngaged(selectedNominee.podcast_id, profile.x_handle);
    }
  }, [setEngaged, selectedNominee, profile.x_handle]);

  // Filter and sort nominations
  const filteredNominations = boardNominations.filter((nom: PodcastNomination) => {
    const name = nom.podcast?.name || "";
    return name.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const sortedNominations = [...filteredNominations].sort((a, b) => {
    const aVotes = a.votes_count || 0;
    const bVotes = b.votes_count || 0;
    if (sortBy === "rank") return bVotes - aVotes;
    return bVotes - aVotes;
  });

  const showAuthDialogForAction = () => {
    setShowAuthDialog(true);
  };

  // Favorite entry point for both the hero star and the section nav. Gate on
  // auth (open the login dialog instead of erroring), and never forward the
  // click event into toggleFavorite — its first arg is `comment`, so passing
  // a MouseEvent makes the API body JSON.stringify a circular SVG fiber.
  const handleFavoriteClick = () => {
    if (!userSignedIn || !userInfo) {
      setShowAuthDialog(true);
      return;
    }
    void toggleFavorite();
  };

  const profileName = (localCustomTitle && localCustomTitle.trim()) || defaultProfileName;

  // ── Admin Hub ──────────────────────────────────────────────────────────────
  // The hub's Tools section opens the pencil's own modals, so the pencil hands us
  // its host on mount (`setState` is the stable identity the prop requires). The
  // entity carries the freshly uploaded photo when there is one, so the hub's mark
  // does not disagree with the hero above it.
  const [adminToolHost, setAdminToolHost] = useState<HubToolHost | null>(null);
  const adminHubEntity = useMemo(
    () =>
      speakerHubEntity({
        id: profile.id,
        slug: profile.slug,
        name: profileName,
        xHandle: profile.x_handle,
        imageUrl: localSpeakerImageUrl ?? profile.image_url,
      }),
    [profile.id, profile.slug, profile.x_handle, profile.image_url, profileName, localSpeakerImageUrl],
  );

  // Admin-configured section visibility/order (profiles.page_config.sections —
  // see lib/profile/sections.ts). `hero` isn't in the manifest (pinned first,
  // same as podcast/nomination); the other 6 regions render in flex `order`
  // (+1 so they always sort after hero's implicit order 0), each additionally
  // gated by its own existing content-presence check. Per-section title
  // overrides are stored (editable in the Manage modal) but not yet rendered on
  // the live page — see docs/tech-debt.md.
  const speakerLayoutRows = useMemo(
    () => buildSpeakerLayoutRows(profile.page_config?.sections),
    [profile.page_config],
  );
  const speakerLayoutById = useMemo(
    () => new Map(speakerLayoutRows.map((r) => [r.id, r])),
    [speakerLayoutRows],
  );
  const isRegionVisible = (id: SpeakerSectionId) => speakerLayoutById.get(id)?.visible !== false;
  const regionOrder = (id: SpeakerSectionId) => (speakerLayoutById.get(id)?.order ?? 0) + 1;
  // The speaker, as the share section's subject. The slug is the canonical URL
  // key (every profile has one); the handle is the legacy fallback and is what
  // the momentum window is measured with, so both travel.
  const shareSubject = useMemo<ShareSubject | null>(
    () =>
      profile.slug || profile.x_handle
        ? {
            kind: "speaker",
            profileId: profile.id,
            slug: profile.slug,
            xHandle: profile.x_handle,
            name: profileName,
            // Raw column on purpose: the register resolves a bare filename
            // against the avatars bucket before proxying (g66).
            imageUrl: localSpeakerImageUrl ?? profile.image_url,
          }
        : null,
    [profile.id, profile.slug, profile.x_handle, profile.image_url, profileName, localSpeakerImageUrl],
  );
  const totalTopicCount = speakerCampaigns.reduce((count: number, campaign: any) => (
    count + (Array.isArray(campaign?.topics) ? campaign.topics.length : 0)
  ), 0);

  // First-visit welcome (Brian, 2026-09-28): once on the first speaker page this browser
  // opens. pageWelcomeLogic.ts owns the rules and the copy; usePageWelcome owns the timing.
  // It waits for the stats, the activity and the topic campaigns, so the modal never opens
  // on a placeholder 0 and nothing moves inside it once open.
  const pageWelcome = usePageWelcome({
    kind: "speaker",
    ready: !isFavoriteLoading && !speakerStatsLoading && !isActivityLoading && !campaignsLoading,
    isAdmin,
    isInvolved: isFavorited || isProfileOwner,
    voteCount: speakerStats ? totalVotesCount : null,
    profileId: profile.id,
  });
  // Votes only, dated by the raw timestamp: the hero feed's rows carry a display date
  // ("Sep 28") and file a favorite as a share.
  const welcomeActivities = useMemo<V3Activity[]>(
    () =>
      (activityData?.unified_activity_feed ?? [])
        .filter((activity) => activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE)
        .map((activity) => {
          const actor = getKolActivityActor(activity);
          return {
            id: activity.activity_id,
            type: "vote" as const,
            actor: {
              name: actor ? generateDisplayName(actor) : "Someone",
              handle: actor?.x_handle || "",
              avatar: actor?.image_url || "",
            },
            createdAt: activity.activity_timestamp ?? "",
          };
        }),
    [activityData],
  );
  const welcomeAskAvailable = !!profile.x_handle && speakerCampaigns.length > 0 && isRegionVisible("topics");
  const welcomeBoardAvailable = isRegionVisible("nominations");
  const welcomeModel = useMemo(() => {
    if (!pageWelcome.source) return null;
    return buildSpeakerWelcome({
      speakerName: profileName,
      speakerFirstName: profile.first_name || "",
      voteCount: speakerStats ? totalVotesCount : null,
      showCount: speakerStats ? totalPodcastsCount : null,
      fanCount: speakerStats ? totalVotersCount : null,
      askAvailable: welcomeAskAvailable,
      boardAvailable: welcomeBoardAvailable,
      activities: welcomeActivities,
      nowMs: Date.now(),
    });
  }, [
    pageWelcome.source,
    profileName,
    profile.first_name,
    speakerStats,
    totalVotesCount,
    totalPodcastsCount,
    totalVotersCount,
    welcomeAskAvailable,
    welcomeBoardAvailable,
    welcomeActivities,
  ]);

  return (
    <TooltipProvider delayDuration={200}>
    <div className="min-h-screen overflow-x-clip bg-white text-gray-900 dark:bg-[#0e0b16] dark:text-white">
      <V3SectionNav
        sections={SPEAKER_SECTIONS.filter((section) => {
          if (section.id === "media") return initialProfileMedia.length > 0;
          if (section.id === "dive-deeper") return initialProfileLinks.length > 0;
          if (section.id === "topics") return !!profile.x_handle && (speakerCampaigns.length > 0 || campaignsLoading);
          // The one pill gated on the layout: an admin who hides the share
          // section must not be left with a pill that scrolls to nothing.
          if (section.id === "share") return isRegionVisible("share") && !!shareSubject;
          return true;
        })}
        activeSection={activeSection}
        onSectionClick={handleSectionClick}
        onShare={() => setShowSpeakerShareModal(true)}
        isFavorited={isFavorited}
        onFavoriteClick={handleFavoriteClick}
        favoriteLoading={isFavoriteLoading}
        backHref="/speakers"
        backLabel="Back to Speakers"
        favoriteLabel="Favorite speaker"
        unfavoriteLabel="Unfavorite speaker"
        shareLabel="Share speaker"
        adminEdit={isAdmin && profile ? (
          <span className="inline-flex items-center gap-1">
          <AdminEditButton
            context="speaker"
            speaker={{
              x_handle: profile.x_handle || "",
              first_name: profile.first_name,
              last_name: profile.last_name,
              image_url: profile.image_url,
            }}
            speakerProfile={profile}
            onSuccess={() => {
              router.replace(router.asPath);
            }}
            onSpeakerPhotoUpdated={(newImageUrl) => {
              // The upload route already deleted the stale sd.jpg (and the
              // speaker's gd.jpgs); the next page view re-mints them on the server.
              setLocalSpeakerImageUrl(`${newImageUrl}?v=${Date.now()}`);
            }}
            variant="ghost"
            size="sm"
            iconOnly
            className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors h-auto"
            onToolHostReady={setAdminToolHost}
          />
          <AdminHubMount entity={adminHubEntity} toolHost={adminToolHost} />
          </span>
        ) : undefined}
      />

      <main className="flex flex-col">
        <section id="hero" ref={(el) => registerRef("hero", el)}>
          <SpeakerHeroV3
            profile={profile}
            profileName={profileName}
            isAdmin={isAdmin}
            customTitle={localCustomTitle}
            defaultName={defaultProfileName}
            onSaveTitle={handleSaveCustomTitle}
            stats={{
              nominations: totalPodcastsCount || 0,
              votes: totalVotesCount || 0,
              fans: totalVotersCount || 0,
              topics: totalTopicCount,
            }}
            /* The speaker's pledged aggregate is a money claim, so it follows the
               pledging UI gate. Null reads as "no money" and the line simply does
               not mount, which is the same shape the absent-read case already had. */
            pledgeSummary={pledgingUi ? speakerPledgeSummary : null}
            isFavorited={isFavorited}
            favoriteLoading={isFavoriteLoading}
            onVote={() => setShowVoteModal(true)}
            onFavorite={handleFavoriteClick}
            topShows={topShows}
            topShowsLoading={nominationsLoading && allNominations.length === 0}
            onOpenShows={() => handleSectionClick("nominations")}
          />
        </section>

        {/* The page's play modules, each its own region an admin can move or hide: Kairon (this person's live band)
            and their Spin (the person held, shows spinning) open the page by default; the Swipe follows the board.
            On their own cards, so no divider, and only bottom padding: the region above supplies the space. */}
        {isRegionVisible("activity_chiron") && heroActivityItems.length > 0 && (
          <div id="kairon" style={{ order: regionOrder("activity_chiron") }} className="pb-4">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <V3LiveActivityBand
                activities={heroActivityItems}
                onAllActivity={isRegionVisible("activity") ? () => handleSectionClick("activity") : undefined}
                speed={28}
                disablePopover
                hideVoteTarget
              />
            </div>
          </div>
        )}

        {isRegionVisible("spin") && (
          <div id="spin" style={{ order: regionOrder("spin") }} className="pb-6 sm:pb-8">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <PageSpin
                scope={{ kind: "speaker", id: profile.id }}
                pinned={{ name: profileName, imageUrl: getAvatarImageUrl(profile.image_url) || null }}
                surface="speaker_page"
                title={speakerSectionTitleOverride(profile.page_config?.sections, "spin") ?? speakerSpinCopy(profileName).title}
                subtitle={subtitleOr(speakerSectionSubtitleOverride(profile.page_config?.sections, "spin"), speakerSpinCopy(profileName).subtitle)}
              />
            </div>
          </div>
        )}

        {isRegionVisible("swipe") && (
          <div id="swipe" style={{ order: regionOrder("swipe") }} className="pb-6 sm:pb-10">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <PageSwipe
                scope={{ nomineeProfileId: profile.id }}
                surface="speaker_page"
                title={speakerSectionTitleOverride(profile.page_config?.sections, "swipe") ?? speakerSwipeCopy(profileName).title}
                subtitle={subtitleOr(speakerSectionSubtitleOverride(profile.page_config?.sections, "swipe"), speakerSwipeCopy(profileName).subtitle)}
              />
            </div>
          </div>
        )}

        {profile.x_handle && (speakerCampaigns.length > 0 || campaignsLoading) && isRegionVisible("topics") && (
          <section id="topics" ref={(el) => registerRef("topics", el)} style={{ order: regionOrder("topics") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <V3SectionHeader
                title={`What Fans Want ${profile.first_name || "This Speaker"} To Talk About`}
                subtitle="Topic demand attached to active campaigns and nominations"
                collapsible={false}
              >
                <div className="[&>section]:!mb-0">
                  <CampaignTopicsSection
                    title=""
                    campaigns={speakerCampaigns}
                    isLoading={campaignsLoading}
                    onVote={voteSpeaker}
                  />
                </div>
              </V3SectionHeader>
            </div>
          </section>
        )}

        {isRegionVisible("nominations") && (
        <section id="nominations" ref={(el) => registerRef("nominations", el)} style={{ order: regionOrder("nominations") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <SpeakerNominationsSection
              profile={profile}
              nominations={sortedNominations}
              searchTerm={searchTerm}
              setSearchTerm={setSearchTerm}
              sortBy={sortBy}
              setSortBy={setSortBy}
              hasMore={!!hasMoreNominations}
              isLoading={nominationsLoading && page === 1}
              isLoadingMore={nominationsLoading && page > 1}
              error={nominationsError}
              onRetry={() => {
                setPage(1);
                setAllNominations([]);
                mutateNominations();
              }}
              totalCount={totalPodcastsCount || 0}
              onLoadMore={() => setPage((p) => p + 1)}
              onStartVote={() => setShowVoteModal(true)}
              onRequireAuth={showAuthDialogForAction}
              onShare={(nom) => {
                setSelectedNominee(nom);
                setShowShareModal(true);
              }}
              onVoteChange={() => {
                mutateNominations();
                mutateSpeakerStats();
                mutateTopFans();
              }}
              onShapeClick={handleShapeClick}
              onRallyClick={handleRallyClick}
              glowPodcastId={voteGlowPodcastId}
              engagements={engagements}
            />
          </div>
        </section>
        )}

        {initialProfileMedia && initialProfileMedia.length > 0 && isRegionVisible("media") && (
          <section id="media" ref={(el) => registerRef("media", el)} style={{ order: regionOrder("media") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <NominationEmbeddedMediaSection
                xHandle={speakerMediaXHandle}
                media={speakerEmbeddedMedia as PodcastEmbeddedMedia[]}
                initialLinks={initialProfileLinks}
                scope="speaker"
                onMediaUpdate={() => mutateSpeakerEmbeddedMedia()}
              />
            </div>
          </section>
        )}

        {initialProfileLinks.length > 0 && isRegionVisible("dive-deeper") && (
          <section id="dive-deeper" ref={(el) => registerRef("dive-deeper", el)} style={{ order: regionOrder("dive-deeper") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
              <V3SectionHeader title="Dive Deeper" subtitle={`Resources, writing, and references for ${profileName}`}>
                <DeepDiveSection links={initialProfileLinks} />
              </V3SectionHeader>
            </div>
          </section>
        )}

        {isRegionVisible("activity") && (
        <section id="activity" ref={(el) => registerRef("activity", el)} style={{ order: regionOrder("activity") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <V3SectionHeader title="Recent Activity" subtitle="Fresh community actions around this speaker">
              {kolActivityFeed.length > 0 ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {kolActivityFeed.slice(0, 10).map((activity) => {
                    const iconData = getKOLActivityIcon(activity);
                    const IconComponent = iconData.icon;
                    const activityLink = getKOLActivityLink(activity);
                    const actor = getKolActivityActor(activity);
                    const actorName = actor ? generateDisplayName(actor) : "Someone";

                    return (
                      <Link
                        key={activity.activity_id}
                        href={activityLink}
                        className="group flex items-start gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:hover:bg-dld-white/[0.05]"
                      >
                        <HexagonVoterAvatar
                          src={getAvatarImageUrl(actor?.image_url)}
                          alt={actorName}
                          initials={getInitials(actorName)}
                          size="md"
                        />
                        <div className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${iconData.iconBg}`}>
                          <IconComponent className={`h-3 w-3 ${iconData.iconColor}`} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-gray-900 dark:text-gray-100">
                            {getKOLActivityTitleJSX(activity)}
                            {getKOLActivityDescription(activity) && (
                              <span className="font-semibold"> {getKOLActivityDescription(activity)}</span>
                            )}
                          </p>
                          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            {new Date(activity.activity_timestamp).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: new Date(activity.activity_timestamp).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined,
                            })}
                          </p>
                        </div>
                        {activityLink !== "#" && (
                          <ExternalLink className="h-4 w-4 shrink-0 text-gray-400 opacity-0 transition-opacity group-hover:opacity-100" />
                        )}
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 py-12 text-center dark:border-white/[0.06]">
                  <Activity className="h-8 w-8 text-gray-400 dark:text-gray-600" />
                  <p className="text-sm text-gray-400 dark:text-gray-600">No activity yet</p>
                </div>
              )}
            </V3SectionHeader>
          </div>
        </section>
        )}

        {isRegionVisible("fans") && (
        <section id="fans" ref={(el) => registerRef("fans", el)} style={{ order: regionOrder("fans") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <TopFansSection fans={topFans} />
          </div>
        </section>
        )}

        {isRegionVisible("share") && shareSubject && (
        <section id="share" ref={(el) => registerRef("share", el)} style={{ order: regionOrder("share") }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <PageShareSection subject={shareSubject} pageConfig={profile.page_config} />
          </div>
        </section>
        )}

        {/* Not a manifest section (not admin-manageable) — always renders last. */}
        <section style={{ order: 999 }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <GlassCard hover className="p-6 text-center sm:p-8">
              <p className="font-author text-2xl font-bold text-gray-900 dark:text-white">Find more speakers shaping the next conversation</p>
              <p className="mx-auto mt-2 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
                Explore live guest demand signals from the wider dLogos community.
              </p>
              <Link href="/speakers" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-dld-violet px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-dld-violet/90">
                Explore Speakers
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </GlassCard>
          </div>
        </section>

        {/* Own-profile sign out, only when this speaker's profile is claimed
            by the signed-in viewer. Same mobile-avatar-has-no-menu problem as
            the fan view. QA-14 / Relay #469. */}
        {isProfileOwner && (
          <section style={{ order: 1000 }} className="border-t border-gray-200 py-6 dark:border-white/10 sm:py-10">
            <div className="mx-auto flex max-w-6xl justify-center px-4 sm:px-6 lg:px-8">
              <Button variant="ghost" size="sm" onClick={logout}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </Button>
            </div>
          </section>
        )}
      </main>

      {/* Auth Dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={() => setShowAuthDialog(false)}
        allowEditEmail={true}
        title="Log in to vote"
        description="Enter your email to receive a verification code"
      />

      {/* AtomicTopics Modal (Shape) */}
      {selectedNominee && (
        <AtomicTopics
          open={showAtomicTopics}
          onOpenChange={setShowAtomicTopics}
          podcastId={selectedNominee.podcast_id!}
          podcastSlug={selectedNominee.podcast?.slug || ""}
          speakerXHandle={profile.x_handle || ""}
          hasVotedForGuest={true}
          guestName={profileName}
          onEngagementChange={handleEngagementChange}
        />
      )}

      {/* Vote modal — speaker pre-filled, user selects podcast. */}
      <NominateModal
        open={showVoteModal}
        onClose={() => setShowVoteModal(false)}
        config={{
          intent: ENGAGE_INTENTS.START_CAMPAIGN,
          initialSpeaker: {
            id: profile.id || "",
            slug: profile.slug ?? undefined,
            first_name: profile.first_name,
            last_name: profile.last_name,
            // Raw column on purpose: the modal's adapter resolves a bare
            // filename against the avatars bucket before proxying.
            x_handle: profile.x_handle || undefined,
            image_url: profile.image_url || undefined,
          },
        }}
        onVoteCommitted={() => {
          mutateNominations();
          mutateSpeakerStats();
          mutateTopFans();
          handleVoteConfetti();
        }}
      />

      {welcomeModel && pageWelcome.source && (
        <SpeakerWelcomeModal
          open={pageWelcome.open}
          onOpenChange={pageWelcome.setOpen}
          model={welcomeModel}
          variant={pageWelcome.variant}
          speakerName={profileName}
          speakerImageUrl={localSpeakerImageUrl ?? profile.image_url ?? null}
          handlers={{
            vote: () => setShowVoteModal(true),
            board: () => handleSectionClick("nominations"),
            ask: () => handleSectionClick("topics"),
            share: () => setShowSpeakerShareModal(true),
          }}
          onAction={(action) =>
            trackWelcomeAction({
              page: "speaker",
              action,
              source: pageWelcome.source!,
              stage: welcomeModel.stage,
              variant: pageWelcome.variant,
              profileId: profile.id,
            })
          }
        />
      )}

      {/* Speaker profile share (UniversalShare in direct-rally mode) */}
      <UniversalShare
        isOpen={showSpeakerShareModal}
        onClose={() => setShowSpeakerShareModal(false)}
        shareSpeaker={{
          name: profileName,
          xHandle: profile.x_handle?.replace(/^@/, "") || undefined,
          slug: profile.slug ?? undefined,
          imageUrl: getAvatarImageUrl(profile.image_url) || undefined,
          profileUrl: typeof window !== "undefined" ? window.location.href : "",
        }}
      />

      {/*
        Nomination rally share, on the NEW full-screen flow.

        This was UniversalShare's rally step until 2026-09-04. Ankit's call: the
        legacy modal is deprecated in favour of the flow, and this board's Rally
        button is one of the two nomination-rally entries that still opened it
        (the guest page's own share CTAs were the other). Same act, and only the
        flow's deck carries the nomination's own admin-uploaded share cards.

        `votesCount` is not threaded any more because it no longer has to be:
        the flow reads the pair's real status itself (`usePairStatus`), so the
        count on the card comes from the same source the nomination page shows
        rather than from whatever this board happened to have loaded.

        The SPEAKER share above stays on UniversalShare deliberately — a profile
        is not a nomination, and the flow has no entry for one.
      */}
      {selectedNominee?.podcast && (
        <NominateModal
          open={showShareModal}
          onClose={() => setShowShareModal(false)}
          config={{
            intent: ENGAGE_INTENTS.SHARE_NOMINATION,
            initialSpeaker: {
              id: profile.id || "",
              slug: profile.slug ?? undefined,
              first_name: profile.first_name,
              last_name: profile.last_name,
              // Raw column on purpose: the modal's adapter resolves a bare
              // filename against the avatars bucket before proxying.
              x_handle: selectedNominee.x_handle || profile.x_handle || undefined,
              image_url: profile.image_url || undefined,
            },
            initialPodcast: selectedNominee.podcast as PodcastType,
          }}
        />
      )}

      {/* Confetti celebration on vote */}
      {showConfetti && (
        <Confetti
          width={windowDimensions.width}
          height={windowDimensions.height}
          recycle={false}
          numberOfPieces={200}
          gravity={0.2}
          style={{ position: "fixed", top: 0, left: 0, zIndex: 9999 }}
        />
      )}
    </div>
    </TooltipProvider>
  );
}; 

/**
 * The board's rows with this page's new votes in them: counts stepped up, the voter (the signed-in fan) among the
 * row's fans, and a row added for a new show.
 */
function withJustVotedShows(
  rows: PodcastNomination[],
  voted: Record<string, JustVoted>,
  profile: Profile,
  me: StoredUserInfo | null
): PodcastNomination[] {
  const ids = Object.keys(voted);
  if (ids.length === 0) return rows;
  const onBoard = new Set<string>();
  const counted = rows.map((n) => {
    const vote = voted[n.podcast_id];
    if (!vote) return n;
    onBoard.add(n.podcast_id);
    const votes = n.votes ?? [];
    const listed = !me || votes.some((v) => v.voter_id === me.id);
    return { ...n, votes_count: countWithVote(n.votes_count ?? 0, vote), votes: listed ? votes : [myVote(n.podcast_id, profile, me), ...votes] };
  });
  const started = ids
    .filter((id) => !onBoard.has(id))
    .map((id): PodcastNomination => {
      const { cast } = voted[id];
      return {
        podcast_id: id,
        x_handle: profile.x_handle ?? "",
        slug: profile.slug ?? null,
        status: "accepted",
        votes_count: 1,
        podcast: { id, name: cast.podcastName, slug: cast.podcastSlug, image_url: cast.podcastImageUrl ?? undefined },
        votes: me ? [myVote(id, profile, me)] : [],
      };
    });
  return [...started, ...counted];
}

/** The signed-in fan's vote, as the board's fan stack reads it, until the refetch brings the real row. */
function myVote(podcastId: string, profile: Profile, me: StoredUserInfo): PodcastNominationVote {
  const now = new Date().toISOString();
  return {
    id: `just-voted-${podcastId}`,
    podcast_id: podcastId,
    x_handle: profile.x_handle ?? "",
    voter_id: me.id,
    created_at: now,
    updated_at: now,
    source: "app",
    voter: { id: me.id, first_name: me.first_name, last_name: me.last_name, image_url: me.image_url, x_handle: me.x_handle },
  };
}
