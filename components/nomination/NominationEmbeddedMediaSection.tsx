"use client";

import React, { useState, useMemo, forwardRef, useRef } from "react";
import Link from "next/link";
import { useSWRConfig } from "swr";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { SectionSeedDialog } from "@/components/admin/SectionSeedDialog";
import {
  EmbeddedMediaReview,
  type EmbeddedMediaRow,
} from "@/components/admin/seedNomination/reviews/EmbeddedMediaReview";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";
import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";
import { MediaGridBase } from "@/components/common/MediaGridBase";
import { PodcastEmbeddedMediaManager } from "@/components/podcast/PodcastEmbeddedMediaManager";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import { extractMediaType, generatePodGuestUrl } from "@/utils/utils";
import {
  CANONICAL_PLATFORM_ORDER,
  derivePlatformTabs,
  detectPlatform,
  isDLogosMediaItem,
  PLATFORM_ICON_VARIANT,
  type PlatformId,
  type SayingTabId,
} from "./savingSectionTabs";
import { Plus } from "lucide-react";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { HighlightsCollapsible } from "@/components/podcast/v3/HighlightsCollapsible";
import { DiveDeeperLinkCard } from "@/components/podcast/v3/DiveDeeperLinkCard";
import type { MediaItem } from "@/interfaces/petition";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { SubmitHighlightModal } from "@/components/podcast/v3/SubmitHighlightModal";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";

interface NominationEmbeddedMediaSectionProps {
  podcastId?: string;
  xHandle?: string;
  podcast?: { id: string; name: string; slug: string; image_url?: string | null };
  media?: PodcastEmbeddedMedia[];
  /** How many approved embeds exist, which is NOT `media.length` — the page
   *  ships a first page of six. Absent or <= the rendered count, no control. */
  totalMediaCount?: number;
  /** Fetching the expanded page right now. */
  isLoadingMoreMedia?: boolean;
  /** Ask the page for the expanded page. Absent means this section is not
   *  paged by its caller (the speaker scope), and no control renders. */
  onShowAllMedia?: () => void;
  initialLinks?: PodcastEmbeddedMedia[];
  onMediaUpdate?: () => void;
  className?: string;
  hideTitle?: boolean;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
  // "nomination" (default) filters by show_on_nomination + requires podcastId.
  // "speaker" filters by show_on_speaker and is xHandle-only (no podcast context).
  scope?: "nomination" | "speaker";
}

// Detect media type (supporting reddit + facebook via extended check)
function detectMediaType(url: string): MediaItem["type"] | null {
  const type = extractMediaType(url);
  if (
    type === "twitter" ||
    type === "youtube" ||
    type === "tiktok" ||
    type === "instagram" ||
    type === "facebook"
  ) {
    return type;
  }
  const lower = url.toLowerCase();
  if (lower.includes("reddit.com") || lower.includes("redd.it")) return "reddit";
  return null;
}

// Convert a PodcastEmbeddedMedia URL to a MediaItem["type"] — for link items
// that may not have a recognisable embed type, we fall through and they are
// rendered as-is. We re-use detectMediaType so links whose URL is a known
// embed platform also render correctly.
function toMediaItemForLink(item: PodcastEmbeddedMedia): MediaItem | null {
  // For link-type assets we always produce a MediaItem; use detected type or
  // fall back to "other" (MediaGrid handles unknown types gracefully).
  const type = detectMediaType(item.asset_url) ?? ("other" as MediaItem["type"]);
  return {
    type,
    url: item.asset_url,
    index: item.order,
    title: item.description ?? undefined,
  };
}

function platformLabel(p: PlatformId): string {
  switch (p) {
    case "youtube":
      return "YouTube";
    case "twitter":
      return "X";
    case "reddit":
      return "Reddit";
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "facebook":
      return "Facebook";
  }
}

// "top" keeps the admin-curated `order`; "recent" sorts by newest `created_at`.
type SortMode = "top" | "recent";

function SortToggle({
  value,
  onChange,
}: {
  value: SortMode;
  onChange: (next: SortMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Sort highlights"
      className="inline-flex shrink-0 items-center rounded-full bg-gray-100 p-0.5 dark:bg-white/5"
    >
      {(["top", "recent"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
          className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
            value === mode
              ? "bg-white text-dld-violet shadow-sm dark:bg-white/10"
              : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
          }`}
        >
          {mode === "top" ? "Top" : "Recent"}
        </button>
      ))}
    </div>
  );
}

interface SayingTab {
  id: SayingTabId;
  label: string;
  /** Set on platform tabs, which render as the platform's icon. */
  platform?: PlatformId;
}

/**
 * The empty state, for the whole section or for one platform filter. The + is the same
 * submit door as "Submit Highlight" in the header, put where the eye already is.
 */
function EmptySayingBox({ message, onAdd }: { message: string; onAdd?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-8 text-center dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          aria-label="Submit a post"
          title="Submit a post"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-dld-violet text-white shadow-sm transition-transform duration-200 hover:scale-105 active:scale-95"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}
      <p className="max-w-md font-dm-sans text-gray-500 dark:text-gray-400">{message}</p>
    </div>
  );
}

// Controls row shared by the speaker-scope and nomination-scope renders:
// platform filter tabs on the left, a Recent/Top sort toggle + "See all" on
// the right. Renders nothing if there's nothing to show.
function SayingControlsRow({
  tabs,
  activeTab,
  onTabChange,
  showTabStrip,
  sortMode,
  onSortChange,
  showSort,
  seeAll,
}: {
  tabs: SayingTab[];
  activeTab: SayingTabId;
  onTabChange: (id: SayingTabId) => void;
  showTabStrip: boolean;
  sortMode: SortMode;
  onSortChange: (next: SortMode) => void;
  showSort: boolean;
  seeAll: React.ReactNode;
}) {
  if (!showTabStrip && !showSort && !seeAll) return null;
  return (
    // Mobile: stack into two rows so the platform pills get the full width to
    // scroll without the sort toggle / "See all" squeezing them. sm+ collapses
    // back to a single wrapped row with the controls pinned right.
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-3">
      {showTabStrip && (
        <div
          className="flex min-w-0 gap-2 overflow-x-auto pb-1 scrollbar-hide sm:flex-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          role="tablist"
        >
          {tabs.map((t) =>
            t.platform ? (
              // A platform filter is its brand mark: recognisable at a glance, and six of
              // them fit one row where six words did not. The name stays for screen readers
              // and on hover.
              <button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
                aria-label={t.label}
                title={t.label}
                onClick={() => onTabChange(t.id)}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                  activeTab === t.id
                    ? "bg-dld-violet/15 text-dld-violet"
                    : "text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/5 dark:hover:text-white"
                }`}
              >
                {/* The atoms paint a gold gradient as a fill attribute; fill-current re-inks
                    them to the tab's own colour. */}
                <Icon
                  variant={PLATFORM_ICON_VARIANT[t.platform]}
                  className="h-4 w-4 [&_path]:fill-current"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => onTabChange(t.id)}
                className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  activeTab === t.id
                    ? "bg-dld-violet/15 text-dld-violet"
                    : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ),
          )}
        </div>
      )}
      {(showSort || seeAll) && (
        <div className="flex items-center gap-3 sm:ml-auto sm:w-auto sm:shrink-0">
          {showSort && <SortToggle value={sortMode} onChange={onSortChange} />}
          {seeAll && <span className="ml-auto sm:ml-0">{seeAll}</span>}
        </div>
      )}
    </div>
  );
}

export const NominationEmbeddedMediaSection = forwardRef<
  HTMLElement,
  NominationEmbeddedMediaSectionProps
>(function NominationEmbeddedMediaSection(
  {
    podcastId,
    xHandle,
    podcast,
    media: propMedia,
    totalMediaCount,
    isLoadingMoreMedia = false,
    onShowAllMedia,
    initialLinks,
    onMediaUpdate,
    className = "",
    hideTitle = false,
    customTitle,
    onSaveHeading,
    onResetHeading,
    customSubtitle,
    onSaveSubtitle,
    onResetSubtitle,
    scope = "nomination",
  },
  ref,
) {
  const isSpeakerScope = scope === "speaker";
  const [activeTab, setActiveTab] = useState<SayingTabId>("all");
  const [sortMode, setSortMode] = useState<SortMode>("top");
  const [showManager, setShowManager] = useState(false);
  const [seedOpen, setSeedOpen] = useState(false);
  const { mutate: globalMutate } = useSWRConfig();
  const { isAdmin } = useIsAdmin();
  const { accessToken } = useAccessToken();
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  const canSeedEmbeddedMedia = Boolean(isAdmin && podcastId && xHandle && podcast?.name);

  const { userSignedIn } = useAuthState();
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  const handleSubmitClick = () => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setShowSubmitModal(true);
  };

  const handleAuthComplete = (result?: any) => {
    setShowAuthDialog(false);
    if (result) setShowSubmitModal(true);
  };

  // "Top" preserves the admin-curated `order`; "Recent" sorts by newest first.
  const sortComparator = useMemo(() => {
    if (sortMode === "recent") {
      return (a: PodcastEmbeddedMedia, b: PodcastEmbeddedMedia) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    }
    return (a: PodcastEmbeddedMedia, b: PodcastEmbeddedMedia) => a.order - b.order;
  }, [sortMode]);

  const sortedMedia = useMemo(
    () => [...(propMedia ?? [])].sort(sortComparator),
    [propMedia, sortComparator],
  );

  // Always fetch links so the "Others" tab visibility tracks reality even
  // when the user is on a platform-specific tab. Gating the fetch on
  // activeTab caused `showOthers` to fall back to `initialLinks?.length ?? 0`
  // when the SSR seed was empty, hiding the tab mid-session. The links list
  // is small, SWR dedupes within 5s, and `initialLinks` is still wired as
  // SSR fallback so first paint stays free.
  const { media: linkItems = [], mutate: mutateLinks } = useEmbeddedMedia({
    podcastId: isSpeakerScope ? undefined : podcastId,
    xHandle,
    assetType: "link",
    showOnNomination: !isSpeakerScope,
    showOnSpeaker: isSpeakerScope ? true : undefined,
    fallbackData: initialLinks,
  });

  const sortedLinks = useMemo(
    () => [...linkItems].sort(sortComparator),
    [linkItems, sortComparator],
  );

  // Build dynamic tab list
  const platformTabs = useMemo(
    () => derivePlatformTabs(sortedMedia),
    [sortedMedia],
  );
  const showOthers = sortedLinks.length > 0;
  // Sorting only matters once there's more than one card to order.
  const showSort = sortedMedia.length + sortedLinks.length > 1;
  const showDlogos = useMemo(
    () => [...sortedMedia, ...sortedLinks].some(isDLogosMediaItem),
    [sortedMedia, sortedLinks],
  );
  // The nomination page offers every platform filter from the start (Brian, 2026-09-26), so
  // the row says which kinds of post belong here even before any exist. The speaker page
  // keeps deriving them from what is present.
  const filterPlatforms: PlatformId[] = isSpeakerScope ? platformTabs : CANONICAL_PLATFORM_ORDER;
  const allTabs: SayingTab[] = [
    { id: "all", label: "All" },
    ...(showDlogos ? [{ id: "dlogos" as SayingTabId, label: "dLogos" }] : []),
    ...filterPlatforms.map((p) => ({ id: p as SayingTabId, label: platformLabel(p), platform: p })),
    ...(showOthers ? [{ id: "others" as SayingTabId, label: "Others" }] : []),
  ];
  const activeLabel = allTabs.find((t) => t.id === activeTab)?.label ?? "";
  const canSubmit = Boolean(podcast);

  // Items for the active tab (as PodcastEmbeddedMedia, converted later).
  // The collapsible wrapper handles overflow visually, so we render the full
  // filtered list per tab — no per-tab slicing.
  const activeItems = useMemo(() => {
    if (activeTab === "all") {
      return [...sortedMedia, ...sortedLinks];
    }
    if (activeTab === "dlogos") {
      return [...sortedMedia, ...sortedLinks].filter(isDLogosMediaItem);
    }
    if (activeTab === "others") {
      return sortedLinks;
    }
    return sortedMedia.filter(
      (m) => detectPlatform(m.asset_url) === activeTab,
    );
  }, [activeTab, sortedMedia, sortedLinks]);

  // Split active items into two render groups:
  //  - mediaForGrid: items with a recognised embed platform AND asset_type "media".
  //    These render through <MediaGridBase> as embedded social posts/videos.
  //  - linkItemsForCards: everything else (asset_type "link" OR unknown URL).
  //    These render as <DiveDeeperLinkCard> tiles.
  // Pass raw PodcastEmbeddedMedia items through (not stripped MediaItem wrappers)
  // so MediaMetaBlock can read creator_id/created_at and resolve submitter info —
  // wrapping drops those fields and forces "Anonymous User".
  // For the Others tab everything is treated as a link card; we ignore mediaForGrid.
  const { mediaForGrid, linkItemsForCards } = useMemo(() => {
    if (activeTab === "others") {
      return { mediaForGrid: [] as PodcastEmbeddedMedia[], linkItemsForCards: activeItems };
    }
    const mediaGridItems: PodcastEmbeddedMedia[] = [];
    const linkCardItems: PodcastEmbeddedMedia[] = [];
    for (const item of activeItems) {
      const type = detectMediaType(item.asset_url);
      if (item.asset_type === "media" && type) {
        mediaGridItems.push(item);
      } else {
        linkCardItems.push(item);
      }
    }
    return { mediaForGrid: mediaGridItems, linkItemsForCards: linkCardItems };
  }, [activeItems, activeTab]);

  // Stable memoized objects for PodcastEmbeddedMediaManager props — prevents
  // inline object literals from re-triggering the manager's init useEffect on
  // every parent render (root cause of the auto-deselect bug).
  const v3Speaker = useMemo(
    () => ({ x_handle: xHandle ?? "", first_name: "", last_name: "" }),
    [xHandle],
  );
  const v3Podcast = useMemo(
    () =>
      podcast
        ? {
            id: podcast.id,
            name: podcast.name,
            slug: podcast.slug,
            image_url: podcast.image_url ?? undefined,
          }
        : undefined,
    [podcast?.id, podcast?.name, podcast?.slug, podcast?.image_url],
  );
  const voicesUrl = useMemo(() => {
    if (isSpeakerScope || !podcast?.slug || !xHandle) return null;
    const guestUrl = generatePodGuestUrl(podcast.slug, xHandle);
    return guestUrl ? `${guestUrl}/voices` : null;
  }, [isSpeakerScope, podcast?.slug, xHandle]);
  const showSeeAll = Boolean(
    voicesUrl && (sortedMedia.length > 0 || sortedLinks.length > 0),
  );
  const seeAllLink =
    showSeeAll && voicesUrl ? (
      <Link
        href={voicesUrl}
        className="shrink-0 text-[11px] font-mono text-dld-violet hover:text-dld-violet/80 transition-colors"
        aria-label="See all voices"
      >
        See all →
      </Link>
    ) : null;

  // If missing required props, don't render.
  // Speaker scope only requires xHandle; nomination scope requires both.
  if (!xHandle || (!isSpeakerScope && !podcastId)) {
    return null;
  }

  const handleMediaUpdate = () => {
    void mutateLinks();
    onMediaUpdate?.();
    // Force-invalidate every embedded-media SWR cache scoped to this xHandle —
    // covers the parent's media hook on the nomination page, the section's
    // link hook here, and any other sibling that reads the same handle. The
    // /api/v2/embedded-media URL serializes x_handle with @ encoded as %40, so
    // we match it directly via encodeURIComponent.
    if (xHandle) {
      void globalMutate((key) =>
        typeof key === "string" &&
        key.startsWith("/api/v2/embedded-media") &&
        key.includes(`x_handle=${encodeURIComponent(xHandle)}`)
      );
    }
  };

  const handleManagerOpenChange = (open: boolean) => {
    setShowManager(open);
    if (!open) {
      handleMediaUpdate();
    }
  };

  // Empty state — render the section for both admins and non-admins so signed-out
  // users see the header + "Submit Highlight" CTA instead of a missing section.
  // Speaker-scope callers gate on having content externally; if it's empty here
  // we just bail rather than showing the nomination-flavored empty state.
  if (isSpeakerScope && sortedMedia.length === 0 && sortedLinks.length === 0) {
    return null;
  }
  if (sortedMedia.length === 0 && sortedLinks.length === 0) {
    return (
      <section
        ref={ref}
        id="why"
        className={`pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 scroll-mt-[160px] ${className}`}
      >
        <V3SectionHeader
          title="What People Are Saying"
          collapsible={false}
          subtitle={
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle="Voices already speaking out in support of this conversation."
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
          }
          titleNode={(isStuck) =>
            !hideTitle ? (
              <EditableSectionHeading
                ref={headingRef}
                defaultTitle="What People Are Saying"
                customTitle={customTitle}
                onSave={onSaveHeading}
                className={isStuck ? "text-xl sm:text-2xl" : undefined}
              />
            ) : null
          }
          rightContent={
            <div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
              {podcast && (
                <button
                  type="button"
                  onClick={handleSubmitClick}
                  className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
                >
                  Submit Highlight
                </button>
              )}
              {isAdmin && (
                <AdminSectionControls
                  isAdmin={isAdmin}
                  onSeedWithAI={canSeedEmbeddedMedia ? () => setSeedOpen(true) : undefined}
                  onEditHeading={
                    onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                  }
                  onResetHeading={onResetHeading}
                  onEditSubheading={
                    onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                  }
                  onResetSubheading={onResetSubtitle}
                  onEditManually={() => setShowManager(true)}
                  editLabel="Add Media"
                />
              )}
            </div>
          }
        >
          <div className="space-y-6">
            <SayingControlsRow
              tabs={allTabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              showTabStrip={allTabs.length > 1}
              sortMode={sortMode}
              onSortChange={setSortMode}
              showSort={false}
              seeAll={null}
            />
            <EmptySayingBox
              message={
                activeTab !== "all"
                  ? `No ${activeLabel} posts here yet. Add the first one.`
                  : isAdmin
                    ? "No media added yet. Add tweets, videos, or other embeds to showcase public voices."
                    : "No voices yet. Submit a tweet, video, or post to be the first."
              }
              onAdd={canSubmit ? handleSubmitClick : undefined}
            />
          </div>
        </V3SectionHeader>

        {/* Admin media manager modal */}
        {isAdmin && (
          <PodcastEmbeddedMediaManager
            open={showManager}
            onOpenChange={handleManagerOpenChange}
            initialMode="add"
            podcast={v3Podcast}
            speaker={v3Speaker}
            assetType="media"
          />
        )}

        {/* AI seed dialog — populates this section with X posts + YouTube
            clips relevant to the nomination. Uses Grok-4 + x_search via
            /api/v2/admin/seed-nomination/embedded-media. */}
        {canSeedEmbeddedMedia && podcast && xHandle && (
          <SectionSeedDialog
            open={seedOpen}
            onOpenChange={setSeedOpen}
            title="What People Are Saying"
            podcastId={podcast.id}
            podcastName={podcast.name}
            showAuthorToggle
            seedEndpoint="/api/v2/admin/seed-nomination/embedded-media"
            // mode=generate makes the endpoint return rows for review/edit
            // without writing to the DB. Save runs the same endpoint with
            // mode=apply + the (possibly edited) rows.
            // force_regenerate so re-seeding doesn't short-circuit when AI rows
            // already exist (apply purges + re-inserts anyway).
            seedParams={{ x_handle: xHandle, mode: "generate", force_regenerate: true }}
            promptKey="nomination_embedded_media"
            renderReview={(data, onChange) => {
              const rows: EmbeddedMediaRow[] = Array.isArray(data?.rows) ? data.rows : [];
              return (
                <EmbeddedMediaReview
                  items={rows}
                  onChange={(next) => onChange({ ...data, rows: next })}
                />
              );
            }}
            onSave={async (data, postAsDlogos) => {
              const rows: EmbeddedMediaRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
              if (rows.length === 0) {
                toast({ variant: "destructive", title: "Nothing to save — add at least one media item." });
                throw new Error("empty rows");
              }
              const res = await fetch("/api/v2/admin/seed-nomination/embedded-media", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken ?? ""}`,
                },
                body: JSON.stringify({
                  podcast_id: podcast.id,
                  x_handle: xHandle,
                  mode: "apply",
                  rows,
                  post_as_dlogos: postAsDlogos,
                }),
              });
              const payload = await res.json();
              if (!res.ok || !payload.success) {
                throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
              }
              handleMediaUpdate();
            }}
          />
        )}

        {/* Public submit modal */}
        {podcast && (
          <SubmitHighlightModal
            isOpen={showSubmitModal}
            onClose={() => setShowSubmitModal(false)}
            podcastId={podcast.id}
            podcastName={podcast.name}
            speakerXHandle={xHandle ?? null}
            showOnPodcast={true}
            showOnSpeaker={true}
            showOnNomination={true}
            onSuccess={handleMediaUpdate}
          />
        )}

        {/* Auth dialog */}
        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={handleAuthComplete}
          allowEditEmail={true}
          title="Sign in to submit a highlight"
          description="Join the community to submit clips and posts."
        />
      </section>
    );
  }

  const showTabStrip = allTabs.length > 1;

  // Speaker-scope render: V3 section header to match peer sections on the
  // profile page. No public Submit (needs a podcast). Admin "Manage Media"
  // dropdown is still shown so admins can edit speaker-scoped items.
  if (isSpeakerScope) {
    return (
      <section
        ref={ref}
        id="why"
        className={`scroll-mt-[160px] ${className}`}
      >
        <V3SectionHeader
          title="What People Are Saying"
          subtitle="Voices already speaking out about this speaker."
          rightContent={
            isAdmin ? (
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditManually={() => setShowManager(true)}
                editLabel="Manage Media"
                className="flex-shrink-0"
              />
            ) : undefined
          }
        >
          {isAdmin && (
            <PodcastEmbeddedMediaManager
              open={showManager}
              onOpenChange={handleManagerOpenChange}
              initialMode="manage"
              podcast={v3Podcast}
              speaker={v3Speaker}
              assetType="media"
            />
          )}
          <div className="space-y-8">
            <SayingControlsRow
              tabs={allTabs}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              showTabStrip={showTabStrip}
              sortMode={sortMode}
              onSortChange={setSortMode}
              showSort={showSort}
              seeAll={seeAllLink}
            />
            <HighlightsCollapsible>
              {activeTab === "others" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {linkItemsForCards.map((item) => (
                    <DiveDeeperLinkCard
                      key={item.id}
                      url={item.asset_url}
                      description={item.description ?? undefined}
                    />
                  ))}
                </div>
              ) : (
                <MediaGridBase
                  items={mediaForGrid}
                  maxColumns={2}
                  className="tweet-container"
                  showDiveDeeper={false}
                  preserveOrder
                  useMasonry
                  extraItems={linkItemsForCards.map((item) => (
                    <DiveDeeperLinkCard
                      key={item.id}
                      url={item.asset_url}
                      description={item.description ?? undefined}
                    />
                  ))}
                />
              )}
            </HighlightsCollapsible>
          </div>
        </V3SectionHeader>
      </section>
    );
  }

  return (
    <section
      ref={ref}
      id="why"
      className={`pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 scroll-mt-[160px] ${className}`}
    >
      <V3SectionHeader
        title="What People Are Saying"
        collapsible={false}
        subtitle={
          !hideTitle ? (
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle="Voices already speaking out in support of this conversation."
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
          ) : undefined
        }
        titleNode={(isStuck) =>
          !hideTitle ? (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="What People Are Saying"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          ) : null
        }
        rightContent={
          <div className="flex flex-wrap items-center justify-start gap-2 sm:justify-end">
            {podcast && (
              <button
                type="button"
                onClick={handleSubmitClick}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
              >
                Submit Highlight
              </button>
            )}
            {isAdmin && (
              <AdminSectionControls
                isAdmin={isAdmin}
                onSeedWithAI={canSeedEmbeddedMedia ? () => setSeedOpen(true) : undefined}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
                onEditManually={() => setShowManager(true)}
                editLabel="Manage Media"
                className="flex-shrink-0"
              />
            )}
          </div>
        }
      >
        <div className="space-y-8">
          {/* Platform filter tabs + Recent/Top sort toggle + "See all". */}
          <SayingControlsRow
            tabs={allTabs}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            showTabStrip={showTabStrip}
            sortMode={sortMode}
            onSortChange={setSortMode}
            showSort={showSort}
            seeAll={seeAllLink}
          />

          {/* Media grid / Others tab.
              Others tab: everything renders as DiveDeeperLinkCard.
              All / platform tabs: media items render via MediaGrid; any link items
              (and unknown-platform URLs) render as DiveDeeperLinkCards beneath. */}
          {activeItems.length === 0 ? (
            <EmptySayingBox
              message={
                onShowAllMedia &&
                typeof totalMediaCount === "number" &&
                totalMediaCount > sortedMedia.length
                  ? `No ${activeLabel} posts in the ones loaded so far.`
                  : `No ${activeLabel} posts here yet. Add the first one.`
              }
              onAdd={canSubmit ? handleSubmitClick : undefined}
            />
          ) : (
            activeTab === "others" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {linkItemsForCards.map((item) => (
                  <DiveDeeperLinkCard
                    key={item.id}
                    url={item.asset_url}
                    description={item.description ?? undefined}
                  />
                ))}
              </div>
            ) : (
              // Link cards are passed as extraItems so they share the same
              // CSS columns masonry as the media cards instead of rendering in
              // a separate grid below.
              <MediaGridBase
                items={mediaForGrid}
                maxColumns={2}
                className="tweet-container"
                showDiveDeeper={false}
                preserveOrder
                useMasonry
                extraItems={linkItemsForCards.map((item) => (
                  <DiveDeeperLinkCard
                    key={item.id}
                    url={item.asset_url}
                    description={item.description ?? undefined}
                  />
                ))}
              />
            )
          )}

          {/*
            THE REST OF THE LIST, on request.

            The section server-renders a first page of six. That is not a display
            choice — each row here mounts a third-party embed, and a nomination
            with 38 of them was pulling ~1.5 MB of Instagram and Facebook
            JavaScript before anyone had scrolled to it. The count comes from the
            RPC's true total rather than this array's length, so the control is
            offered only when there is genuinely something behind it.
          */}
          {onShowAllMedia &&
          typeof totalMediaCount === "number" &&
          totalMediaCount > sortedMedia.length ? (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={onShowAllMedia}
                disabled={isLoadingMoreMedia}
                className="rounded-full border border-[#342249]/15 dark:border-dld-white/15 px-5 py-2 text-sm font-semibold text-gray-700 dark:text-gray-200 transition-colors hover:border-dld-violet/40 hover:text-dld-violet disabled:opacity-60"
              >
                {isLoadingMoreMedia ? "Loading…" : "Show more"}
              </button>
            </div>
          ) : null}
        </div>
      </V3SectionHeader>

      {/* Admin media manager modal */}
      {isAdmin && (
        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={handleManagerOpenChange}
          initialMode="manage"
          podcast={v3Podcast}
          speaker={v3Speaker}
          assetType="media"
        />
      )}

      {/* AI seed dialog — same generate → review → apply flow as the
          empty-state version, available from the populated-state admin
          dropdown. */}
      {canSeedEmbeddedMedia && podcast && xHandle && (
        <SectionSeedDialog
          open={seedOpen}
          onOpenChange={setSeedOpen}
          title="What People Are Saying"
          podcastId={podcast.id}
          podcastName={podcast.name}
          showAuthorToggle
          seedEndpoint="/api/v2/admin/seed-nomination/embedded-media"
          seedParams={{ x_handle: xHandle, mode: "generate", force_regenerate: true }}
          promptKey="nomination_embedded_media"
          renderReview={(data, onChange) => {
            const rows: EmbeddedMediaRow[] = Array.isArray(data?.rows) ? data.rows : [];
            return (
              <EmbeddedMediaReview
                items={rows}
                onChange={(next) => onChange({ ...data, rows: next })}
              />
            );
          }}
          onSave={async (data, postAsDlogos) => {
            const rows: EmbeddedMediaRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
            if (rows.length === 0) {
              toast({ variant: "destructive", title: "Nothing to save — add at least one media item." });
              throw new Error("empty rows");
            }
            const res = await fetch("/api/v2/admin/seed-nomination/embedded-media", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken ?? ""}`,
              },
              body: JSON.stringify({
                podcast_id: podcast.id,
                x_handle: xHandle,
                mode: "apply",
                rows,
                post_as_dlogos: postAsDlogos,
              }),
            });
            const payload = await res.json();
            if (!res.ok || !payload.success) {
              throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
            }
            handleMediaUpdate();
          }}
        />
      )}

      {/* Public submit modal */}
      {podcast && (
        <SubmitHighlightModal
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          podcastId={podcast.id}
          podcastName={podcast.name}
          speakerXHandle={xHandle ?? null}
          showOnPodcast={true}
          showOnSpeaker={true}
          showOnNomination={true}
          onSuccess={handleMediaUpdate}
        />
      )}

      {/* Auth dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title="Sign in to submit a highlight"
        description="Join the community to submit clips and posts."
      />
    </section>
  );
});
