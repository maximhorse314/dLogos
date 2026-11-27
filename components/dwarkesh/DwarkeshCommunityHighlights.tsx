"use client";

import React, { useState, useMemo, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ChevronDown, ChevronRight, ChevronUp, Pencil, Plus, Send, Loader2 } from "lucide-react";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { PodcastEmbeddedMediaManager } from "@/components/podcast/PodcastEmbeddedMediaManager";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAuthState } from "@/hooks/useAuthState";
import { extractMediaType } from "@/utils/utils";
import { toast } from "@/components/ui/use-toast";
import type { MediaItem } from "@/interfaces/petition";

type HighlightFilter = "all" | "clips" | "media";

const CLIP_TYPES = new Set(["youtube", "tiktok", "video"]);
const MEDIA_TYPES = new Set(["twitter", "reddit", "instagram"]);

// Detect platform from URL (extended version for reddit support)
function detectPlatformFromUrl(url: string): MediaItem["type"] | null {
  const type = extractMediaType(url);
  if (type === "twitter" || type === "youtube" || type === "tiktok" || type === "instagram" || type === "video") {
    return type;
  }
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes("reddit.com") || lowerUrl.includes("redd.it")) return "reddit";
  return null;
}

interface DwarkeshCommunityHighlightsProps {
  podcastId: string;
  podcastSlug: string;
  podcastName: string;
}

export function DwarkeshCommunityHighlights({
  podcastId,
  podcastSlug,
  podcastName,
}: DwarkeshCommunityHighlightsProps) {
  const { isAdmin } = useIsAdmin();
  const { userSignedIn, userInfo } = useAuthState();

  // UI state
  const [isSectionOpen, setIsSectionOpen] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeFilter, setActiveFilter] = useState<HighlightFilter>("all");
  const [showManager, setShowManager] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  // Submit form state
  const [submitUrl, setSubmitUrl] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch podcast-level media
  const { media: rawMedia, mutate: mutateMedia } = useEmbeddedMedia({
    podcastId,
    showOnPodcast: true,
    showOnNomination: false,
  });

  // Filter media by category
  const filteredMedia = useMemo(() => {
    if (activeFilter === "all") return rawMedia;
    return rawMedia.filter((item) => {
      const platform = detectPlatformFromUrl(item.asset_url);
      if (!platform) return false;
      if (activeFilter === "clips") return CLIP_TYPES.has(platform);
      if (activeFilter === "media") return MEDIA_TYPES.has(platform);
      return true;
    });
  }, [rawMedia, activeFilter]);

  // Convert to MediaItem[] for MediaGrid
  const mediaForGrid: MediaItem[] = useMemo(() => {
    const items: MediaItem[] = [];
    for (const item of filteredMedia) {
      const type = detectPlatformFromUrl(item.asset_url);
      if (type) {
        items.push({
          type,
          url: item.asset_url,
          index: item.order,
          title: item.description ?? undefined,
        });
      }
    }
    return items;
  }, [filteredMedia]);

  // Check if each filter category has items (for showing/hiding filter pills)
  const hasClips = useMemo(() => rawMedia.some((item) => {
    const p = detectPlatformFromUrl(item.asset_url);
    return p && CLIP_TYPES.has(p);
  }), [rawMedia]);

  const hasMedia = useMemo(() => rawMedia.some((item) => {
    const p = detectPlatformFromUrl(item.asset_url);
    return p && MEDIA_TYPES.has(p);
  }), [rawMedia]);

  const showFilters = hasClips && hasMedia;

  // Handle community submit
  const handleSubmitHighlight = useCallback(async () => {
    if (!submitUrl.trim()) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v2/crowdsource-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          petitionId: `podcast-${podcastId}`,
          petitionTitle: podcastName,
          link: submitUrl.trim(),
          message: submitMessage.trim() || undefined,
          submitterName: userInfo?.first_name
            ? `${userInfo.first_name} ${userInfo.last_name || ""}`.trim()
            : userInfo?.email || "Anonymous",
          submitterEmail: userInfo?.email || "",
          userId: userInfo?.id,
        }),
      });

      if (!res.ok) throw new Error("Failed to submit");

      toast({
        title: "Highlight submitted!",
        description: "Your submission will be reviewed by the team.",
      });
      setSubmitUrl("");
      setSubmitMessage("");
      setShowSubmitModal(false);
    } catch {
      toast({
        title: "Error",
        description: "Failed to submit highlight. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [submitUrl, submitMessage, podcastId, podcastName, userInfo]);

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
    return (
      <section className="space-y-8">
        <div className="flex items-start justify-between p-6 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg bg-gray-50 dark:bg-gray-900/50">
          <div>
            <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white">
              Community Highlights
            </h2>
            <p className="font-dm-sans mt-1 text-gray-500 dark:text-gray-400">
              No highlights yet. Add clips, tweets, or other embeds to showcase community voices.
            </p>
          </div>
          <Button
            onClick={() => setShowManager(true)}
            className="flex-shrink-0"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Media
          </Button>
        </div>

        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={(open) => {
            setShowManager(open);
            if (!open) mutateMedia();
          }}
          podcast={{ id: podcastId, name: podcastName, slug: podcastSlug }}
        />
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {/* Section header */}
      <div>
        <div className="flex items-start justify-between gap-4">
          <button
            onClick={() => setIsSectionOpen(!isSectionOpen)}
            className="flex items-start gap-2.5 sm:gap-3 group text-left min-w-0"
          >
            <ChevronRight className={`w-5 h-5 text-gray-400 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 mt-1.5 sm:mt-2 ${isSectionOpen ? "rotate-90" : ""}`} />
            <div className="min-w-0">
              <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors leading-tight">
                Community Highlights
              </h2>
              {isSectionOpen && (
                <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400 mt-1.5 leading-relaxed">
                  Clips and posts from the community
                </p>
              )}
            </div>
          </button>

          {/* CTA — visible on sm+ inline */}
          {isSectionOpen && (
            <div className="items-center gap-2 flex-shrink-0 hidden sm:flex">
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowManager(true)}
                >
                  <Pencil className="w-4 h-4" />
                </Button>
              )}
              <button
                onClick={handleSubmitClick}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
              >
                Submit Media
              </button>
            </div>
          )}
        </div>

        {/* CTA — below title on mobile */}
        {isSectionOpen && (
          <div className="mt-4 pl-[30px] sm:hidden flex items-center gap-2">
            {isAdmin && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowManager(true)}
              >
                <Pencil className="w-4 h-4" />
              </Button>
            )}
            <button
              onClick={handleSubmitClick}
              className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
            >
              Submit Media
            </button>
          </div>
        )}
      </div>

      {/* Filter pills */}
      {isSectionOpen && showFilters && (
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg w-fit">
          {(["all", "clips", "media"] as HighlightFilter[]).map((filter) => (
            <button
              key={filter}
              onClick={() => setActiveFilter(filter)}
              className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                activeFilter === filter
                  ? "bg-white dark:bg-gray-950 text-gray-900 dark:text-white shadow-sm"
                  : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {filter === "all" ? "All" : filter === "clips" ? "Clips" : "Media"}
            </button>
          ))}
        </div>
      )}

      {/* Media grid with expansion */}
      {isSectionOpen && <div>
        <MediaGrid
          media={mediaForGrid}
          maxColumns={2}
          useMasonry={true}
          className="tweet-container"
          limitItems={isExpanded ? undefined : 4}
          showDiveDeeper={false}
        />

        {/* Expand/collapse button */}
        {mediaForGrid.length > 4 && (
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
                    Show {mediaForGrid.length - 4} more
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>}

      {/* Admin media manager modal */}
      {isAdmin && (
        <PodcastEmbeddedMediaManager
          open={showManager}
          onOpenChange={(open) => {
            setShowManager(open);
            if (!open) mutateMedia();
          }}
          podcast={{ id: podcastId, name: podcastName, slug: podcastSlug }}
        />
      )}

      {/* Community submit modal */}
      <Dialog open={showSubmitModal} onOpenChange={setShowSubmitModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit a Highlight</DialogTitle>
            <DialogDescription>
              Share a clip, tweet, or post related to the Dwarkesh Podcast. Submissions are reviewed before appearing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <label htmlFor="highlight-url" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Link
              </label>
              <input
                id="highlight-url"
                type="url"
                placeholder="https://x.com/... or YouTube link"
                value={submitUrl}
                onChange={(e) => setSubmitUrl(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="highlight-message" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Why is this great? <span className="text-gray-400 font-normal">(optional)</span>
              </label>
              <textarea
                id="highlight-message"
                placeholder="Tell us why this should be featured..."
                value={submitMessage}
                onChange={(e) => setSubmitMessage(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm resize-none"
              />
            </div>
            <Button
              onClick={handleSubmitHighlight}
              disabled={!submitUrl.trim() || isSubmitting}
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit for Review"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Auth dialog for unauthenticated users */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title="Sign in to submit a highlight"
        description="Join the community to submit clips and posts for the Dwarkesh Podcast."
      />
    </section>
  );
}
