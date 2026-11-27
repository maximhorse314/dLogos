"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import {
  Loader2,
  Plus,
  ChevronUp,
  ChevronDown,
  Pencil,
  Trash2,
  X,
  Check,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { CampaignMediaItem } from "@/interfaces/campaign";
import { extractMediaType } from "@/utils/utils";

interface CampaignMediaManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignSlug: string;
  media: CampaignMediaItem[];
  onSuccess?: () => void;
}

// Platform type detection from URL
function detectPlatformFromUrl(url: string): CampaignMediaItem["type"] | null {
  const type = extractMediaType(url);
  if (type === "twitter") return "twitter";
  if (type === "youtube") return "youtube";
  if (type === "tiktok") return "tiktok";
  if (type === "instagram") return "instagram";

  // Additional checks for platforms not in extractMediaType
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes("reddit.com") || lowerUrl.includes("redd.it")) return "reddit";
  if (lowerUrl.includes("discord.com") || lowerUrl.includes("discord.gg")) return "discord";

  return null;
}

// Generate unique ID
function generateId(): string {
  return `media_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

// Platform labels for display
const platformLabels: Record<string, string> = {
  twitter: "X (Twitter)",
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  reddit: "Reddit",
  discord: "Discord",
};

export function CampaignMediaManager({
  open,
  onOpenChange,
  campaignSlug,
  media: initialMedia,
  onSuccess,
}: CampaignMediaManagerProps) {
  const [media, setMedia] = useState<CampaignMediaItem[]>(initialMedia);
  const [isSaving, setIsSaving] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editUrl, setEditUrl] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const { accessToken } = useAccessToken();

  // Sync with prop changes
  useEffect(() => {
    setMedia(initialMedia);
  }, [initialMedia]);

  // Add new media item
  const handleAdd = () => {
    if (!newUrl.trim()) {
      toast({
        title: "URL required",
        description: "Please enter a valid URL",
        variant: "destructive",
      });
      return;
    }

    const platform = detectPlatformFromUrl(newUrl);
    if (!platform) {
      toast({
        title: "Unsupported platform",
        description: "Please enter a URL from X, YouTube, TikTok, Instagram, Reddit, or Discord",
        variant: "destructive",
      });
      return;
    }

    const newItem: CampaignMediaItem = {
      id: generateId(),
      type: platform,
      url: newUrl.trim(),
      index: media.length,
      title: newTitle.trim() || undefined,
    };

    setMedia([...media, newItem]);
    setNewUrl("");
    setNewTitle("");
  };

  // Delete media item
  const handleDelete = (id: string) => {
    const updated = media
      .filter((item) => item.id !== id)
      .map((item, idx) => ({ ...item, index: idx }));
    setMedia(updated);
  };

  // Move item up/down
  const handleMove = (id: string, direction: "up" | "down") => {
    const currentIndex = media.findIndex((item) => item.id === id);
    if (currentIndex === -1) return;

    const newIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= media.length) return;

    const updated = [...media];
    [updated[currentIndex], updated[newIndex]] = [updated[newIndex], updated[currentIndex]];

    // Update indices
    const reindexed = updated.map((item, idx) => ({ ...item, index: idx }));
    setMedia(reindexed);
  };

  // Start editing
  const handleStartEdit = (item: CampaignMediaItem) => {
    setEditingId(item.id);
    setEditUrl(item.url);
    setEditTitle(item.title || "");
  };

  // Save edit
  const handleSaveEdit = () => {
    if (!editingId) return;

    const platform = detectPlatformFromUrl(editUrl);
    if (!platform) {
      toast({
        title: "Unsupported platform",
        description: "Please enter a URL from X, YouTube, TikTok, Instagram, Reddit, or Discord",
        variant: "destructive",
      });
      return;
    }

    setMedia(
      media.map((item) =>
        item.id === editingId
          ? { ...item, url: editUrl.trim(), type: platform, title: editTitle.trim() || undefined }
          : item
      )
    );
    setEditingId(null);
    setEditUrl("");
    setEditTitle("");
  };

  // Cancel edit
  const handleCancelEdit = () => {
    setEditingId(null);
    setEditUrl("");
    setEditTitle("");
  };

  // Save all changes to API
  const handleSave = async () => {
    setIsSaving(true);
    try {
      const response = await fetch(`/api/v2/campaigns/${campaignSlug}/metadata`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ media }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.message || data.error || "Failed to save");
      }

      toast({
        title: "Saved",
        description: "Campaign media updated successfully",
      });

      onSuccess?.();
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to save media:", error);
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Please try again",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Manage Campaign Media</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6 py-4">
          {/* Add new media */}
          <div className="space-y-3 p-4 border rounded-lg bg-gray-50 dark:bg-gray-900">
            <Label className="text-sm font-medium">Add New Media</Label>
            <div className="space-y-2">
              <Input
                placeholder="Paste URL (X, YouTube, TikTok, Instagram, Reddit, Discord)"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              />
              <Input
                placeholder="Title (optional)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              />
              <Button onClick={handleAdd} size="sm" className="w-full">
                <Plus className="w-4 h-4 mr-2" />
                Add Media
              </Button>
            </div>
          </div>

          {/* Media list */}
          <div className="space-y-2">
            <Label className="text-sm font-medium">
              Media Items ({media.length})
            </Label>

            {media.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">
                No media items yet. Add some above.
              </p>
            ) : (
              <div className="space-y-2">
                {media.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 p-3 border rounded-lg bg-white dark:bg-gray-950 group"
                  >
                    {editingId === item.id ? (
                      // Editing mode
                      <div className="flex-1 space-y-2">
                        <Input
                          value={editUrl}
                          onChange={(e) => setEditUrl(e.target.value)}
                          placeholder="URL"
                        />
                        <Input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Title (optional)"
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={handleSaveEdit}>
                            <Check className="w-4 h-4 mr-1" />
                            Save
                          </Button>
                          <Button size="sm" variant="outline" onClick={handleCancelEdit}>
                            <X className="w-4 h-4 mr-1" />
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      // Display mode
                      <>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-xs">
                              #{idx + 1}
                            </Badge>
                            <Badge variant="secondary" className="text-xs">
                              {platformLabels[item.type] || item.type}
                            </Badge>
                            {item.title && (
                              <span className="text-sm font-medium truncate">
                                {item.title}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 truncate mt-1">
                            {item.url}
                          </p>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleMove(item.id, "up")}
                            disabled={idx === 0}
                            className="h-8 w-8 p-0"
                          >
                            <ChevronUp className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleMove(item.id, "down")}
                            disabled={idx === media.length - 1}
                            className="h-8 w-8 p-0"
                          >
                            <ChevronDown className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleStartEdit(item)}
                            className="h-8 w-8 p-0"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(item.id)}
                            className="h-8 w-8 p-0 text-red-500 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 pt-4 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Save Changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
