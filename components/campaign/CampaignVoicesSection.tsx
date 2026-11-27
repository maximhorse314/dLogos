"use client";

import React, { useState, useMemo, forwardRef, useCallback } from "react";
import { Input } from "@/components/ui/input";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/button";
import {
  Search,
  Users,
  Play,
  ChevronLeft,
  ChevronRight,
  Star,
  X,
  Trash2,
} from "lucide-react";
import { useCampaignSignatures, useCampaignVideos } from "@/hooks/useCampaignData";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAuthState } from "@/hooks/useAuthState";
import { frontendAuthService } from "@/services/frontendAuthService";
import type { CampaignSignature, CampaignVideo } from "@/interfaces/campaign";
import MuxPlayer from "@mux/mux-player-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type VoiceFilter = "featured" | "all" | "comments" | "videos";

interface VoiceItem {
  id: string;
  type: "video" | "comment" | "signature";
  displayName: string;
  content: string;
  createdAt: string;
  isFeatured: boolean;
  video?: CampaignVideo;
  signature?: CampaignSignature;
}

interface CampaignVoicesSectionProps {
  campaignSlug: string;
  className?: string;
}

export const CampaignVoicesSection = forwardRef<HTMLElement, CampaignVoicesSectionProps>(
  function CampaignVoicesSection({ campaignSlug, className = "" }, ref) {
    const [filter, setFilter] = useState<VoiceFilter>("featured");
    const [search, setSearch] = useState("");
    const [showSearch, setShowSearch] = useState(false);
    const [page, setPage] = useState(1);
    const [selectedVideo, setSelectedVideo] = useState<CampaignVideo | null>(null);
    const [featuringId, setFeaturingId] = useState<string | null>(null);
    const itemsPerPage = 10;

    // Admin check
    const { isAdmin } = useIsAdmin();

    // Get current user info for ownership check
    const { userInfo } = useAuthState();

    // Fetch all public signatures
    const { signatures, isLoading: signaturesLoading, mutate: mutateSignatures } = useCampaignSignatures(
      campaignSlug,
      { limit: 100, publicOnly: true }
    );

    // Fetch approved videos
    const { videos, isLoading: videosLoading, mutate: mutateVideos } = useCampaignVideos(campaignSlug, {
      limit: 50,
    });

    // State for delete operation
    const [deletingId, setDeletingId] = useState<string | null>(null);

    const isLoading = signaturesLoading || videosLoading;

    // Feature/unfeature handler
    const handleFeatureToggle = useCallback(async (signatureId: string) => {
      setFeaturingId(signatureId);
      try {
        // Get access token for authenticated request
        const { data } = await frontendAuthService.getSession();
        const accessToken = data?.session?.access_token;

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (accessToken) {
          headers["Authorization"] = `Bearer ${accessToken}`;
        }

        const response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/signatures/${signatureId}/feature`,
          {
            method: "POST",
            headers,
          }
        );

        if (response.ok) {
          mutateSignatures();
        } else {
          const errorData = await response.json();
          console.error("Feature toggle failed:", errorData.error || response.statusText);
        }
      } catch (error) {
        console.error("Error toggling feature:", error);
      } finally {
        setFeaturingId(null);
      }
    }, [campaignSlug, mutateSignatures]);

    // Get stored signature from localStorage for ownership check
    const storedSignature = useMemo(() => {
      if (typeof window === "undefined") return null;
      try {
        const stored = localStorage.getItem(`campaign_signature_${campaignSlug}`);
        return stored ? JSON.parse(stored) : null;
      } catch {
        return null;
      }
    }, [campaignSlug]);

    // Check if voice belongs to current user
    const isOwnContent = useCallback((voice: VoiceItem): boolean => {
      // Check via stored signature ID (from localStorage after signing)
      if (storedSignature?.id && voice.signature?.id === storedSignature.id) {
        return true;
      }
      // Check via email match (for logged in users)
      if (userInfo?.email && voice.signature?.email === userInfo.email) {
        return true;
      }
      // Check via signer_id match (for logged in users)
      if (userInfo?.id && voice.signature?.signer_id === userInfo.id) {
        return true;
      }
      return false;
    }, [storedSignature?.id, userInfo?.email, userInfo?.id]);

    // Delete handler
    const handleDelete = useCallback(async (voice: VoiceItem) => {
      const itemType = voice.type === "video" ? "video" : "comment";
      if (!window.confirm(`Are you sure you want to delete this ${itemType}? This action cannot be undone.`)) {
        return;
      }

      const targetId = voice.type === "video" ? voice.video?.id : voice.signature?.id;
      if (!targetId) return;

      setDeletingId(voice.id);
      try {
        const { data } = await frontendAuthService.getSession();
        const accessToken = data?.session?.access_token;

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (accessToken) {
          headers["Authorization"] = `Bearer ${accessToken}`;
        }

        let endpoint: string;
        if (voice.type === "video" && voice.video?.id) {
          // Delete video
          endpoint = `/api/v2/campaigns/${campaignSlug}/videos/${voice.video.id}`;
        } else if (voice.signature?.id) {
          // Delete comment (clears comment but keeps signature)
          endpoint = `/api/v2/campaigns/${campaignSlug}/signatures/${voice.signature.id}/comment`;
        } else {
          return;
        }

        const response = await fetch(endpoint, {
          method: "DELETE",
          headers,
        });

        if (response.ok) {
          // Refresh data
          mutateSignatures();
          mutateVideos();
        } else {
          const errorData = await response.json();
          console.error("Delete failed:", errorData.error || response.statusText);
          alert(errorData.message || errorData.error || "Failed to delete. Please try again.");
        }
      } catch (error) {
        console.error("Error deleting:", error);
        alert("Failed to delete. Please try again.");
      } finally {
        setDeletingId(null);
      }
    }, [campaignSlug, mutateSignatures, mutateVideos]);

    // Combine and filter voices
    const allVoices = useMemo(() => {
      const voices: VoiceItem[] = [];
      const signatureIdsWithVideos = new Set(videos.map((v) => v.signature_id));

      // Add videos (API already filters for ready + approved)
      videos.forEach((video) => {
        voices.push({
            id: video.id,
            type: "video",
            displayName: video.signature?.display_name || "Anonymous",
            content: "Video testimonial",
            createdAt: video.created_at,
            isFeatured: video.is_featured || video.signature?.is_featured || false,
            video,
            signature: video.signature,
        });
      });

      // Add all signatures (exclude signatures that have videos)
      signatures.forEach((sig) => {
        if (!signatureIdsWithVideos.has(sig.id)) {
          const hasComment = sig.comment && sig.comment.trim();
          voices.push({
            id: sig.id,
            type: hasComment ? "comment" : "signature",
            displayName: sig.display_name || "Anonymous",
            content: hasComment ? sig.comment! : "Signed the petition",
            createdAt: sig.created_at,
            isFeatured: sig.is_featured || false,
            signature: sig,
          });
        }
      });

      // Sort by date newest first
      return voices.sort((a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }, [signatures, videos]);

    // Apply filters
    const filteredVoices = useMemo(() => {
      return allVoices.filter((voice) => {
        // Filter by type
        if (filter === "featured" && !voice.isFeatured) return false;
        if (filter === "comments" && voice.type !== "comment") return false;
        if (filter === "videos" && voice.type !== "video") return false;

        // Filter by search
        if (
          search &&
          !voice.displayName.toLowerCase().includes(search.toLowerCase()) &&
          !voice.content.toLowerCase().includes(search.toLowerCase())
        ) {
          return false;
        }

        return true;
      });
    }, [allVoices, filter, search]);

    // Pagination
    const totalPages = Math.ceil(filteredVoices.length / itemsPerPage);
    const paginatedVoices = filteredVoices.slice(
      (page - 1) * itemsPerPage,
      page * itemsPerPage
    );

    // Format time ago
    const formatTimeAgo = (timestamp: string) => {
      const date = new Date(timestamp);
      const now = new Date();
      const diffInMs = now.getTime() - date.getTime();
      const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
      const diffInDays = Math.floor(diffInHours / 24);

      if (diffInHours < 1) return "Just now";
      if (diffInHours < 24) return `${diffInHours}h ago`;
      if (diffInDays < 7) return `${diffInDays}d ago`;
      return date.toLocaleDateString();
    };

    // Tab config
    const tabs: { key: VoiceFilter; label: string }[] = [
      { key: "featured", label: "Featured" },
      { key: "all", label: "All Signers" },
      { key: "comments", label: "Comments" },
      { key: "videos", label: "Videos" },
    ];

    return (
      <section
        id="voices"
        ref={ref}
        className={`pt-16 scroll-mt-24 ${className}`}
      >
        {/* Clean Header */}
        <h2 className="font-author text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mb-2">
          Supporters
        </h2>
        <p className="font-dm-sans text-gray-500 dark:text-gray-400 mb-8">
          {allVoices.length.toLocaleString()} people standing together
        </p>

        {/* Minimal Underline Tabs */}
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 mb-8">
          <div className="flex gap-8">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setFilter(tab.key);
                  setPage(1);
                }}
                className={`pb-4 text-sm font-medium transition-colors relative ${
                  filter === tab.key
                    ? "text-gray-900 dark:text-white"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                {tab.label}
                {filter === tab.key && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gray-900 dark:bg-white" />
                )}
              </button>
            ))}
          </div>

          {/* Search Toggle */}
          <button
            onClick={() => setShowSearch(!showSearch)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            {showSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>
        </div>

        {/* Expandable Search */}
        {showSearch && (
          <div className="mb-8">
            <Input
              placeholder="Search supporters..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="max-w-md h-12 rounded-xl border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50"
              autoFocus
            />
          </div>
        )}

        {/* Voices List */}
        <div className="space-y-1">
          {isLoading ? (
            <div className="py-16 text-center">
              <div className="flex items-center justify-center space-x-2">
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
              </div>
            </div>
          ) : paginatedVoices.length === 0 ? (
            <div className="py-16 text-center">
              <Users className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
              <p className="text-gray-500 dark:text-gray-400">
                {filter === "featured"
                  ? "No featured supporters yet"
                  : "No supporters found"}
              </p>
            </div>
          ) : (
            paginatedVoices.map((voice) => (
              <div
                key={voice.id}
                className="group flex items-start gap-4 py-5 border-b border-gray-100 dark:border-gray-800/50 last:border-0"
              >
                {/* Avatar */}
                <HexagonVoterAvatar
                  src={voice.signature?.signer?.image_url}
                  alt={voice.displayName}
                  initials={voice.displayName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .toUpperCase()
                    .slice(0, 2)}
                  size="md"
                />

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-1">
                    <span className="font-author font-semibold text-gray-900 dark:text-white">
                      {voice.displayName}
                    </span>
                    {voice.isFeatured && (
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    )}
                    <span className="font-dm-sans text-sm text-gray-400 dark:text-gray-500">
                      {formatTimeAgo(voice.createdAt)}
                    </span>
                  </div>

                  {voice.type === "comment" ? (
                    <p className="font-dm-sans text-gray-600 dark:text-gray-300 leading-relaxed">
                      &ldquo;{voice.content}&rdquo;
                    </p>
                  ) : voice.type === "video" && voice.video?.mux_playback_id ? (
                    <div className="mt-2 rounded-lg overflow-hidden max-w-md">
                      <MuxPlayer
                        playbackId={voice.video.mux_playback_id}
                        streamType="on-demand"
                        style={{ aspectRatio: "16/9", maxHeight: "240px" }}
                        thumbnailTime={0}
                      />
                    </div>
                  ) : (
                    <p className="font-dm-sans text-gray-500 dark:text-gray-400 text-sm">
                      Signed the petition
                    </p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-1">
                  {/* Delete Button - Only show for own content (video or comment) */}
                  {isOwnContent(voice) && (voice.type === "video" || voice.type === "comment") && (
                    <button
                      onClick={() => handleDelete(voice)}
                      disabled={deletingId === voice.id}
                      className="opacity-0 group-hover:opacity-100 p-2 rounded-lg transition-all text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                      title={`Delete your ${voice.type}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  {/* Admin Feature Button */}
                  {isAdmin && voice.signature && (
                    <button
                      onClick={() => handleFeatureToggle(voice.signature!.id)}
                      disabled={featuringId === voice.signature.id}
                      className={`opacity-0 group-hover:opacity-100 p-2 rounded-lg transition-all ${
                        voice.isFeatured
                          ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                          : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                      }`}
                      title={voice.isFeatured ? "Remove from featured" : "Feature this"}
                    >
                      <Star className={`w-4 h-4 ${voice.isFeatured ? "fill-current" : ""}`} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 mt-8 pt-8 border-t border-gray-100 dark:border-gray-800">
            <Button
              variant="outline"
              size="default"
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                document.getElementById("voices")?.scrollIntoView({ behavior: "instant", block: "start" });
              }}
              disabled={page === 1}
              className="min-w-[100px] border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4 mr-1" />
              Previous
            </Button>
            <span className="font-dm-sans text-sm font-medium text-gray-700 dark:text-gray-300 min-w-[60px] text-center">
              {page} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="default"
              onClick={() => {
                setPage((p) => Math.min(totalPages, p + 1));
                document.getElementById("voices")?.scrollIntoView({ behavior: "instant", block: "start" });
              }}
              disabled={page === totalPages}
              className="min-w-[100px] border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        )}

        {/* Video Player Dialog */}
        <Dialog open={!!selectedVideo} onOpenChange={() => setSelectedVideo(null)}>
          <DialogContent className="sm:max-w-2xl p-0 overflow-hidden">
            <DialogHeader className="p-4 pb-0">
              <DialogTitle>
                {selectedVideo?.signature?.display_name || "Supporter"}&apos;s Testimonial
              </DialogTitle>
            </DialogHeader>
            <div className="aspect-video bg-black">
              {selectedVideo?.mux_playback_id && (
                <MuxPlayer
                  playbackId={selectedVideo.mux_playback_id}
                  streamType="on-demand"
                  autoPlay
                  style={{ height: "100%", width: "100%" }}
                />
              )}
            </div>
          </DialogContent>
        </Dialog>
      </section>
    );
  }
);
