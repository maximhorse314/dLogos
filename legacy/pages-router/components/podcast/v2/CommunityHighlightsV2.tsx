"use client";

import React, { useState, useMemo, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp, Pencil, Plus, Sparkles } from "lucide-react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { MediaGridBase } from "@/components/common/MediaGridBase";
import { PodcastEmbeddedMediaManager } from "@/components/podcast/PodcastEmbeddedMediaManager";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { SubmitHighlightModal } from "@/components/podcast/v3/SubmitHighlightModal";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAuthState } from "@/hooks/useAuthState";
import { extractMediaType } from "@/utils/utils";
import { AdminHiddenSectionNotice } from "@/components/admin/AdminHiddenSectionNotice";
import type { ShareContext } from "@/components/podcast/v3/V3ShareModal";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

type PlatformFilter = "all" | "youtube" | "twitter" | "tiktok" | "instagram" | "reddit" | "video";

const PLATFORM_LABELS: Record<PlatformFilter, string> = {
  all: "All",
  youtube: "YouTube",
  twitter: "X",
  tiktok: "TikTok",
  instagram: "Instagram",
  reddit: "Reddit",
  video: "Video",
};

interface CommunityHighlightsV2Props {
  podcastId: string;
  podcastSlug: string;
  podcastName: string;
  hideExpandButton?: boolean;
  onShare?: (context: ShareContext) => void;
  onAdminAddMedia?: () => void;
  onAdminSeedWithAI?: () => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
  /**
   * External data source (e.g. the podcast page's SSR-hydrated, merged
   * media+link useEmbeddedMediaInfinite call). When provided, this component
   * skips its own internal useEmbeddedMedia fetch and defers pagination to
   * `onLoadMore`/`hasNextPage`/`isFetchingNextPage` instead of its own
   * isExpanded/limitItems(4) toggle. Other callers (PodcastPageV2,
   * V3_1PodcastPage prototype) omit this and keep the original behavior.
   */
  media?: PodcastEmbeddedMedia[];
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
  /** External refetch, called instead of the internal SWR mutate when `media` is provided. */
  onRefetch?: () => void;
}

export function CommunityHighlightsV2({
  podcastId,
  podcastSlug,
  podcastName,
  hideExpandButton = false,
  onShare,
  onAdminAddMedia,
  onAdminSeedWithAI,
  titleOverride,
  subtitleOverride,
  media: mediaOverride,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onRefetch,
}: CommunityHighlightsV2Props) {
  const [adminDropdownOpen, setAdminDropdownOpen] = useState(false);
  const { isAdmin } = useIsAdmin();
  const { userSignedIn } = useAuthState();

  // UI state
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeFilter, setActiveFilter] = useState<PlatformFilter>("all");
  const [showManager, setShowManager] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  const usesExternalMedia = mediaOverride !== undefined;

  // Fetch podcast-level media — skipped when the caller passes its own
  // (merged, paginated) `media` prop.
  const { media: internalMedia, mutate: mutateMedia } = useEmbeddedMedia({
    podcastId,
    showOnPodcast: true,
    showOnNomination: false,
    enabled: !usesExternalMedia,
  });
  const rawMedia = usesExternalMedia ? mediaOverride! : internalMedia;
  const refreshMedia = usesExternalMedia ? (onRefetch ?? (() => {})) : mutateMedia;

  // Determine which platform types are present
  const availablePlatforms = useMemo(() => {
    const platforms = new Set<PlatformFilter>();
    for (const item of rawMedia) {
      const p = extractMediaType(item.asset_url);
      if (p && p !== "audio") platforms.add(p as PlatformFilter);
    }
    return Array.from(platforms);
  }, [rawMedia]);

  const showFilters = availablePlatforms.length >= 2;

  // Filter media by selected platform. A row with no recognized platform (e.g.
  // a blog/transcript/forum link — merged in via useEmbeddedMediaInfinite's
  // asset_type=media,link) still counts toward "all" rather than vanishing
  // outright; it just has no pill of its own, so a SPECIFIC platform filter
  // still excludes it (there's nothing for the user to have selected it under).
  const filteredMedia = useMemo(() => {
    return rawMedia.filter((item) => {
      const platform = extractMediaType(item.asset_url);
      if (platform === "audio") return false;
      if (activeFilter === "all") return true;
      return !!platform && platform === activeFilter;
    });
  }, [rawMedia, activeFilter]);

  // Share handler for individual media items
  const handleShareHighlight = useCallback((url: string, type: string, title?: string) => {
    if (onShare) {
      onShare({ type: "highlight", mediaType: type, title });
    }
  }, [onShare]);

  // Handle submit button click (auth gate)
  const handleSubmitClick = useCallback(() => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    setShowSubmitModal(true);
  }, [userSignedIn]);

  const handleAuthComplete = useCallback((result?: any) => {
    setShowAuthDialog(false);
    if (result) {
      setShowSubmitModal(true);
    }
  }, []);

  // Non-admin + no media → hidden
  if (rawMedia.length === 0 && !isAdmin) {
    return null;
  }

  // Admin empty state
  if (rawMedia.length === 0 && isAdmin) {
    const hasDropdown = onAdminAddMedia || onAdminSeedWithAI;
    return (
      <section className="space-y-3">
        <AdminHiddenSectionNotice label="highlights" />
        <div className="flex items-start justify-between p-6 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900/50">
          <div>
            <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white leading-tight">
              Community Highlights
            </h2>
            <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
              No highlights yet. Add clips, tweets, or other embeds to showcase community voices.
            </p>
          </div>
          {hasDropdown ? (
            <div className="flex items-center gap-2 flex-shrink-0">
              <div className="relative">
              <button
                onClick={() => setAdminDropdownOpen((v) => !v)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-dld-violet hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                title="Edit community highlights"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              {adminDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAdminDropdownOpen(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 w-48 rounded-md border border-border bg-popover p-1 shadow-md">
                    {onAdminAddMedia && (
                      <button
                        onClick={() => { setAdminDropdownOpen(false); onAdminAddMedia(); }}
                        className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left hover:bg-accent transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        Add Media
                      </button>
                    )}
                    {onAdminSeedWithAI && (
                      <button
                        onClick={() => { setAdminDropdownOpen(false); onAdminSeedWithAI(); }}
                        className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left hover:bg-accent transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                        Seed with AI
                      </button>
                    )}
                  </div>
                </>
              )}
              </div>
              <button
                onClick={handleSubmitClick}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
              >
                Submit Highlight
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button onClick={() => setShowManager(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Add Media
              </Button>
            </div>
          )}
        </div>

        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={(open) => {
            setShowManager(open);
            if (!open) refreshMedia();
          }}
          podcast={{ id: podcastId, name: podcastName, slug: podcastSlug }}
        />

        <SubmitHighlightModal
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          podcastId={podcastId}
          podcastName={podcastName}
          onSuccess={() => refreshMedia()}
        />

        <AuthenticationDialog
          open={showAuthDialog}
          onOpenChange={setShowAuthDialog}
          onComplete={handleAuthComplete}
          allowEditEmail={true}
          title="Sign in to submit a highlight"
          description={`Join the community to submit clips and posts for ${podcastName}.`}
        />
      </section>
    );
  }

  const adminPencil = (onAdminAddMedia || onAdminSeedWithAI) ? (
    <div className="relative">
      <button
        onClick={() => setAdminDropdownOpen((v) => !v)}
        className="p-1.5 rounded-lg text-gray-400 hover:text-dld-violet hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        title="Edit community highlights"
      >
        <Pencil className="w-3.5 h-3.5" />
      </button>
      {adminDropdownOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAdminDropdownOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-50 w-48 rounded-md border border-border bg-popover p-1 shadow-md">
            {onAdminAddMedia && (
              <button
                onClick={() => { setAdminDropdownOpen(false); onAdminAddMedia(); }}
                className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left hover:bg-accent transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                Add Media
              </button>
            )}
            {onAdminSeedWithAI && (
              <button
                onClick={() => { setAdminDropdownOpen(false); onAdminSeedWithAI(); }}
                className="flex w-full items-center gap-2.5 rounded-sm px-3 py-2 text-sm text-left hover:bg-accent transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                Seed with AI
              </button>
            )}
          </div>
        </>
      )}
    </div>
  ) : (
    <Button variant="ghost" size="sm" onClick={() => setShowManager(true)}>
      <Pencil className="w-4 h-4" />
    </Button>
  );

  return (
    <>
      <V3SectionHeader
        title={titleOverride ?? "Community Highlights"}
        subtitle={subtitleOverride ?? "Clips and posts from the community"}
        rightContent={
          <div className="flex items-center gap-2">
            {isAdmin && adminPencil}
            <button
              onClick={handleSubmitClick}
              className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
            >
              Submit Highlight
            </button>
          </div>
        }
      >
        <div className="space-y-6">
          {/* Filter pills */}
          {showFilters && (
            <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg w-fit flex-wrap">
              {(["all", ...availablePlatforms] as PlatformFilter[]).map((filter) => (
                <button
                  key={filter}
                  onClick={() => setActiveFilter(filter)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    activeFilter === filter
                      ? "bg-white dark:bg-gray-950 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  {PLATFORM_LABELS[filter] || filter}
                </button>
              ))}
            </div>
          )}

          {/* Media grid with expansion */}
          <div>
            <MediaGridBase
              items={filteredMedia}
              maxColumns={2}
              useMasonry={true}
              className="tweet-container"
              limitItems={usesExternalMedia ? undefined : (hideExpandButton ? undefined : (isExpanded ? undefined : 4))}
              showDiveDeeper={false}
              contextSlug={podcastSlug}
              onShareItem={onShare ? handleShareHighlight : undefined}
            />

            {/* Show more — server-paginated when the caller drives us via
                hasNextPage/onLoadMore (real pagination); otherwise the
                original client-side expand toggle over the fully-fetched list. */}
            {usesExternalMedia ? (
              hasNextPage && (
                <div className="mt-4">
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onLoadMore}
                      disabled={isFetchingNextPage}
                      className="flex items-center gap-2 text-sm bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      <ChevronDown className="w-4 h-4" />
                      {isFetchingNextPage ? "Loading…" : "Show more"}
                    </Button>
                  </div>
                </div>
              )
            ) : (
              !hideExpandButton && filteredMedia.length > 4 && (
                <div className="mt-4">
                  <div className="flex justify-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsExpanded(!isExpanded)}
                      className="flex items-center gap-2 text-sm bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          Show less
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          Show {filteredMedia.length - 4} more
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </V3SectionHeader>

      {/* Admin media manager modal */}
      {isAdmin && (
        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={(open) => {
            setShowManager(open);
            if (!open) refreshMedia();
          }}
          podcast={{ id: podcastId, name: podcastName, slug: podcastSlug }}
        />
      )}

      {/* Community submit modal */}
      <SubmitHighlightModal
        isOpen={showSubmitModal}
        onClose={() => setShowSubmitModal(false)}
        podcastId={podcastId}
        podcastName={podcastName}
        onSuccess={() => mutateMedia()}
      />

      {/* Auth dialog for unauthenticated users */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title="Sign in to submit a highlight"
        description={`Join the community to submit clips and posts for ${podcastName}.`}
      />
    </>
  );
}
