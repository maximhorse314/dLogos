import React, { useState, useEffect, useMemo } from "react";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { FanActivityData } from "@/interfaces/profile";
import {
  PetitionBacker,
  PetitionSignature,
  PetitionSpeaker,
  PetitionSummary,
  Profile,
  UserActivity,
  KOLFavorite,
  PodcastNominationVoteActivity,
} from "@/interfaces/petition";
import { Podcast } from "@/interfaces/podcast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import Text from "@/components/ui/atoms/typography/Text";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { UniversalShare } from "@/components/podcast/v3/universal-share";
import {
  ArrowLeft,
  Users,
  Headphones,
  Star,
  Globe,
  Activity,
  ExternalLink,
  PlayCircle,
  Plus,
  Lightbulb,
  Share,
  Share2,
  DollarSign,
  PenTool,
  MessageCircle,
  Settings,
  Wand2,
  ChevronUp,
  Loader2,
  X,
  LogOut,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { PetitionSummaryList } from "@/components/petition/PetitionSummaryList";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  generateDisplayName,
  getInitials,
  formatCompactNumber,
  sigToPetitionSummary,
  speakerToPetitionSummary,
  getAvatarImageUrl,
  generateProfileUrl,
  extractNameFromXHandle,
} from "@/utils/utils";
import { PodcastImage } from "@/components/ui/PodcastImage";
import {
  USER_ACTIVITY_TYPE_PLEDGE,
  USER_ACTIVITY_TYPE_PETITION_SIGNING,
  USER_ACTIVITY_TYPE_REFERRAL,
  USER_ACTIVITY_TYPE_PODCAST_FAVORITE,
  USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
  USER_ACTIVITY_TYPE_SPEAKER_FAVORITE,
  USER_ACTIVITY_TYPE_NOMINATION_SHARE,
  USER_ACTIVITY_TYPE_TOPIC_CREATION,
  USER_ACTIVITY_TYPE_TOPIC_UPVOTE,
  USER_ACTIVITY_TYPE_TOPIC_SHARE,
  USER_ACTIVITY_TYPE_TOPIC_COMMENT,
} from "@/constants";
import { useAuthState } from "@/hooks/useAuthState";
import { useLogout } from "@/hooks/useLogout";
import dynamic from "next/dynamic";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { speakerHubEntity } from "@/components/admin/hub/pageEntity";
import type { HubToolHost } from "@/components/admin/hub/types";
import { toolsFor } from "@/components/admin/hub/sections/toolsRegistry";
import { ReplaceSpeakerPhotoModal } from "@/components/nomination/ReplaceSpeakerPhotoModal";

// Admin-only furniture on a public page: lazy, so neither the hub nor its live
// data source ships in this view's bundle for a signed-out (or non-admin) visitor.
// A fan-displayed profile still IS a `profiles` row like any speaker, so the
// same "speaker" hub entity works here — it is what lets an admin reach the
// Display override (Overview) from whichever view currently renders. Same
// reasoning is why the Hub's "Replace photo" tool (below, via toolHost)
// targets `/api/v2/admin/speakers/[xHandle]/photo` — that route resolves any
// `profiles` row by slug, fan or speaker alike.
const AdminHubMount = dynamic(() => import("@/components/admin/hub/AdminHubMount").then((m) => m.AdminHubMount), { ssr: false, loading: () => null });
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastFavorites } from "@/hooks/usePodcastFavorites";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { useKOLFavorites } from "@/hooks/useKOLFavorites";
import { useNominationFavoritesQuery, nominationFavoriteHref } from "@/hooks/queries/useNominationFavoritesQuery";
import { useRemoveNominationFavorite } from "@/hooks/useNominationFavorite";
import { useFavoriteEpisodesQuery, favoriteEpisodeHref, normalizeEpisodeRows } from "@/hooks/queries/useFavoriteEpisodesQuery";
import { useMyWatchlist } from "@/hooks/queries/useEpisodeSaves";
import { EpisodeSaveButton } from "@/components/episode/EpisodeSaveButton";
import { AddFavoritePodcastModal } from "./AddFavoritePodcastModal";
import { AddFavoriteSpeakerModal } from "./AddFavoriteSpeakerModal";
import { toast } from "@/components/ui/use-toast";
import useSWR from "swr";
import { SWR_KEYS } from "@/utils/swrKeys";
import { captureEvent } from "@/utils/analytics";
import { EpisodeActivitySections } from "./EpisodeActivitySections";
import { FavoriteQuadrant, FavoriteRow } from "./FanFavorites";
import { FanPledgesStrip } from "./FanPledgesStrip";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import e from "@/components/explore-delphi/explore.module.css";
import s from "@/app/(app)/profiles/[slug]/_components/fanProfile.module.css";

interface FanProfileViewProps {
  profile: Profile;
  onActivityDataUpdate?: () => void;
}

// Rows shown per favorites quadrant before "See all" expands it.
const FAVORITES_COLLAPSED_COUNT = 3;

/*
 * The two panels this profile has. Pledges / Petitions / Referrals used to sit
 * here behind a `petition-tab` PostHog flag, but every one of their switch
 * cases had been commented out, so turning the flag on rendered three tabs that
 * showed nothing — and an effect forced the profile to OPEN on one of them.
 * They are gone rather than repaired: the feature they pointed at does not
 * exist. Their markup is in git if it is ever wanted back.
 */
const FAN_TABS = [
  { id: "activity", label: "Activity" },
  { id: "comments", label: "Comments" },
] as const;

type FanTabId = (typeof FAN_TABS)[number]["id"];

const getUserActivityTitleJSX = (activity: UserActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return `Pledged $${activity.amount}`;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return "Signed petition";
    case USER_ACTIVITY_TYPE_REFERRAL:
      const referredSignerProfileUrl = generateProfileUrl(activity.referred_signer);
      const hasReferredSignerProfileUrl = !!referredSignerProfileUrl;
      return (
        <span>
          Referred{" "}
          <Link
            href={referredSignerProfileUrl || "#"}
            className={`${hasReferredSignerProfileUrl ? "cursor-pointer hover:text-dld-violet dark:hover:text-dld-violetLight transition-colors underline" : "pointer-events-none"}`}
            onClick={(e) => e.stopPropagation()}
          >
            {generateDisplayName(activity.referred_signer)}
          </Link>
        </span>
      );
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return "Favorited podcast";
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return `Voted for ${generateDisplayName(activity.nominee)} on`;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return "Favorited speaker";
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return `Shared nomination for ${generateDisplayName(activity.nominee)} on`;
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
      return (
        <span>
          Created {activity.topic_type === "question" ? "question" : "topic"}{" "}
          <span className="font-semibold">&ldquo;{activity.topic_title}&rdquo;</span>
          {activity.nominee && <> for {generateDisplayName(activity.nominee)} on</>}
        </span>
      );
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
      return (
        <span>
          Upvoted {activity.topic_type === "question" ? "question" : "topic"}{" "}
          <span className="font-semibold">&ldquo;{activity.topic_title}&rdquo;</span>
          {activity.nominee && <> for {generateDisplayName(activity.nominee)} on</>}
        </span>
      );
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
      return (
        <span>
          Shared {activity.topic_type === "question" ? "question" : "topic"}{" "}
          <span className="font-semibold">&ldquo;{activity.topic_title}&rdquo;</span>
          {activity.nominee && <> for {generateDisplayName(activity.nominee)} on</>}
        </span>
      );
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return (
        <span>
          Commented on {activity.topic_type === "question" ? "question" : "topic"}{" "}
          <span className="font-semibold">&ldquo;{activity.topic_title}&rdquo;</span>
          {activity.nominee && <> for {generateDisplayName(activity.nominee)} on</>}
        </span>
      );
    default:
      return "Activity";
  }
};

const getUserActivityDescription = (activity: UserActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return `to ${activity.petition_title}`;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return activity.petition_title;
    case USER_ACTIVITY_TYPE_REFERRAL:
      return activity.petition_title;
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return activity.podcast_name;
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return activity.podcast_name;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return generateDisplayName(activity.speaker);
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return activity.podcast_name;
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return activity.podcast_name || "";
    default:
      return "Activity";
  }
};

const getUserActivityLink = (activity: UserActivity, voterUsername?: string) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return `/petitions/${activity.petition_slug}`;
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return `/petitions/${activity.petition_slug}`;
    case USER_ACTIVITY_TYPE_REFERRAL:
      return `/petitions/${activity.petition_slug}`;
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return `/podcasts/${activity.podcast_slug}`;
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      const voteBaseUrl = `/podcasts/${activity.podcast_slug}/guests/${extractNameFromXHandle(activity.nominee?.x_handle)}`;
      return voterUsername ? `${voteBaseUrl}?voter=${voterUsername}&platform=app` : voteBaseUrl;
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return generateProfileUrl(activity.speaker) || "#";
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      const shareBaseUrl = `/podcasts/${activity.podcast_slug}/guests/${extractNameFromXHandle(activity.nominee?.x_handle)}`;
      return shareBaseUrl;
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      // Link to nomination page with topic context if available
      if (activity.podcast_slug && activity.nominee?.x_handle) {
        return `/podcasts/${activity.podcast_slug}/guests/${extractNameFromXHandle(activity.nominee.x_handle)}`;
      }
      return "#";
    default:
      return "#";
  }
};

const getUserActivityIcon = (activity: UserActivity) => {
  switch (activity.activity_type) {
    case USER_ACTIVITY_TYPE_PLEDGE:
      return {
        icon: DollarSign,
        iconColor: "text-green-600",
        iconBg: "bg-green-100 dark:bg-green-500/10",
      };
    case USER_ACTIVITY_TYPE_PETITION_SIGNING:
      return {
        icon: PenTool,
        iconColor: "text-purple-600",
        iconBg: "bg-purple-100 dark:bg-purple-500/10",
      };
    case USER_ACTIVITY_TYPE_REFERRAL:
      return {
        icon: Users,
        iconColor: "text-orange-600",
        iconBg: "bg-orange-100 dark:bg-orange-500/10",
      };
    case USER_ACTIVITY_TYPE_PODCAST_FAVORITE:
      return {
        icon: Headphones,
        iconColor: "text-purple-600",
        iconBg: "bg-purple-100 dark:bg-purple-500/10",
      };
    case USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE:
      return {
        icon: Wand2,
        iconColor: "text-blue-600",
        iconBg: "bg-blue-100 dark:bg-blue-500/10",
      };
    case USER_ACTIVITY_TYPE_SPEAKER_FAVORITE:
      return {
        icon: Star,
        iconColor: "text-yellow-600",
        iconBg: "bg-yellow-100 dark:bg-yellow-500/10",
      };
    case USER_ACTIVITY_TYPE_NOMINATION_SHARE:
      return {
        icon: Share2,
        iconColor: "text-cyan-600",
        iconBg: "bg-cyan-100 dark:bg-cyan-500/10",
      };
    case USER_ACTIVITY_TYPE_TOPIC_CREATION:
      return {
        icon: Lightbulb,
        iconColor: "text-amber-500",
        iconBg: "bg-amber-100 dark:bg-amber-500/10",
      };
    case USER_ACTIVITY_TYPE_TOPIC_UPVOTE:
      return {
        icon: ChevronUp,
        iconColor: "text-emerald-600",
        iconBg: "bg-emerald-100 dark:bg-emerald-500/10",
      };
    case USER_ACTIVITY_TYPE_TOPIC_SHARE:
      return {
        icon: Share2,
        iconColor: "text-cyan-600",
        iconBg: "bg-cyan-100 dark:bg-cyan-500/10",
      };
    case USER_ACTIVITY_TYPE_TOPIC_COMMENT:
      return {
        icon: MessageCircle,
        iconColor: "text-indigo-600",
        iconBg: "bg-indigo-100 dark:bg-indigo-500/10",
      };
    default:
      return {
        icon: Activity,
        iconColor: "text-gray-600",
        iconBg: "bg-gray-100 dark:bg-gray-500/10",
      };
  }
};

export const FanProfileView: React.FC<FanProfileViewProps> = ({ profile, onActivityDataUpdate }) => {
  const [activeTab, setActiveTab] = useState<FanTabId>("activity");
  const { userInfo, userSignedIn } = useAuthState();
  const router = useRouter();
  const pledgingUi = usePledgingUiEnabled();
  const logout = useLogout();

  // Admin controls, off while the admin is viewing the page as a fan.
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = !!(userSignedIn && adminControls);
  const adminHubEntity = useMemo(
    () =>
      speakerHubEntity({
        id: profile.id,
        slug: profile.slug,
        name: generateDisplayName(profile),
        xHandle: profile.x_handle,
        imageUrl: profile.image_url,
      }),
    [profile],
  );

  // Replace-photo, wired the same way KOLProfileView wires it for speakers —
  // this fan's own `profiles` row, resolved by slug (preferred) or x_handle.
  // The rest of the "speaker"-kind tools (embed media, deep-dive links, etc.)
  // stay listed too — same as before this page had a real toolHost — they
  // just report themselves unavailable rather than pretending to open.
  const [replacePhotoOpen, setReplacePhotoOpen] = useState(false);
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const replacePhotoIdentifier = profile.slug || profile.x_handle || undefined;
  const photoToolHost = useMemo<HubToolHost>(
    () => ({
      available: toolsFor("speaker").map((t) => t.id),
      open: (id) => {
        if (id === "replace-photo" && replacePhotoIdentifier) {
          setReplacePhotoOpen(true);
          return true;
        }
        return false;
      },
    }),
    [replacePhotoIdentifier],
  );

  // Fetch activity data for this profile
  const activityFetcher = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("Failed to fetch activity data");
    }
    const result = await response.json();
    if (!result.success) {
      throw new Error(result.error || "Failed to fetch activity data");
    }
    return result.data;
  };

  const {
    data: activityData,
    error: activityError,
    isLoading: isActivityLoading,
    mutate: mutateActivityData
  } = useSWR<FanActivityData>(
    profile?.username ? `/api/v2/profiles/${encodeURIComponent(profile.username)}/activity` : null,
    activityFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 120000, // 2 minutes - activity feed doesn't change frequently
      focusThrottleInterval: 180000, // 3 minutes
      errorRetryCount: 2,
      errorRetryInterval: 3000,
      keepPreviousData: true, // Keep showing old data while revalidating
    }
  );

  // Fetch podcast nomination counts for this fan
  const {
    count: totalNominationsCount,
    mutate: mutateTotalNominationsCount
  } = usePodcastNominationVotesCount({
    voter_id: profile.id,
    distinct_podcast: false,
  });

  // Fetch total votes count (all votes cast by this fan)
  const {
    count: totalVotesCount,
    mutate: mutateTotalVotesCount
  } = usePodcastNominationVotesCount({
    voter_id: profile.id,
  });

  // Modal state
  const [showAddPodcastModal, setShowAddPodcastModal] = useState(false);
  const [showAddSpeakerModal, setShowAddSpeakerModal] = useState(false);
  const [showProfileShareModal, setShowProfileShareModal] = useState(false);

  // Check if current user is the profile owner
  const isProfileOwner = userInfo?.id === profile.id;
  const engage = useNominateFlow();

  // Hook for favorite podcasts (fetch enough for "See all"; collapsed shows 3)
  const {
    favorites: favoritePodcasts,
    isLoading: isLoadingFavorites,
    error: favoritesError,
    mutate: mutateFavorites
  } = usePodcastFavorites(24, 1, profile?.id);

  // Hook for favorite speakers
  const {
    favorites: favoriteSpeakers,
    isLoading: isLoadingKOLFavorites,
    error: kolFavoritesError,
    mutate: mutateKOLFavorites
  } = useKOLFavorites(24, 1, profile?.id);

  // Hook for favorite nominations (auto-populated when the user votes)
  const { favorites: favoriteNominations } = useNominationFavoritesQuery(profile?.id);
  const removeNominationFavorite = useRemoveNominationFavorite("profile_favorites");

  // Hook for favorite episodes (hearted on episode pages)
  const { favorites: favoriteEpisodes } = useFavoriteEpisodesQuery(profile?.id);

  // Watchlist is private — owner-only tab in the Episodes quadrant.
  const [episodesTab, setEpisodesTab] = useState<"favorites" | "watchlist">("favorites");
  const { data: watchlistData } = useMyWatchlist(isProfileOwner);
  const watchlistEpisodes = useMemo(
    () => normalizeEpisodeRows((watchlistData?.items ?? []) as unknown as Array<Record<string, unknown>>),
    [watchlistData],
  );
  const shownEpisodes = episodesTab === "watchlist" ? watchlistEpisodes : favoriteEpisodes;
  const episodesExpandKey = episodesTab === "watchlist" ? "episodesWatchlist" : "episodes";

  // Per-quadrant "See all" expansion for the favorites card
  const [expandedFavorites, setExpandedFavorites] = useState<Record<string, boolean>>({});
  const toggleFavoritesSection = (key: string) =>
    setExpandedFavorites((prev) => ({ ...prev, [key]: !prev[key] }));
  const favoritesSlice = <T,>(rows: T[], key: string): T[] =>
    expandedFavorites[key] ? rows : rows.slice(0, FAVORITES_COLLAPSED_COUNT);

  // Own-profile views are already captured by profile_v1:details_view in ProfileLayout.
  const displayName = generateDisplayName(profile);
  const firstName = displayName.split(" ")[0];
  const initials = getInitials(displayName);

  const activityFeed: UserActivity[] = activityData?.unified_activity_feed || [];
  const totalActivityCount = activityData?.total_count || 0;

  // Pagination state for activity feed
  const [currentPage, setCurrentPage] = useState(1);
  const [allActivities, setAllActivities] = useState<UserActivity[]>([]);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Sync initial activities from SWR data (only on first page load or profile change)
  useEffect(() => {
    if (activityFeed.length > 0) {
      // Reset to first page when new data comes from SWR
      setAllActivities(activityFeed);
      setCurrentPage(1);
    }
  }, [activityData]); // Depend on activityData to reset when profile changes

  // Calculate if there are more activities to load
  const hasMoreActivities = allActivities.length < totalActivityCount;

  // Load more activities handler
  const handleLoadMoreActivities = async () => {
    if (isLoadingMore || !hasMoreActivities) return;

    setIsLoadingMore(true);
    try {
      const nextPage = currentPage + 1;
      const response = await fetch(
        `/api/v2/profiles/${encodeURIComponent(profile.username || "")}/activity?page=${nextPage}`
      );
      const result = await response.json();

      if (result.success && result.data?.unified_activity_feed) {
        setAllActivities(prev => [...prev, ...result.data.unified_activity_feed]);
        setCurrentPage(nextPage);
      }
    } catch (error) {
      console.error("Error loading more activities:", error);
    } finally {
      setIsLoadingMore(false);
    }
  };

  /**
   * The comments this fan left when voting, newest first. Lifted out of the
   * tab body so the tab's own count and the panel read one list — a count
   * derived separately is how the two drift.
   */
  const voteComments = useMemo(() => {
    const withComment = activityFeed.filter(
      (activity: UserActivity) =>
        activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE &&
        (activity as PodcastNominationVoteActivity).comment,
    ) as PodcastNominationVoteActivity[];

    return withComment
      .map((vote) => ({
        id: vote.activity_id,
        title: `Voted for ${generateDisplayName(vote.nominee)} on ${vote.podcast_name}`,
        comment: vote.comment,
        timestamp: vote.activity_timestamp,
        link: getUserActivityLink(vote, profile.username),
        nomineeAvatar: getAvatarImageUrl(vote.nominee.image_url) || undefined,
        nominee: vote.nominee,
      }))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [activityFeed, profile.username]);

  /**
   * The hero rail. Declared as data rather than four copies of the same markup
   * — it used to be four blocks that each mounted their own TooltipProvider.
   *
   * Votes and nominees are real totals from get_podcast_nomination_votes_count.
   * The two favourite counts are the length of the page the hooks fetched
   * (limit 24), so they stop being exact past that — the speakers endpoint does
   * return a real total_count and its hook discards it; the podcasts one
   * returns no total at all. Logged in docs/tech-debt.md rather than dressed up
   * here as something it is not.
   */
  const fanStats = [
    { label: "Votes cast", n: totalVotesCount, hint: "Votes this fan has cast on guest nominations" },
    { label: "Nominees", n: totalNominationsCount, hint: "Guests this fan has voted for" },
    { label: "Podcasts", n: favoritePodcasts.length, hint: "Shows this fan follows" },
    { label: "Speakers", n: favoriteSpeakers.length, hint: "Speakers this fan follows" },
  ];

  const handleAddSubmittedMedia = () => {
    // Handle media submission
  };

  // Handle opening add podcast modal
  const handleAddPodcastClick = () => {
    setShowAddPodcastModal(true);
  };

  const handleAddSpeakerClick = () => {
    setShowAddSpeakerModal(true);
  };

  // Handle favorite podcast added - you might want to refresh activityData here
  const handleFavoriteAdded = () => {
    // TODO: Refresh activityData to show updated favorite podcasts
    // This would typically be done by calling a parent callback
    console.log("Favorite podcast added - refreshing data");
  };

  const handleSpeakerFavoriteAdded = () => {
    // Re-fetch the activity data and KOL favorites
    onActivityDataUpdate?.();
    mutateKOLFavorites();
  };

  const handleTabChange = (tabId: FanTabId) => {
    setActiveTab(tabId);

    // Capture tab click event
    if (userInfo?.email) {
      captureEvent("profile_v1:profile_tab_click", {
        user_email: userInfo.email,
        profile_id: profile.id,
        tab_id: tabId,
        is_own_profile: isProfileOwner,
      });
    }
  };

  const renderTabContent = () => {
    switch (activeTab) {

      case "comments":
        return (
          <div className={s.rows}>
            {voteComments.length > 0 ? (
              voteComments.map((commentItem) => (
                <Link key={commentItem.id} href={commentItem.link} className={s.row}>
                  <Avatar className="w-10 h-10 flex-shrink-0">
                    <AvatarImage src={commentItem.nomineeAvatar} alt="" />
                    <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-xs">
                      {getInitials(generateDisplayName(commentItem.nominee))}
                    </AvatarFallback>
                  </Avatar>

                  <div className={s.rowBody}>
                    <p className={s.rowTitle}>{commentItem.title}</p>
                    <p className={s.rowQuote}>&ldquo;{commentItem.comment}&rdquo;</p>
                    <p className={s.rowWhen}>
                      {new Date(commentItem.timestamp).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: new Date(commentItem.timestamp).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined
                      })}
                    </p>
                  </div>

                  <ExternalLink className={s.rowGo} aria-hidden="true" />
                </Link>
              ))
            ) : (
              <p className={e.empty}>
                {isProfileOwner
                  ? "You have not left a comment on a nomination yet."
                  : `${displayName} has not left a comment on a nomination yet.`}
              </p>
            )}
          </div>
        );


      case "activity":
        return (
          <div className={s.rows}>
                {allActivities.length > 0 ? (
                  allActivities.map((activity: UserActivity) => {
                    const iconData = getUserActivityIcon(activity);
                    const IconComponent = iconData.icon;
                    const activityLink = getUserActivityLink(activity, profile.username);

                    let displayImage: string | undefined;
                    let displayName: string | undefined;

                    // Activities that show speaker -> podcast pattern
                    const showsSpeakerPodcastPattern = [
                      USER_ACTIVITY_TYPE_PODCAST_NOMINATION_VOTE,
                      USER_ACTIVITY_TYPE_NOMINATION_SHARE,
                      USER_ACTIVITY_TYPE_TOPIC_CREATION,
                      USER_ACTIVITY_TYPE_TOPIC_UPVOTE,
                      USER_ACTIVITY_TYPE_TOPIC_SHARE,
                      USER_ACTIVITY_TYPE_TOPIC_COMMENT,
                    ].includes(activity.activity_type);

                    // Type-safe access to nominee and podcast properties
                    const activityNominee = "nominee" in activity ? activity.nominee : undefined;
                    const activityPodcastImageUrl = "podcast_image_url" in activity ? activity.podcast_image_url : undefined;
                    const activityPodcastName = "podcast_name" in activity ? activity.podcast_name : undefined;

                    if (showsSpeakerPodcastPattern && activityNominee) {
                      displayImage = getAvatarImageUrl(activityNominee.image_url || "") || undefined;
                      displayName = generateDisplayName(activityNominee);
                    } else if (activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE && activity.speaker) {
                      displayImage = getAvatarImageUrl(activity.speaker.image_url || "") || undefined;
                      displayName = generateDisplayName(activity.speaker);
                    } else if (activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_FAVORITE) {
                      displayImage = activity.podcast_image_url;
                      displayName = activity.podcast_name;
                    }

                    // Check if this activity should show speaker >> podcast pattern
                    const shouldShowSpeakerPodcastAvatars = showsSpeakerPodcastPattern && displayImage && activityPodcastImageUrl;

                    return (
                      <Link
                        key={activity.activity_id}
                        href={activityLink}
                        className={`${s.row} ${s.rowTight}`}
                      >
                        {/* Activity Icon */}
                        <div className={`w-10 h-10 ${iconData.iconBg} rounded-full flex items-center justify-center flex-shrink-0`}>
                          <IconComponent className={`w-5 h-5 ${iconData.iconColor}`} />
                        </div>

                        {/* Subject Image (nominee, speaker, or podcast) */}
                        {displayImage && (
                          shouldShowSpeakerPodcastAvatars ? (
                            <>
                              {/* Speaker with gold outline */}
                              <Avatar className="w-10 h-10 flex-shrink-0 ring-2 ring-dld-gold2">
                                <AvatarImage src={displayImage} alt={displayName || ""} />
                                <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-xs">
                                  {getInitials(displayName || "")}
                                </AvatarFallback>
                              </Avatar>
                              <BlinkerArrow size="sm" duration={4000} />
                              {/* Podcast with purple outline */}
                              <PodcastImage
                                src={activityPodcastImageUrl!}
                                alt={activityPodcastName || ""}
                                width={40}
                                height={40}
                                className="w-10 h-10 object-cover rounded-lg flex-shrink-0 ring-2 ring-dld-violetMid"
                              />
                            </>
                          ) : activity.activity_type === USER_ACTIVITY_TYPE_PODCAST_FAVORITE ? (
                            <PodcastImage
                              src={displayImage}
                              alt={displayName || ""}
                              width={40}
                              height={40}
                              className="w-10 h-10 object-cover rounded-lg flex-shrink-0 ring-2 ring-dld-violetMid"
                            />
                          ) : activity.activity_type === USER_ACTIVITY_TYPE_SPEAKER_FAVORITE ? (
                            <Avatar className="w-10 h-10 flex-shrink-0 ring-2 ring-dld-gold2">
                              <AvatarImage src={displayImage} alt={displayName || ""} />
                              <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-xs">
                                {getInitials(displayName || "")}
                              </AvatarFallback>
                            </Avatar>
                          ) : (
                            <Avatar className="w-10 h-10 flex-shrink-0">
                              <AvatarImage src={displayImage} alt={displayName || ""} />
                              <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-xs">
                                {getInitials(displayName || "")}
                              </AvatarFallback>
                            </Avatar>
                          )
                        )}

                        {/* Activity Details */}
                        <div className={s.rowBody}>
                          <p className={s.rowLine}>
                            {getUserActivityTitleJSX(activity)}
                            {getUserActivityDescription(activity) && (
                              <span className="font-semibold"> {getUserActivityDescription(activity)}</span>
                            )}
                          </p>
                          <p className={s.rowWhen}>
                            {new Date(activity.activity_timestamp).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: new Date(activity.activity_timestamp).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined
                            })}
                          </p>
                        </div>

                        {/* External Link Icon */}
                        {activityLink !== "#" && (
                          <ExternalLink className={s.rowGo} aria-hidden="true" />
                        )}
                      </Link>
                    );
                  })
                ) : (
                  <p className={e.empty}>
                    {isProfileOwner
                      ? "Nothing here yet. Vote for a guest and it shows up on this page."
                      : `${displayName} has not done anything on dLogos yet.`}
                  </p>
                )}

            {/* Load more button */}
            {hasMoreActivities && allActivities.length > 0 && (
              <div className={e.showMoreRow}>
                <button
                  type="button"
                  className={`${e.btn} ${e.btnSecondary}`}
                  onClick={handleLoadMoreActivities}
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Loading...
                    </>
                  ) : (
                    "Load more"
                  )}
                </button>
              </div>
            )}
          </div>
        );


      default:
        return null;
    }
  };

  return (
    /* The delphi register, worn by importing /explore's own stylesheet rather
       than restating it — the seam components/browse-delphi and components/polls
       already use, so this page cannot drift from them. The back link lives in
       here rather than in the page, because pages/profiles/[username].tsx does
       not honour ?view=fan when it picks its wrapper (it computes isKOL from
       node_type alone), so this view can render inside either branch. */
    <div className={e.root}>
      <div className={`${e.container} ${s.backRow}`}>
        <button
          type="button"
          className={s.back}
          onClick={() => {
            if (typeof window !== "undefined" && window.history.length > 1) {
              router.back();
            } else {
              router.push("/profiles");
            }
          }}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back
        </button>
        {isAdmin && <AdminHubMount entity={adminHubEntity} toolHost={photoToolHost} />}
      </div>

        {/* ── Hero ─────────────────────────────────────────────────────
            The delphi hero, same anatomy as /explore, /podcasts, /speakers
            and /polls: ArcPattern, a display-ramp title, then the stat rail.
            The name is the page's <h1> — it is what the page is about, and
            this view previously had no h1 at all. */}
        <section className={e.hero}>
          <ArcPattern className={e.heroArcs} size={430} />
          <div className={`${e.container} ${e.heroInner}`}>
            <div className={s.identity}>
              <HexagonVoterAvatar
                src={getAvatarImageUrl(localImageUrl ?? profile?.image_url)}
                alt={displayName}
                initials={initials}
                size="xl"
                className={s.avatar}
              />

              <h1 className={e.heroTitle}>{displayName}</h1>

              {profile.bio && <p className={s.bio}>{profile.bio}</p>}

              {(profile.x_handle || profile.website) && (
                <div className={s.socials}>
                  {profile.x_handle && (
                    <a
                      href={`https://twitter.com/${extractNameFromXHandle(profile.x_handle)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={s.social}
                      aria-label={`${displayName} on X`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                      </svg>
                    </a>
                  )}
                  {profile.website && (
                    <a
                      href={profile.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={s.social}
                      aria-label={`${displayName}'s website`}
                    >
                      <Globe className="w-[18px] h-[18px]" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}

              <div className={s.actions}>
                {/* The owner's door to /pledges follows the pledging UI gate
                    (`lib/pledging/pledgingUi`): on production that page redirects
                    home, so a primary CTA pointing at it would be a button that
                    bounces. With pledging off the owner gets the same start-a-
                    nomination CTA a visitor does. */}
                {isProfileOwner && pledgingUi ? (
                  <Link href="/pledges" className={`${e.btn} ${e.btnPrimary}`}>
                    View my pledges
                  </Link>
                ) : (
                  <button
                    type="button"
                    className={`${e.btn} ${e.btnPrimary}`}
                    onClick={() =>
                      engage.open({
                        intent: ENGAGE_INTENTS.START_CAMPAIGN,
                        deferAuthUntilSubmit: true,
                      })
                    }
                  >
                    Vote now
                  </button>
                )}
                <button
                  type="button"
                  className={`${e.btn} ${e.btnSecondary}`}
                  onClick={() => setShowProfileShareModal(true)}
                >
                  <Share className="w-4 h-4" aria-hidden="true" />
                  Share
                </button>
                {isProfileOwner && (
                  <Link href={`/profiles/${profile.username}/edit`} className={`${e.btn} ${e.btnSecondary}`}>
                    <Settings className="w-4 h-4" aria-hidden="true" />
                    Settings
                  </Link>
                )}
              </div>
            </div>

            {/* One TooltipProvider for the whole rail, not one per cell. */}
            <TooltipProvider>
              <div className={e.heroStats}>
                {fanStats.map((stat) => (
                  <Tooltip key={stat.label}>
                    <TooltipTrigger asChild>
                      <div className={s.stat} data-fan-stat={stat.label}>
                        <div className={e.statN}>{formatCompactNumber(stat.n)}</div>
                        <div className={e.statL}>{stat.label}</div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>{stat.hint}</p>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </TooltipProvider>
          </div>
        </section>

      <div className={e.container}>

        {/* The fan's OWN pledges, and nobody else's (P6a U8, P6-R3). Renders
            NOTHING for a visitor and nothing for an owner with no pledges, which
            during P6a is everyone. Deliberately textually distinct from the
            LEGACY petition pledges the activity tab below still renders from
            `get_user_activity_feed` (Friction 5) -- a different table and a
            different product era, retired with D14, and none of those four
            branches is touched here. */}
        {pledgingUi && <FanPledgesStrip isProfileOwner={isProfileOwner} />}

        {/* ── Favourites ───────────────────────────────────────────────
            Four quadrants sharing one <FavoriteQuadrant> shell; each still
            renders its own mark, because a show is a plate and a person is a
            circle. */}
        <section className={e.section}>
          <div className={e.sectionHeadRow}>
            <h2 className={e.sectionTitle}>{firstName}&apos;s favourites</h2>
          </div>

          <div className={s.quadGrid}>
            <FavoriteQuadrant
              icon={Headphones}
              title="Podcasts"
              count={favoritePodcasts.length}
              expanded={!!expandedFavorites.podcasts}
              onToggle={() => toggleFavoritesSection("podcasts")}
              collapsedCount={FAVORITES_COLLAPSED_COUNT}
              tools={
                isProfileOwner && (
                  <button type="button" className={s.quadLink} onClick={handleAddPodcastClick}>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                )
              }
              empty={
                isProfileOwner
                  ? "Follow a show and it shows up here."
                  : `${firstName} does not follow a show yet.`
              }
            >
              {favoritesSlice(favoritePodcasts, "podcasts").map((podcast: Podcast) => (
                <Link key={podcast.id} href={`/podcasts/${podcast.slug}`} className={s.row}>
                  <FavoriteRow
                    art={
                      <div className={s.rowArt}>
                        <PodcastImage
                          src={podcast.image_url || ""}
                          alt=""
                          width={44}
                          height={44}
                        />
                      </div>
                    }
                    name={podcast.name}
                    sub="Podcast"
                  />
                </Link>
              ))}
            </FavoriteQuadrant>

            <FavoriteQuadrant
              icon={Users}
              title="Speakers"
              count={favoriteSpeakers.length}
              expanded={!!expandedFavorites.speakers}
              onToggle={() => toggleFavoritesSection("speakers")}
              collapsedCount={FAVORITES_COLLAPSED_COUNT}
              tools={
                isProfileOwner && (
                  <button type="button" className={s.quadLink} onClick={handleAddSpeakerClick}>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add
                  </button>
                )
              }
              empty={
                isProfileOwner
                  ? "Follow a speaker and it shows up here."
                  : `${firstName} does not follow a speaker yet.`
              }
            >
              {favoritesSlice(favoriteSpeakers, "speakers").map((kolFavorite: KOLFavorite) => {
                const speakerName = generateDisplayName(kolFavorite.speaker);
                const speakerProfileUrl = generateProfileUrl(kolFavorite.speaker);
                const row = (
                  <FavoriteRow
                    art={
                      <Avatar className="w-11 h-11 flex-shrink-0">
                        <AvatarImage src={getAvatarImageUrl(kolFavorite.speaker?.image_url) || ""} alt="" />
                        <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-sm">
                          {getInitials(speakerName)}
                        </AvatarFallback>
                      </Avatar>
                    }
                    name={speakerName}
                    sub={kolFavorite.speaker?.bio || "Speaker"}
                  />
                );
                return speakerProfileUrl ? (
                  <Link key={kolFavorite.id} href={speakerProfileUrl} className={s.row}>
                    {row}
                  </Link>
                ) : (
                  <div key={kolFavorite.id} className={s.row}>
                    {row}
                  </div>
                );
              })}
            </FavoriteQuadrant>

            <FavoriteQuadrant
              icon={Star}
              title="Nominations"
              count={favoriteNominations.length}
              expanded={!!expandedFavorites.nominations}
              onToggle={() => toggleFavoritesSection("nominations")}
              collapsedCount={FAVORITES_COLLAPSED_COUNT}
              empty={
                isProfileOwner
                  ? "Vote for a guest and the nomination shows up here."
                  : `${firstName} has not voted for a guest yet.`
              }
            >
              {favoritesSlice(favoriteNominations, "nominations").map((favorite) => {
                const href = nominationFavoriteHref(favorite);
                const nomineeName = favorite.nominee ? generateDisplayName(favorite.nominee) : "Nominee";
                const row = (
                  <FavoriteRow
                    art={
                      <Avatar className="w-11 h-11 flex-shrink-0">
                        <AvatarImage src={getAvatarImageUrl(favorite.nominee?.image_url) || ""} alt="" />
                        <AvatarFallback className="bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-sm">
                          {getInitials(nomineeName)}
                        </AvatarFallback>
                      </Avatar>
                    }
                    name={nomineeName}
                    sub={favorite.podcast?.name ? `on ${favorite.podcast.name}` : "Nomination"}
                    action={
                      isProfileOwner && (
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            removeNominationFavorite.mutate(favorite);
                          }}
                          disabled={removeNominationFavorite.isPending}
                          className={s.rowAction}
                          aria-label={`Remove ${nomineeName} from favourites`}
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )
                    }
                  />
                );
                return href ? (
                  <Link key={favorite.id} href={href} className={s.row}>
                    {row}
                  </Link>
                ) : (
                  <div key={favorite.id} className={s.row}>
                    {row}
                  </div>
                );
              })}
            </FavoriteQuadrant>

            <FavoriteQuadrant
              icon={PlayCircle}
              title="Episodes"
              count={shownEpisodes.length}
              expanded={!!expandedFavorites[episodesExpandKey]}
              onToggle={() => toggleFavoritesSection(episodesExpandKey)}
              collapsedCount={FAVORITES_COLLAPSED_COUNT}
              tools={
                isProfileOwner && (
                  <div className={s.miniSeg} role="group" aria-label="Episode list">
                    {([["favorites", "Favourites"], ["watchlist", "Watchlist"]] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={episodesTab === key}
                        className={episodesTab === key ? `${s.miniSegBtn} ${s.miniSegOn}` : s.miniSegBtn}
                        onClick={() => setEpisodesTab(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )
              }
              empty={
                episodesTab === "watchlist"
                  ? "Nothing saved for later yet. Tap “Listen later” on any episode."
                  : isProfileOwner
                    ? "Heart an episode and it shows up here."
                    : `${firstName} has not hearted an episode yet.`
              }
            >
              {favoritesSlice(shownEpisodes, episodesExpandKey).map((row) => (
                <Link key={row.episode.id} href={favoriteEpisodeHref(row)} className={s.row}>
                  <FavoriteRow
                    art={
                      <div className={s.rowArt}>
                        <PodcastImage
                          src={row.episode.image_url || row.episode.podcast?.image_url || ""}
                          alt=""
                          width={44}
                          height={44}
                        />
                      </div>
                    }
                    name={row.episode.title}
                    sub={row.episode.podcast?.name || "Episode"}
                    action={
                      isProfileOwner && (
                        <div
                          className="flex-shrink-0"
                          onClick={(ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                          }}
                        >
                          <EpisodeSaveButton
                            episodeId={row.episode.id}
                            kind={episodesTab === "watchlist" ? "watchlist" : "favorite"}
                            surface="profile_shelf"
                          />
                        </div>
                      )
                    }
                  />
                </Link>
              ))}
            </FavoriteQuadrant>
          </div>
        </section>

        {/* ── Activity / comments ──────────────────────────────────────
            The register's own segmented control, so this page's tab switch is
            the same control /explore sorts with. It replaced a bespoke bar
            whose active state was a stock border-blue-500. */}
        <section className={e.section}>
          <div className={e.sectionHeadRow}>
            <h2 className={e.sectionTitle} data-fan-panel={activeTab}>
              {activeTab === "comments" ? "Comments" : "Recent activity"}
            </h2>
            <div className={e.sortSeg} role="group" aria-label="Profile activity">
              {FAN_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={activeTab === tab.id}
                  className={activeTab === tab.id ? `${e.sortSegBtn} ${e.sortSegOn}` : e.sortSegBtn}
                  onClick={() => handleTabChange(tab.id)}
                  data-fan-tab={tab.id}
                >
                  {tab.label}
                  {tab.id === "comments" && voteComments.length > 0 && ` ${voteComments.length}`}
                </button>
              ))}
            </div>
          </div>

          {renderTabContent()}
        </section>

        {/* Episode activity — favorite episodes + written reviews */}
        <EpisodeActivitySections profileId={profile.id} />

        {/* Own-profile sign out, mobile's avatar goes straight to the
            profile (no dropdown), so this is the mobile sign-out path;
            kept on desktop too since the top bar carries no menu there
            either. QA-14 / Relay #469. */}
        {isProfileOwner && (
          <section className={e.section}>
            <div className={s.signOutRow}>
              <Button variant="ghost" size="sm" onClick={logout}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </Button>
            </div>
          </section>
        )}
      </div>

      {/* Add Favorite Podcast Modal */}
      <AddFavoritePodcastModal
        open={showAddPodcastModal}
        onOpenChange={setShowAddPodcastModal}
        onFavoriteAdded={handleFavoriteAdded}
      />

      {/* Add Favorite Speaker Modal */}
      <AddFavoriteSpeakerModal
        open={showAddSpeakerModal}
        onOpenChange={setShowAddSpeakerModal}
        onFavoriteAdded={handleSpeakerFavoriteAdded}
      />

      {/* Replace fan photo — same modal/route the speaker admin tool uses */}
      {isAdmin && replacePhotoIdentifier && (
        <ReplaceSpeakerPhotoModal
          open={replacePhotoOpen}
          onOpenChange={setReplacePhotoOpen}
          identifier={replacePhotoIdentifier}
          hostName={displayName}
          onUploaded={(newImageUrl) => {
            setLocalImageUrl(`${newImageUrl}?v=${Date.now()}`);
            router.replace(router.asPath);
          }}
        />
      )}

      {/* Profile share (UniversalShare in direct-rally mode) */}
      <UniversalShare
        isOpen={showProfileShareModal}
        onClose={() => setShowProfileShareModal(false)}
        shareFan={{
          name: displayName,
          xHandle: profile.x_handle?.replace(/^@/, "") || undefined,
          slug: profile.slug ?? undefined,
          imageUrl: getAvatarImageUrl(profile.image_url) || undefined,
          profileUrl: typeof window !== "undefined" ? window.location.href : "",
        }}
      />
      {engage.modal}
    </div>
  );
};
