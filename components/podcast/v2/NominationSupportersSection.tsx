"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { Star, Search, X, Users, Play, Pencil, Video, Mic, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { SourceBadge } from "@/components/ui/atoms/badges/SourceBadge";
import { TestimonialCard } from "./TestimonialCard";
import { TestimonialPlaybackDialog } from "./TestimonialPlaybackDialog";
import Link from "next/link";
import { useRouter } from "next/router";
import { generateProfileUrl, getAvatarImageUrl } from "@/utils/utils";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

// Incremental reveal: render this many rows initially per tab, and grow by
// the same chunk on each "Show more" click — mirrors ShapeDiscussionSection.
// Matches the server page size every tab's own query fetches at
// (useNominationSignaturesInfinite / the get_nomination_page_sections RPC).
const INITIAL_PAGE_SIZE = 6;
const PAGE_SIZE = 6;

interface Signature {
  id: string;
  signer_id?: string | null;
  first_name: string;
  last_name: string;
  display_name?: string | null;
  email: string;
  is_public: boolean;
  comment?: string | null;
  is_featured: boolean;
  signature_number?: number;
  created_at: string;
  source?: "app" | "x";
  content_url?: string | null;
  signer?: {
    id: string;
    avatar_url?: string | null;
    x_handle?: string | null;
  } | null;
  /** Whether this signer also paid to boost this nomination -- computed
   *  per-row server-side against exactly this page's signer ids, never
   *  derived by intersecting a separately-fetched boost list. */
  boosted?: boolean;
  boost_amount_cents?: number | null;
}

interface NominationVideo {
  id: string;
  media_type?: "video" | "audio";
  mux_playback_id?: string | null;
  duration_seconds?: number | null;
  moderation_status: "pending" | "approved" | "rejected";
  is_featured?: boolean;
  signature?: {
    id: string;
    first_name: string;
    last_name: string;
    display_name?: string | null;
    is_featured?: boolean;
    signer?: {
      id: string;
      avatar_url?: string | null;
    } | null;
    boosted?: boolean;
    boost_amount_cents?: number | null;
  } | null;
  created_at: string;
}

interface NominationSupportersSectionProps {
  signatures: Signature[];
  videos?: NominationVideo[];
  totalCount: number;
  speakerName: string;
  currentUserId?: string | null;
  isAdmin?: boolean;
  onToggleFeature?: (signatureId: string) => void;
  onEditComment?: (signatureId: string, currentComment: string | null) => void;
  /** Admin-only: delete this signature (and its related video/comment). */
  onDeleteSignature?: (signatureId: string) => Promise<void> | void;
  /** Admin-only: clear just the comment — leaves the vote/signature intact. */
  onDeleteComment?: (signatureId: string) => Promise<void> | void;
  hasMore?: boolean;
  onLoadMore?: () => void;
  isLoading?: boolean;
  /**
   * Comments-only signature stream, paginated independently of the main list.
   * Powers the "Comments" tab so users can page through every commenter, not
   * just whichever happened to land in the loaded pages of the main feed.
   */
  commentSignatures?: Signature[];
  commentsHasMore?: boolean;
  onLoadMoreComments?: () => void;
  isLoadingMoreComments?: boolean;
  hideTitle?: boolean;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
  /** Paid boosts for this nomination. Powers the "Boosting" tab directly so
   *  every booster shows — including boost-only supporters who never voted and
   *  boosters whose signature hasn't been paged in yet. */
  boosts?: SupporterBoost[];
  /**
   * Board-eligible pledges for this nomination. Powers the "Pledging" tab the same way
   * `boosts` powers "Boosting" — directly, so a pledger who never voted still appears.
   * Already filtered by `pledge_on_leaderboard` upstream: nothing here re-derives privacy.
   */
  pledges?: SupporterPledge[];
  /** How many backers chose not to be named, MEASURED (never a subtraction). Stated under
   *  the Pledging tab, which is the surface that claims to list the backers. */
  privateBackerCount?: number;
  /**
   * How many backers the board can name IN TOTAL, counted before the read's limit.
   *
   * This tab IS the full list of backers, so when the board is longer than what arrived it
   * has to say so rather than end quietly at the last row it was given. Absent or equal to
   * `pledges.length` renders nothing.
   */
  namedBackerCount?: number;
  /**
   * A tab another surface is asking for — the Pledges section's "See all backers".
   *
   * An OBJECT with a nonce rather than a bare tab name: pressing "See all backers" twice
   * must open Pledging both times, and a string that has not changed since the reader
   * navigated away would leave them on whatever tab they had since chosen. Applied only when
   * the requested tab exists, so a nomination with no pledges is not sent to an empty list.
   */
  focusTab?: { tab: string; nonce: number } | null;
  /**
   * The Featured tab's OWN list — its own paginated read, not a client-side
   * filter over `signatures`. Recency-ordered `signatures` used to hide any
   * featured item outside its own loaded page, so the Featured tab is now fed
   * by a dedicated, independently-paginated source (SSR-seeded, same as
   * `signatures`).
   */
  featuredSignatures?: Signature[];
  /** True total of featured signatures (RPC/API count, not this page's length). */
  featuredTotalCount?: number;
  featuredHasMore?: boolean;
  onLoadMoreFeatured?: () => void;
  isLoadingFeatured?: boolean;
  /**
   * Whether boosting/pledging are CONFIGURED for this show — the Boosting and
   * Pledging tabs are gated on these, not on whether `boosts`/`pledges` happen
   * to be non-empty yet. Boost/pledge data is fetched client-side only (the
   * page's own SSR client has no access to those tables), so gating the tab
   * on data presence made it pop in and out after hydration; gating on config
   * is stable from the first paint (boostEnabledForPage reads SSR-seeded
   * podcast.page_config).
   */
  boostEnabledForPage?: boolean;
  pledgeEnabledForPage?: boolean;
}

/** Minimal shape of a paid boost needed to render a booster row. Mirrors
 *  `BoostHistoryItem` from useNominationBoostSummary. */
interface SupporterBoost {
  id: string;
  display_name: string;
  avatar_url: string | null;
  profile_id: string | null;
  amount_cents: number;
  paid_at: string | null;
}

/** The board row a pledger occupies. Mirrors `NominationPledgeLeaderboardEntry`. */
interface SupporterPledge {
  rank: number;
  backer_id: string | null;
  display_name: string;
  avatar_url: string | null;
  total_amount_cents: number;
  first_pledged_at: string;
}

type FilterTab = "featured" | "boosting" | "pledging" | "all" | "comments" | "media";

function getInitials(firstName: string, lastName: string): string {
  return `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase();
}

function getDisplayName(signature: Signature): string {
  if (signature.display_name) return signature.display_name;
  if (!signature.is_public) return "Anonymous";
  return `${signature.first_name} ${signature.last_name}`.trim();
}

function formatTimeAgo(timestamp: string): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInHours < 1) return "Just now";
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;
  return date.toLocaleDateString();
}

interface VoiceItem {
  id: string;
  type: "video" | "audio" | "comment" | "signature";
  displayName: string;
  initials: string;
  content: string;
  createdAt: string;
  isFeatured: boolean;
  avatarUrl?: string | null;
  source?: "app" | "x";
  contentUrl?: string | null;
  voterHandle?: string | null;
  boosted?: boolean;
  /** Cents boosted — present only for rows sourced from the boost list, used to
   *  render "Boosted $X" in the Boosting tab. */
  boostAmountCents?: number;
  pledged?: boolean;
  /** Cents pledged — present only for rows sourced from the board. */
  pledgeAmountCents?: number;
  video?: NominationVideo;
  signature?: Signature;
}

export function NominationSupportersSection({
  signatures,
  videos = [],
  totalCount,
  speakerName,
  currentUserId,
  isAdmin = false,
  onToggleFeature,
  onEditComment,
  onDeleteSignature,
  onDeleteComment,
  hasMore = false,
  commentSignatures,
  commentsHasMore = false,
  onLoadMoreComments,
  isLoadingMoreComments = false,
  onLoadMore,
  isLoading = false,
  hideTitle = false,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
  pledges,
  privateBackerCount = 0,
  namedBackerCount,
  focusTab = null,
  boosts,
  featuredSignatures = [],
  featuredTotalCount = 0,
  featuredHasMore = false,
  onLoadMoreFeatured,
  isLoadingFeatured = false,
  boostEnabledForPage = false,
  pledgeEnabledForPage = false,
}: NominationSupportersSectionProps) {
  const router = useRouter();
  // Prefetched profile hrefs for this session — prevents re-prefetching the same
  // URL multiple times when the user hovers back and forth.
  const prefetchedRef = React.useRef<Set<string>>(new Set());
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  const hasMedia = videos.some((v) => v.moderation_status === "approved");

  /*
   * The Featured tab is its OWN paginated read (`featuredSignatures`), not a
   * filter over `signatures` — a featured signature outside the recency-
   * ordered main page used to make the tab (and its content) disappear
   * entirely. `featuredTotalCount` is the true server count, so the tab is
   * offered even before any row has loaded.
   */
  const hasFeaturedItems = useMemo(() => {
    const hasFeaturedVid = videos.some(
      (v) => v.moderation_status === "approved" && (v.is_featured || v.signature?.is_featured)
    );
    return featuredTotalCount > 0 || featuredSignatures.length > 0 || hasFeaturedVid;
  }, [featuredTotalCount, featuredSignatures, videos]);

  /*
   * Boosting/Pledging tabs are offered whenever the FEATURE is configured for
   * this show (boostEnabledForPage / pledgeEnabledForPage), independent of
   * whether `boosts`/`pledges` have loaded yet — those are fetched client-side
   * only (this page's SSR client has no access to those tables), so gating
   * solely on data presence made the tab pop in and out after hydration.
   * `boosts?.length`/`pledges?.length` remain as a fallback so the tab still
   * appears for a caller that has real data but hasn't wired the config prop.
   *
   * The Pledging tab ALSO needs the pledging UI (`lib/pledging/pledgingUi`),
   * gated here rather than only at the caller so the tab cannot reappear
   * through some other page that happens to pass `pledges` — this component
   * is the one place that decides the tab exists. Boosting is untouched:
   * boost is not flagged.
   */
  const hasBoosters = boostEnabledForPage || (boosts?.length ?? 0) > 0;
  const pledgingUi = usePledgingUiEnabled();
  const hasPledgers = pledgeEnabledForPage || (pledgingUi && (pledges?.length ?? 0) > 0);

  const defaultTab = (!isAdmin && !hasFeaturedItems) ? "all" : "featured";
  const [activeTab, setActiveTab] = useState<FilterTab>(defaultTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_PAGE_SIZE);
  const [selectedPlayback, setSelectedPlayback] = useState<{
    mediaType: "video" | "audio";
    playbackId: string;
    voterName: string;
    voterAvatarUrl?: string | null;
    comment?: string | null;
    duration?: number | null;
  } | null>(null);

  const TABS: { key: FilterTab; label: string }[] = useMemo(() => {
    // All Voters leads: it is the table's whole population, so it reads first
    // and the money/curation filters follow it.
    const tabs: { key: FilterTab; label: string }[] = [{ key: "all", label: "All Voters" }];
    if (isAdmin || hasFeaturedItems) tabs.push({ key: "featured", label: "Featured" });
    if (hasBoosters) tabs.push({ key: "boosting", label: "Boosting" });
    if (hasPledgers) tabs.push({ key: "pledging", label: "Pledging" });
    tabs.push({ key: "comments", label: "Comments" });
    if (hasMedia) tabs.push({ key: "media", label: "Media" });
    return tabs;
  }, [isAdmin, hasFeaturedItems, hasBoosters, hasPledgers, hasMedia]);

  /*
   * A tab another surface asked for — today the Pledges section's "See all backers".
   * Applied only when that tab EXISTS: a nomination with no pledges has no Pledging tab, and
   * honouring the request anyway would land the reader on a list that renders nothing.
   *
   * TABS IS A DEPENDENCY, and that is what makes the pledging gate work here. The
   * pledging read answers false until after mount, so Pledging is absent on the first
   * render and a request that only ran once would be dropped for a nomination that does
   * have backers. Re-running when the tab list changes honours it the moment the tab
   * exists — and still drops it forever on production, where it never appears.
   */
  useEffect(() => {
    if (!focusTab) return;
    if (!TABS.some((tab) => tab.key === focusTab.tab)) return;
    setActiveTab(focusTab.tab as FilterTab);
  }, [focusTab, TABS]);


  // Build a unified voice item from a signature row. Used for the main
  // paginated list, the featured list and the parallel comment-only stream —
  // keeps display logic in one place so every source produces identical
  // voice items.
  const buildVoiceFromSignature = (sig: Signature): VoiceItem => {
    const hasComment = sig.comment && sig.comment.trim();
    return {
      id: sig.id,
      type: hasComment ? "comment" : "signature",
      displayName: getDisplayName(sig),
      initials: sig.is_public ? getInitials(sig.first_name, sig.last_name) : "??",
      content: hasComment ? sig.comment! : "Voted",
      createdAt: sig.created_at,
      isFeatured: sig.is_featured,
      avatarUrl: getAvatarImageUrl(sig.signer?.avatar_url),
      source: sig.source,
      contentUrl: sig.content_url ?? null,
      voterHandle: sig.signer?.x_handle ?? null,
      boosted: !!sig.boosted,
      boostAmountCents: sig.boosted ? sig.boost_amount_cents ?? undefined : undefined,
      signature: sig,
    };
  };

  // Same for a video/audio testimonial row. Shared by "All" (every approved
  // video) and "Featured" (only the featured ones) so the two never disagree
  // on how a video renders as a voice.
  const buildVoiceFromVideo = (video: NominationVideo): VoiceItem => {
    const sig = video.signature;
    const displayName = sig?.display_name ||
      (sig ? `${sig.first_name} ${sig.last_name}`.trim() : "Anonymous");
    const initials = sig ? getInitials(sig.first_name, sig.last_name) : "??";
    const mediaType = video.media_type || "video";

    return {
      id: video.id,
      type: mediaType,
      displayName,
      initials,
      content: `${mediaType === "audio" ? "Audio" : "Video"} testimonial`,
      createdAt: video.created_at,
      isFeatured: video.is_featured || sig?.is_featured || false,
      avatarUrl: getAvatarImageUrl(sig?.signer?.avatar_url),
      source: (sig as Signature | undefined)?.source,
      contentUrl: (sig as Signature | undefined)?.content_url ?? null,
      voterHandle: (sig as Signature | undefined)?.signer?.x_handle ?? null,
      boosted: !!sig?.boosted,
      boostAmountCents: sig?.boosted ? sig?.boost_amount_cents ?? undefined : undefined,
      video,
      signature: sig ? { ...sig, id: sig.id, email: "", is_public: true, created_at: video.created_at } as Signature : undefined,
    };
  };

  // Combine signatures and videos into unified voice items
  const allVoices = useMemo(() => {
    const voices: VoiceItem[] = [];
    const signatureIdsWithVideos = new Set(
      videos.filter((v) => v.signature?.id).map((v) => v.signature!.id)
    );

    // Add approved videos/audio
    videos
      .filter((v) => v.moderation_status === "approved")
      .forEach((video) => voices.push(buildVoiceFromVideo(video)));

    // Add signatures (exclude those with videos to avoid duplication)
    signatures.forEach((sig) => {
      if (!signatureIdsWithVideos.has(sig.id)) {
        voices.push(buildVoiceFromSignature(sig));
      }
    });

    return voices.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [signatures, videos]);

  // The Featured tab's OWN list: featured videos + featured signatures, its
  // own paginated source rather than a filter over `allVoices` — a featured
  // signature outside the recency-ordered main page used to be invisible here
  // entirely (the bug this two-source merge fixes). A featured video's own
  // row wins over a duplicate signature row, same dedup as `allVoices`.
  const featuredVoices = useMemo(() => {
    const featuredVideoRows = videos.filter(
      (v) => v.moderation_status === "approved" && (v.is_featured || v.signature?.is_featured)
    );
    const signatureIdsWithFeaturedVideos = new Set(
      featuredVideoRows.filter((v) => v.signature?.id).map((v) => v.signature!.id)
    );

    const voices: VoiceItem[] = featuredVideoRows.map(buildVoiceFromVideo);
    featuredSignatures.forEach((sig) => {
      if (!signatureIdsWithFeaturedVideos.has(sig.id)) {
        voices.push(buildVoiceFromSignature(sig));
      }
    });

    return voices.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [featuredSignatures, videos]);

  // Dedicated voice list for the Comments tab — pulls from the parallel
  // commentSignatures stream so the user can page through every commenter,
  // not just whichever happen to fall in the loaded pages of the main feed.
  // Falls back to the main allVoices comments if the parent didn't supply
  // a comment stream (keeps the component usable in storybook/legacy callers).
  const commentVoices = useMemo(() => {
    if (!commentSignatures || commentSignatures.length === 0) {
      return allVoices.filter((v) => v.type === "comment");
    }
    return commentSignatures
      .filter((sig) => sig.comment && sig.comment.trim().length > 0)
      .map(buildVoiceFromSignature)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [commentSignatures, allVoices]);

  // Booster rows for the "Boosting" tab, built straight from the boost list so
  // every booster shows — including boost-only supporters (no vote/signature)
  // and boosters whose signature hasn't been paged into `signatures` yet.
  const boostVoices = useMemo<VoiceItem[]>(() => {
    return (boosts ?? [])
      .map((b) => {
        const name = b.display_name?.trim() || "Supporter";
        return {
          id: `boost-${b.id}`,
          type: "signature" as const,
          displayName: name,
          initials: name.charAt(0).toUpperCase() || "?",
          content: "Boosted",
          createdAt: b.paid_at ?? new Date().toISOString(),
          isFeatured: false,
          avatarUrl: getAvatarImageUrl(b.avatar_url),
          boosted: true,
          boostAmountCents: b.amount_cents,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [boosts]);

  /*
   * The board, as rows. Ordered by AMOUNT rather than by time, because that is what the
   * board is — its `rank` is the ordering, and re-sorting by `first_pledged_at` here would
   * print a rank column that disagrees with the order it sits in.
   */
  const pledgeVoices = useMemo<VoiceItem[]>(() => {
    return (pledges ?? [])
      .map((p) => {
        const name = p.display_name?.trim() || "A backer";
        return {
          id: `pledge-${p.backer_id ?? p.rank}`,
          type: "signature" as const,
          displayName: name,
          initials: name.charAt(0).toUpperCase() || "?",
          content: "Pledged",
          createdAt: p.first_pledged_at,
          isFeatured: false,
          avatarUrl: getAvatarImageUrl(p.avatar_url),
          pledged: true,
          pledgeAmountCents: p.total_amount_cents,
        };
      })
      .sort((a, b) => (b.pledgeAmountCents ?? 0) - (a.pledgeAmountCents ?? 0));
  }, [pledges]);

  /* Only ever true when the caller told us the board's real size AND it is bigger than what
     it handed over. An unset count says nothing, and a count that matches is a complete list
     with nothing to disclaim. */
  const boardIsTruncated =
    typeof namedBackerCount === "number" && namedBackerCount > pledgeVoices.length;

  const filteredVoices = useMemo(() => {
    const source =
      activeTab === "comments" ? commentVoices
      : activeTab === "boosting" ? boostVoices
      : activeTab === "pledging" ? pledgeVoices
      : activeTab === "featured" ? featuredVoices
      : allVoices;
    return source.filter((voice) => {
      if (activeTab === "comments" && voice.type !== "comment") return false;
      if (activeTab === "media" && voice.type !== "video" && voice.type !== "audio") return false;
      if (searchQuery &&
        !voice.displayName.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !voice.content.toLowerCase().includes(searchQuery.toLowerCase())
      ) return false;
      return true;
    });
  }, [allVoices, commentVoices, boostVoices, pledgeVoices, featuredVoices, activeTab, searchQuery]);

  // Auto-load more from the server when the user reveals beyond what's
  // currently loaded. "All", "Featured" and "Comments" each have their own
  // server-paginated stream; Boosting/Pledging/Media filter in-memory over
  // whatever their (client-fetched or derived) source already holds.
  const useServerTotalForAll = activeTab === "all" && !searchQuery;
  const useServerTotalForFeatured = activeTab === "featured" && !searchQuery && !!onLoadMoreFeatured;
  const useServerTotalForComments = activeTab === "comments" && !searchQuery && !!onLoadMoreComments;
  useEffect(() => {
    if (useServerTotalForAll) {
      if (!hasMore || !onLoadMore || isLoading) return;
      if (visibleCount > filteredVoices.length) onLoadMore();
      return;
    }
    if (useServerTotalForFeatured) {
      if (!featuredHasMore || !onLoadMoreFeatured || isLoadingFeatured) return;
      if (visibleCount > filteredVoices.length) onLoadMoreFeatured();
      return;
    }
    if (useServerTotalForComments) {
      if (!commentsHasMore || !onLoadMoreComments || isLoadingMoreComments) return;
      if (visibleCount > filteredVoices.length) onLoadMoreComments();
    }
  }, [
    visibleCount,
    useServerTotalForAll,
    useServerTotalForFeatured,
    useServerTotalForComments,
    hasMore,
    onLoadMore,
    isLoading,
    featuredHasMore,
    onLoadMoreFeatured,
    isLoadingFeatured,
    commentsHasMore,
    onLoadMoreComments,
    isLoadingMoreComments,
    filteredVoices.length,
  ]);

  // Tab/search changes reset the reveal so each new view starts at the first
  // INITIAL_PAGE_SIZE rows.
  useEffect(() => {
    setVisibleCount(INITIAL_PAGE_SIZE);
  }, [activeTab, searchQuery]);

  const effectiveVisibleCount = Math.min(visibleCount, filteredVoices.length);
  const visibleVoices = filteredVoices.slice(0, effectiveVisibleCount);
  // Server-paginated stream still has more rows we haven't pulled yet.
  const activeStreamHasMore =
    (useServerTotalForAll && hasMore) ||
    (useServerTotalForFeatured && featuredHasMore) ||
    (useServerTotalForComments && commentsHasMore);
  const hasMoreToShow =
    filteredVoices.length > effectiveVisibleCount || activeStreamHasMore;
  const canShowLess = effectiveVisibleCount > INITIAL_PAGE_SIZE;
  const isPageLoading =
    activeStreamHasMore && visibleCount > filteredVoices.length;

  /*
   * Nothing to show at all. PLEDGES COUNT TOWARD "SOMETHING": a nomination whose only
   * supporters are backers who never voted has no signatures and no boosts, and without this
   * the whole section — Pledging tab included — disappeared for exactly the people the tab
   * was added to surface.
   */
  if (
    signatures.length === 0 &&
    featuredSignatures.length === 0 &&
    boostVoices.length === 0 &&
    pledgeVoices.length === 0
  ) {
    return null;
  }

  const handlePlayMedia = (voice: VoiceItem) => {
    if (!voice.video?.mux_playback_id) return;
    setSelectedPlayback({
      mediaType: (voice.type === "audio" ? "audio" : "video"),
      playbackId: voice.video.mux_playback_id,
      voterName: voice.displayName,
      voterAvatarUrl: voice.avatarUrl,
      comment: voice.signature?.comment,
      duration: voice.video.duration_seconds,
    });
  };

  return (
    <section className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 scroll-mt-24">
      {hideTitle ? (
        renderBody()
      ) : (
        <V3SectionHeader
          title="Supporters"
          collapsible={false}
          subtitle={
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle={`${totalCount.toLocaleString()} people catalyzing dialogue`}
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
          }
          titleNode={(isStuck) => (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="Supporters"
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
                className="flex-shrink-0"
              />
            ) : undefined
          }
        >
          {renderBody()}
        </V3SectionHeader>
      )}
    </section>
  );

  function renderBody() {
    return (
      <>
        {/* Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-[#342249]/10 dark:border-white/10 mb-8">
          {/* Up to six tabs: on a phone they scroll in their own row rather than pushing the page sideways. */}
          <div className="flex min-w-0 gap-6 overflow-x-auto [scrollbar-width:none] sm:gap-8 [&::-webkit-scrollbar]:hidden">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`pb-4 text-sm font-medium transition-colors relative flex-none whitespace-nowrap ${
                  activeTab === tab.key
                    ? "text-gray-900 dark:text-white"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                {tab.label}
                {activeTab === tab.key && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gray-900 dark:bg-white" />
                )}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowSearch(!showSearch)}
            aria-label={showSearch ? "Close search" : "Search supporters"}
            className="flex-none p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            {showSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>
        </div>

        {showSearch && (
          <div className="mb-8">
            <Input
              placeholder="Search supporters..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="max-w-md h-12 rounded-xl"
              autoFocus
            />
          </div>
        )}

        {/* Media tab: grid layout */}
        {activeTab === "media" ? (
          <div>
            {isLoading && filteredVoices.length === 0 ? (
              <div className="py-16 text-center">
                <div className="flex items-center justify-center space-x-2">
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse" />
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse delay-150" />
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse delay-300" />
                </div>
              </div>
            ) : filteredVoices.length === 0 ? (
              <div className="py-16 text-center">
                <Video className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
                <p className="text-gray-500 dark:text-gray-400">No media testimonials yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {visibleVoices.map((voice) => (
                  <TestimonialCard
                    key={voice.id}
                    mediaType={voice.type === "audio" ? "audio" : "video"}
                    playbackId={voice.video?.mux_playback_id}
                    voterName={voice.displayName}
                    voterAvatarUrl={voice.avatarUrl}
                    duration={voice.video?.duration_seconds}
                    comment={voice.signature?.comment}
                    onPlay={() => handlePlayMedia(voice)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          /* List layout for other tabs */
          <div>
            {isLoading && filteredVoices.length === 0 ? (
              <div className="py-16 text-center">
                <div className="flex items-center justify-center space-x-2">
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse" />
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse delay-150" />
                  <div className="h-2 w-2 bg-gray-300 rounded-full animate-pulse delay-300" />
                </div>
              </div>
            ) : filteredVoices.length === 0 ? (
              <div className="py-16 text-center">
                <Users className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
                <p className="text-gray-500 dark:text-gray-400">
                  {activeTab === "featured" ? "No featured supporters yet"
                    : activeTab === "comments" ? "No comments yet"
                    : activeTab === "pledging" ? "No backers to show"
                    : "No supporters found"}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {visibleVoices.map((voice) => {
                const baseProfileUrl =
                  voice.signature?.is_public !== false && voice.voterHandle
                    ? generateProfileUrl({ x_handle: voice.voterHandle })
                    : null;
                // Force fan view — supporter context means "show me their fan
                // activity", even if they happen to also be a KOL.
                const profileUrl = baseProfileUrl ? `${baseProfileUrl}?view=fan` : null;
                const onAvatarHover = () => {
                  if (!profileUrl) return;
                  // `<Link prefetch>` only prefetches static pages; profile uses
                  // getStaticProps with revalidate, but still a data fetch on
                  // the client. router.prefetch triggers it ahead of the click.
                  if (prefetchedRef.current.has(profileUrl)) return;
                  prefetchedRef.current.add(profileUrl);
                  router.prefetch(profileUrl);
                };
                return (
                  <div
                    key={voice.id}
                    className="group flex items-start gap-4 py-5 border-b border-gray-100 dark:border-gray-800 last:border-0"
                  >
                    {profileUrl ? (
                      <Link
                        href={profileUrl}
                        prefetch={false}
                        onMouseEnter={onAvatarHover}
                        className="flex-shrink-0 transition-transform duration-150 hover:scale-105 rounded-full"
                        aria-label={`View ${voice.displayName}'s profile`}
                      >
                        <HexagonVoterAvatar
                          src={voice.avatarUrl}
                          alt={voice.displayName}
                          initials={voice.initials}
                          size="md"
                          variant={voice.pledged ? "gold" : voice.boosted ? "blue" : "teal"}
                        />
                      </Link>
                    ) : (
                      <div className="flex-shrink-0">
                        <HexagonVoterAvatar
                          src={voice.avatarUrl}
                          alt={voice.displayName}
                          initials={voice.initials}
                          size="md"
                          variant={voice.pledged ? "gold" : voice.boosted ? "blue" : "teal"}
                        />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="font-author font-semibold text-gray-900 dark:text-white">
                          {voice.displayName}
                        </span>
                        {voice.source && (
                          <SourceBadge
                            size="sm"
                            source={voice.source}
                            contentUrl={voice.contentUrl}
                            handle={voice.voterHandle}
                          />
                        )}
                        {voice.pledged && (
                          <span className="inline-flex shrink-0 items-center rounded-full bg-dld-gold2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-dld-goldInk">
                            Pledged
                          </span>
                        )}
                        {voice.boosted && !voice.pledged && (
                          <span className="inline-flex shrink-0 items-center rounded-full bg-[#E3EEF7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#215D86] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0]">
                            Boosted
                          </span>
                        )}
                        <span className="font-dm-sans text-sm text-gray-400 dark:text-gray-500">
                          {formatTimeAgo(voice.createdAt)}
                        </span>
                      </div>

                      {voice.type === "comment" ? (
                        <div className="flex items-start gap-2">
                          <p className="font-dm-sans text-gray-600 dark:text-gray-300 leading-relaxed flex-1">
                            &ldquo;{voice.content}&rdquo;
                          </p>
                          {onEditComment && currentUserId && voice.signature?.signer_id === currentUserId && (
                            <button
                              onClick={() => onEditComment(voice.signature!.id, voice.signature?.comment || null)}
                              className="opacity-0 group-hover:opacity-100 p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all flex-shrink-0"
                              title="Edit your comment"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (voice.type === "video" || voice.type === "audio") && voice.video?.mux_playback_id ? (
                        <button
                          onClick={() => handlePlayMedia(voice)}
                          className="mt-2 rounded-lg overflow-hidden max-w-md relative group/video"
                        >
                          {voice.type === "video" ? (
                            <>
                              <img
                                src={`https://image.mux.com/${voice.video.mux_playback_id}/thumbnail.jpg?width=400&height=225`}
                                alt={`Video by ${voice.displayName}`}
                                className="w-full aspect-video object-cover rounded-lg"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover/video:bg-black/30 transition-colors rounded-lg">
                                <div className="w-12 h-12 rounded-full bg-black/60 flex items-center justify-center">
                                  <Play className="w-5 h-5 text-white ml-0.5" fill="currentColor" />
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="flex items-center gap-3 px-4 py-3 bg-teal-50 dark:bg-teal-900/20 rounded-lg border border-teal-200 dark:border-teal-800">
                              <Mic className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                              <span className="text-sm font-medium text-teal-700 dark:text-teal-300">
                                Audio testimonial
                              </span>
                              <Play className="w-4 h-4 text-teal-500 ml-auto" />
                            </div>
                          )}
                        </button>
                      ) : voice.pledgeAmountCents != null ? (
                        <p className="font-dm-sans text-sm font-semibold tabular-nums text-dld-goldInk">
                          Pledged ${(voice.pledgeAmountCents / 100).toLocaleString()}
                        </p>
                      ) : voice.boostAmountCents != null ? (
                        <p className="font-dm-sans text-sm font-semibold tabular-nums text-[#215D86] dark:text-[#8FCDF0]">
                          Boosted ${(voice.boostAmountCents / 100).toLocaleString()}
                        </p>
                      ) : (
                        <p className="font-dm-sans text-gray-500 dark:text-gray-400 text-sm">
                          Voted
                        </p>
                      )}
                    </div>

                    {isAdmin && voice.signature && (
                      <div className="flex items-center gap-1">
                        {onToggleFeature && (
                          <button
                            onClick={() => onToggleFeature(voice.signature!.id)}
                            className={`p-2 rounded-lg transition-colors ${
                              voice.isFeatured
                                ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                                : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                            }`}
                            title={voice.isFeatured ? "Remove from featured" : "Feature this"}
                          >
                            <Star className={`w-4 h-4 ${voice.isFeatured ? "fill-current" : ""}`} />
                          </button>
                        )}
                        {voice.type === "comment" && onDeleteComment ? (
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Delete the comment from ${voice.displayName}? Their vote will remain.`)) return;
                              await onDeleteComment(voice.signature!.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all"
                            title="Delete this comment (admin)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : onDeleteSignature && voice.type !== "comment" ? (
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Delete vote from ${voice.displayName}? This also removes any media they left.`)) return;
                              await onDeleteSignature(voice.signature!.id);
                            }}
                            className="opacity-0 group-hover:opacity-100 p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-all"
                            title="Delete this supporter (admin)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
              </div>
            )}

            {activeTab === "pledging" && boardIsTruncated && (
              /* The board carries more named backers than this read asked for. Saying so is
                 the difference between a list that ends and a list that is complete: the
                 count comes from the RPC's own window count, taken before the limit, so it
                 is never `pledgeVoices.length` describing itself. */
              <p className="mt-4 text-[13px] text-gray-500 dark:text-gray-400">
                {`Showing the top ${pledgeVoices.length.toLocaleString()} of ${(namedBackerCount ?? 0).toLocaleString()} backers.`}
              </p>
            )}

            {activeTab === "pledging" && privateBackerCount > 0 && (
              /* The board does not sum to the total above it whenever someone chose privacy.
                 MEASURED, never a subtraction: `unique_backers` and the board come from
                 different predicates, so their difference also contains named backers whose
                 charge declined — reported as privacy, that describes them wrongly. */
              <p className="mt-4 text-[13px] text-gray-500 dark:text-gray-400">
                {privateBackerCount === 1
                  ? "1 more backer is not shown by choice."
                  : `${privateBackerCount.toLocaleString()} more backers are not shown by choice.`}
              </p>
            )}
          </div>
        )}

        {/* Show more / Show less — incremental reveal in INITIAL_PAGE_SIZE
            chunks. Pill styling matches the collapsible button on V3 podcast
            and nomination pages. */}
        {(hasMoreToShow || canShowLess) && filteredVoices.length > 0 && (
          <div className="flex items-center justify-center gap-3 mt-8 mb-8">
            {canShowLess && (
              <button
                onClick={() => setVisibleCount(INITIAL_PAGE_SIZE)}
                className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
              >
                Show less
              </button>
            )}
            {hasMoreToShow && (
              <button
                onClick={() => {
                  const base = Math.min(visibleCount, filteredVoices.length);
                  setVisibleCount(base + PAGE_SIZE);
                }}
                disabled={isPageLoading}
                className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all disabled:opacity-60"
              >
                {isPageLoading ? "Loading…" : "Show more"}
              </button>
            )}
          </div>
        )}

        {/* Playback Dialog */}
        {selectedPlayback && (
          <TestimonialPlaybackDialog
            open={!!selectedPlayback}
            onOpenChange={(open) => { if (!open) setSelectedPlayback(null); }}
            mediaType={selectedPlayback.mediaType}
            playbackId={selectedPlayback.playbackId}
            voterName={selectedPlayback.voterName}
            voterAvatarUrl={selectedPlayback.voterAvatarUrl}
            comment={selectedPlayback.comment}
            duration={selectedPlayback.duration}
          />
        )}
      </>
    );
  }
}
