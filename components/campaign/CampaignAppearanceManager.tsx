"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  Check,
  Pencil,
  Search,
  Clock,
  Podcast,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/use-toast";
import type { CampaignAppearance } from "@/interfaces/campaign";
import { useCampaignAppearances } from "@/hooks/useCampaignData";
import Image from "next/image";

interface PodcastSearchResult {
  id: string;
  name: string;
  slug: string;
  image_url?: string;
}

interface CampaignAppearanceManagerProps {
  isOpen: boolean;
  onClose: () => void;
  campaignSlug: string;
}

// Format timestamp seconds to MM:SS or HH:MM:SS
const formatTimestamp = (seconds: number): string => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

// Parse timestamp string to seconds
const parseTimestamp = (timestamp: string): number => {
  const parts = timestamp.split(":").map((p) => parseInt(p, 10) || 0);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
};

export function CampaignAppearanceManager({
  isOpen,
  onClose,
  campaignSlug,
}: CampaignAppearanceManagerProps) {
  // Get appearances data with mutate
  const { appearances, mutate } = useCampaignAppearances(campaignSlug);

  // UI state
  const [mode, setMode] = useState<"list" | "form">("list");
  const [editingAppearance, setEditingAppearance] = useState<CampaignAppearance | null>(null);

  // Form state
  const [selectedPodcast, setSelectedPodcast] = useState<PodcastSearchResult | null>(null);
  const [episodeName, setEpisodeName] = useState("");
  const [episodeAudioUrl, setEpisodeAudioUrl] = useState("");
  const [episodeImageUrl, setEpisodeImageUrl] = useState("");
  const [isFullEpisode, setIsFullEpisode] = useState(true);
  const [startTimestamp, setStartTimestamp] = useState("");
  const [endTimestamp, setEndTimestamp] = useState("");

  // Podcast search
  const [podcastSearch, setPodcastSearch] = useState("");
  const [podcastResults, setPodcastResults] = useState<PodcastSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Loading states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  // Reset form
  const resetForm = useCallback(() => {
    setSelectedPodcast(null);
    setEpisodeName("");
    setEpisodeAudioUrl("");
    setEpisodeImageUrl("");
    setIsFullEpisode(true);
    setStartTimestamp("");
    setEndTimestamp("");
    setPodcastSearch("");
    setPodcastResults([]);
    setEditingAppearance(null);
  }, []);

  // Populate form when editing
  useEffect(() => {
    if (editingAppearance) {
      setSelectedPodcast({
        id: editingAppearance.podcast_id,
        name: editingAppearance.podcast_name,
        slug: editingAppearance.podcast_slug,
        image_url: editingAppearance.podcast_image_url,
      });
      setEpisodeName(editingAppearance.episode_name || "");
      setEpisodeAudioUrl(editingAppearance.episode_audio_url || "");
      setEpisodeImageUrl(editingAppearance.episode_image_url || "");
      setIsFullEpisode(editingAppearance.is_full_episode);
      setStartTimestamp(
        editingAppearance.start_timestamp_seconds
          ? formatTimestamp(editingAppearance.start_timestamp_seconds)
          : ""
      );
      setEndTimestamp(
        editingAppearance.end_timestamp_seconds
          ? formatTimestamp(editingAppearance.end_timestamp_seconds)
          : ""
      );
      setMode("form");
    }
  }, [editingAppearance]);

  // Reset on close
  useEffect(() => {
    if (!isOpen) {
      resetForm();
      setMode("list");
    }
  }, [isOpen, resetForm]);

  // Search podcasts
  useEffect(() => {
    if (!podcastSearch.trim() || podcastSearch.length < 2) {
      setPodcastResults([]);
      return;
    }

    const searchPodcasts = async () => {
      setIsSearching(true);
      try {
        const response = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(podcastSearch)}&limit=5`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.data?.podcasts) {
            setPodcastResults(
              data.data.podcasts.map((p: { id: string; name: string; slug: string; image_url?: string }) => ({
                id: p.id,
                name: p.name,
                slug: p.slug,
                image_url: p.image_url,
              }))
            );
          }
        }
      } catch (error) {
        console.error("Error searching podcasts:", error);
      } finally {
        setIsSearching(false);
      }
    };

    const timeout = setTimeout(searchPodcasts, 300);
    return () => clearTimeout(timeout);
  }, [podcastSearch]);

  if (!isOpen) return null;

  const handleSelectPodcast = (podcast: PodcastSearchResult) => {
    setSelectedPodcast(podcast);
    setPodcastSearch("");
    setPodcastResults([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedPodcast) {
      toast({
        title: "Error",
        description: "Please select a podcast.",
        variant: "destructive",
      });
      return;
    }

    if (!episodeName.trim()) {
      toast({
        title: "Error",
        description: "Episode name is required.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const body = {
        podcast_id: selectedPodcast.id,
        episode_name: episodeName.trim(),
        episode_audio_url: episodeAudioUrl.trim() || null,
        episode_image_url: episodeImageUrl.trim() || null,
        is_full_episode: isFullEpisode,
        start_timestamp_seconds: !isFullEpisode && startTimestamp ? parseTimestamp(startTimestamp) : null,
        end_timestamp_seconds: !isFullEpisode && endTimestamp ? parseTimestamp(endTimestamp) : null,
      };

      let response;
      if (editingAppearance) {
        // Update
        response = await fetch(
          `/api/v2/campaigns/${campaignSlug}/appearances/${editingAppearance.id}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        );
      } else {
        // Create
        response = await fetch(`/api/v2/campaigns/${campaignSlug}/appearances`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      }

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || data.error || "Failed to save appearance");
      }

      toast({
        title: "Success",
        description: editingAppearance
          ? "Appearance updated successfully."
          : "Appearance added successfully.",
      });

      resetForm();
      setMode("list");
      mutate();
    } catch (error) {
      console.error("Error saving appearance:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to save appearance.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this appearance?")) return;

    setDeletingId(id);
    try {
      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/appearances/${id}`,
        { method: "DELETE" }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || data.error || "Failed to delete");
      }

      toast({
        title: "Success",
        description: "Appearance deleted.",
      });
      mutate();
    } catch (error) {
      console.error("Error deleting appearance:", error);
      toast({
        title: "Error",
        description: "Failed to delete appearance.",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index === 0 || reordering) return;

    setReordering(true);
    try {
      const newAppearances = [...appearances];
      const temp = newAppearances[index];
      newAppearances[index] = newAppearances[index - 1];
      newAppearances[index - 1] = temp;

      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/appearances/${appearances[0].id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appearances: newAppearances.map((a, i) => ({ id: a.id, display_order: i })),
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to reorder");
      }

      mutate();
    } catch (error) {
      console.error("Error reordering:", error);
      toast({
        title: "Error",
        description: "Failed to reorder appearances.",
        variant: "destructive",
      });
    } finally {
      setReordering(false);
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index === appearances.length - 1 || reordering) return;

    setReordering(true);
    try {
      const newAppearances = [...appearances];
      const temp = newAppearances[index];
      newAppearances[index] = newAppearances[index + 1];
      newAppearances[index + 1] = temp;

      const response = await fetch(
        `/api/v2/campaigns/${campaignSlug}/appearances/${appearances[0].id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appearances: newAppearances.map((a, i) => ({ id: a.id, display_order: i })),
          }),
        }
      );

      if (!response.ok) {
        throw new Error("Failed to reorder");
      }

      mutate();
    } catch (error) {
      console.error("Error reordering:", error);
      toast({
        title: "Error",
        description: "Failed to reorder appearances.",
        variant: "destructive",
      });
    } finally {
      setReordering(false);
    }
  };

  const handleStartEdit = (appearance: CampaignAppearance) => {
    setEditingAppearance(appearance);
  };

  const handleClose = () => {
    if (!isSubmitting) {
      resetForm();
      setMode("list");
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-lg mx-4 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
            {mode === "form"
              ? editingAppearance
                ? "Edit Appearance"
                : "Add Appearance"
              : "Manage Recent Coverage"}
          </h2>
          <button
            onClick={handleClose}
            disabled={isSubmitting}
            className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {mode === "form" ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Podcast Selection */}
              <div className="space-y-2">
                <Label>Podcast *</Label>
                {selectedPodcast ? (
                  <div className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl">
                    <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-gray-200 dark:bg-gray-700 flex-shrink-0">
                      {selectedPodcast.image_url ? (
                        <Image
                          src={selectedPodcast.image_url}
                          alt={selectedPodcast.name}
                          fill
                          className="object-cover"
                          sizes="40px"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Podcast className="w-5 h-5 text-gray-400" />
                        </div>
                      )}
                    </div>
                    <span className="flex-1 font-medium text-gray-900 dark:text-white truncate">
                      {selectedPodcast.name}
                    </span>
                    {!editingAppearance && (
                      <button
                        type="button"
                        onClick={() => setSelectedPodcast(null)}
                        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      type="text"
                      placeholder="Search podcasts..."
                      value={podcastSearch}
                      onChange={(e) => setPodcastSearch(e.target.value)}
                      className="pl-10"
                      disabled={isSubmitting}
                    />
                    {isSearching && (
                      <Loader2 className="absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 animate-spin text-gray-400" />
                    )}

                    {/* Search Results */}
                    {podcastResults.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-lg overflow-hidden">
                        {podcastResults.map((podcast) => (
                          <button
                            key={podcast.id}
                            type="button"
                            className="flex items-center gap-3 w-full p-3 hover:bg-gray-50 dark:hover:bg-gray-800 text-left transition-colors"
                            onClick={() => handleSelectPodcast(podcast)}
                          >
                            <div className="relative w-8 h-8 rounded-lg overflow-hidden bg-gray-200 dark:bg-gray-700 flex-shrink-0">
                              {podcast.image_url ? (
                                <Image
                                  src={podcast.image_url}
                                  alt={podcast.name}
                                  fill
                                  className="object-cover"
                                  sizes="32px"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <Podcast className="w-4 h-4 text-gray-400" />
                                </div>
                              )}
                            </div>
                            <span className="text-sm text-gray-900 dark:text-white truncate">
                              {podcast.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Episode Name */}
              <div className="space-y-2">
                <Label htmlFor="episode-name">Episode Name *</Label>
                <Input
                  id="episode-name"
                  type="text"
                  placeholder="Episode title"
                  value={episodeName}
                  onChange={(e) => setEpisodeName(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              {/* Episode Audio URL */}
              <div className="space-y-2">
                <Label htmlFor="episode-audio">Audio URL (optional)</Label>
                <Input
                  id="episode-audio"
                  type="url"
                  placeholder="https://example.com/episode.mp3"
                  value={episodeAudioUrl}
                  onChange={(e) => setEpisodeAudioUrl(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Episode Image URL */}
              <div className="space-y-2">
                <Label htmlFor="episode-image">Episode Image URL (optional)</Label>
                <Input
                  id="episode-image"
                  type="url"
                  placeholder="https://example.com/image.jpg"
                  value={episodeImageUrl}
                  onChange={(e) => setEpisodeImageUrl(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              {/* Full Episode Toggle */}
              <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-xl">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-gray-500" />
                  <Label htmlFor="full-episode" className="text-sm font-medium cursor-pointer">
                    Full Episode
                  </Label>
                </div>
                <Switch
                  id="full-episode"
                  checked={isFullEpisode}
                  onCheckedChange={setIsFullEpisode}
                  disabled={isSubmitting}
                />
              </div>

              {/* Timestamp Range (shown when not full episode) */}
              {!isFullEpisode && (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="start-timestamp">Start Time</Label>
                    <Input
                      id="start-timestamp"
                      type="text"
                      placeholder="MM:SS"
                      value={startTimestamp}
                      onChange={(e) => setStartTimestamp(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="end-timestamp">End Time (optional)</Label>
                    <Input
                      id="end-timestamp"
                      type="text"
                      placeholder="MM:SS"
                      value={endTimestamp}
                      onChange={(e) => setEndTimestamp(e.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              )}

              {/* Form Buttons */}
              <div className="flex gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    resetForm();
                    setMode("list");
                  }}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || !selectedPodcast || !episodeName.trim()}
                  className="flex-1 bg-orange-600 hover:bg-orange-700 text-white"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 mr-2" />
                      {editingAppearance ? "Update" : "Add"}
                    </>
                  )}
                </Button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Add button */}
              <Button
                onClick={() => {
                  resetForm();
                  setMode("form");
                }}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Appearance
              </Button>

              {/* Appearances list */}
              {appearances.length === 0 ? (
                <p className="text-center text-gray-500 dark:text-gray-400 py-8">
                  No appearances added yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {appearances.map((appearance, index) => (
                    <div
                      key={appearance.id}
                      className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-xl"
                    >
                      {/* Podcast Image */}
                      <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-gray-200 dark:bg-gray-700 flex-shrink-0">
                        {appearance.episode_image_url || appearance.podcast_image_url ? (
                          <Image
                            src={appearance.episode_image_url || appearance.podcast_image_url || ""}
                            alt={appearance.podcast_name}
                            fill
                            className="object-cover"
                            sizes="48px"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Podcast className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                          {appearance.podcast_name}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                          {appearance.episode_name || "Episode"}
                        </p>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 mt-1">
                          {appearance.is_full_episode
                            ? "Full Episode"
                            : `${formatTimestamp(appearance.start_timestamp_seconds || 0)}${appearance.end_timestamp_seconds ? ` - ${formatTimestamp(appearance.end_timestamp_seconds)}` : ""}`}
                        </span>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={() => handleMoveUp(index)}
                          disabled={index === 0 || reordering}
                          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Move up"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleMoveDown(index)}
                          disabled={index === appearances.length - 1 || reordering}
                          className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Move down"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleStartEdit(appearance)}
                          className="p-1.5 text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(appearance.id)}
                          disabled={deletingId === appearance.id}
                          className="p-1.5 text-gray-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50"
                          title="Delete"
                        >
                          {deletingId === appearance.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CampaignAppearanceManager;
