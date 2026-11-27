"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Plus, X, Image as ImageIcon, CheckCircle, XCircle, Clock, Link2, Podcast, User, FileVideo, Info, ChevronUp, ChevronDown, Pencil, Trash2, ListOrdered } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatTwitterHandle } from "@/utils/utils";
import useSWR, { useSWRConfig } from "swr";
import useSWRMutation from "swr/mutation";
import { useAccessToken } from "@/hooks/useAccessToken";
import { PodcastEmbeddedMedia, PodcastBase } from "@/interfaces/podcast";
import { UserIdentity } from "@/interfaces/petition";
import { PodcastSearchCombobox } from "@/components/ui/molecules/PodcastSearchCombobox";
import { SpeakerSearchCombobox } from "@/components/ui/molecules/SpeakerSearchCombobox";
import { OrderInput } from "./OrderInput";

interface PodcastEmbeddedMediaManagerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: "add" | "manage";
  // Optional pre-populated context
  podcast?: Pick<PodcastBase, "id" | "name" | "slug">;
  speaker?: Pick<UserIdentity, "first_name" | "last_name"> & {
    x_handle: string; // Required, not optional
  };
  assetType?: "media" | "link"; // Asset type - defaults to "media"
}

type LocationType = "podcast_page" | "speaker_page" | "nomination_page";

// Extract status type from PodcastEmbeddedMedia
type EmbeddedMediaStatus = PodcastEmbeddedMedia["status"];
type EmbeddedMediaUpdateStatus = Exclude<EmbeddedMediaStatus, "pending">;

// Types for media operations using existing PodcastEmbeddedMedia type
type CreateMediaData = Pick<PodcastEmbeddedMedia, "asset_url" | "show_on_podcast" | "show_on_speaker" | "show_on_nomination"> & {
  description?: string | null;
  order?: number;
};

type UpdateMediaData = Partial<Pick<PodcastEmbeddedMedia, "asset_url" | "description" | "order" | "show_on_podcast" | "show_on_speaker" | "show_on_nomination" | "status">>;

interface EmbeddedMediaItemProps {
  item: PodcastEmbeddedMedia;
  isProcessing: boolean;
  onMoveOrder: (itemId: string, direction: "up" | "down") => void;
  onSetOrder: (itemId: string, order: number) => void;
  onEdit: (item: PodcastEmbeddedMedia) => void;
  onUpdateStatus: (itemId: string, status: EmbeddedMediaUpdateStatus) => void;
  onDelete: (itemId: string) => void;
}

export const EmbeddedMediaItem: React.FC<EmbeddedMediaItemProps> = ({
  item,
  isProcessing,
  onMoveOrder,
  onSetOrder,
  onEdit,
  onUpdateStatus,
  onDelete,
}) => {
  return (
    <div className="flex items-center justify-between p-3 border rounded-md bg-background hover:bg-accent/50 transition-colors group">
      <div className="flex-1 min-w-0 space-y-2">
        {/* First row: Order, URL, and Rejected status */}
        <div className="flex items-center gap-2">
          <OrderInput
            value={item.order}
            disabled={isProcessing}
            onCommit={(order) => onSetOrder(item.id, order)}
          />
          <Link
            href={item.asset_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline break-all min-w-0 truncate font-medium"
            title={item.asset_url}
          >
            {item.asset_url}
          </Link>
          {item.status === "rejected" && (
            <Badge
              variant="destructive"
              className="text-xs flex-shrink-0"
            >
              {item.status}
            </Badge>
          )}
        </div>
        
        {/* Second row: Displayed on */}
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-xs text-muted-foreground">Displayed on:</span>
          {item.show_on_podcast && (
            <Badge variant="outline" className="text-xs">Podcast</Badge>
          )}
          {item.show_on_speaker && (
            <Badge variant="outline" className="text-xs">Speaker</Badge>
          )}
          {item.show_on_nomination && (
            <Badge variant="outline" className="text-xs">Nomination</Badge>
          )}
          {!item.show_on_podcast && !item.show_on_speaker && !item.show_on_nomination && (
            <Badge variant="outline" className="text-xs text-muted-foreground">None</Badge>
          )}
        </div>
        
        {/* Third row: Description */}
        {item.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">
            {item.description}
          </p>
        )}
      </div>
      
      {/* Action buttons - grouped together and vertically centered */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2 flex-shrink-0">
        {/* Order controls */}
        <div className="flex flex-col gap-0.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onMoveOrder(item.id, "up")}
            disabled={isProcessing}
            className="h-7 w-7 p-0"
            title="Move up"
          >
            <ChevronUp className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onMoveOrder(item.id, "down")}
            disabled={isProcessing}
            className="h-7 w-7 p-0"
            title="Move down"
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
        
        {/* Edit, Approve/Reject, Delete grouped together */}
        <div className="flex items-center gap-0.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onEdit(item)}
            disabled={isProcessing}
            className="h-7 w-7 p-0"
            title="Edit"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          {item.status === "rejected" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onUpdateStatus(item.id, "approved")}
              disabled={isProcessing}
              className="h-7 w-7 p-0"
              title="Approve"
            >
              <CheckCircle className="h-4 w-4" />
            </Button>
          )}
          {item.status !== "rejected" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onUpdateStatus(item.id, "rejected")}
              disabled={isProcessing}
              className="h-7 w-7 p-0"
              title="Reject"
            >
              <XCircle className="h-4 w-4" />
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onDelete(item.id)}
            disabled={isProcessing}
            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
            title="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export function PodcastEmbeddedMediaManager({ 
  open, 
  onOpenChange, 
  initialMode = "add",
  podcast: propPodcast,
  speaker: propSpeaker,
  assetType = "media",
}: PodcastEmbeddedMediaManagerProps) {
  const [activeTab, setActiveTab] = useState<"add" | "manage">(initialMode);
  const [assetTypeState, setAssetTypeState] = useState<"media" | "link">(assetType);
  const effectiveAssetType = assetTypeState;

  // Add New section state
  const [selectedLocations, setSelectedLocations] = useState<LocationType[]>([]);
  const [selectedPodcastId, setSelectedPodcastId] = useState<string>("");
  const [selectedXHandle, setSelectedXHandle] = useState<string>("");
  const [storedPodcastName, setStoredPodcastName] = useState<string>("");
  const [storedSpeakerName, setStoredSpeakerName] = useState<string>("");
  const [storedPodcastSlug, setStoredPodcastSlug] = useState<string>("");
  const [storedPodcastImageUrl, setStoredPodcastImageUrl] = useState<string>("");
  const [storedSpeakerImageUrl, setStoredSpeakerImageUrl] = useState<string>("");
  const [formData, setFormData] = useState({
    asset_url: "",
    description: "",
    order: 0,
  });

  const { accessToken } = useAccessToken();
  const { mutate: swrMutate } = useSWRConfig();
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastAddedMediaId, setLastAddedMediaId] = useState<string | null>(null);
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [lastAddedMediaData, setLastAddedMediaData] = useState<Pick<PodcastEmbeddedMedia, "asset_url" | "order" | "show_on_podcast" | "show_on_speaker" | "show_on_nomination"> & { description: string } | null>(null);

  const formattedHandle = useMemo(() => {
    if (!selectedXHandle) return null;
    return formatTwitterHandle(selectedXHandle);
  }, [selectedXHandle]);

  // Build the API URL — use props directly so SWR can fetch immediately on open
  // without waiting for the state-init useEffect to run.
  const resolvedPodcastId = propPodcast?.id || selectedPodcastId;
  const resolvedHandle = propSpeaker
    ? formatTwitterHandle(propSpeaker.x_handle)
    : formattedHandle;

  const apiUrl = useMemo(() => {
    if (!resolvedPodcastId && !resolvedHandle) return null;
    const params = new URLSearchParams();
    if (resolvedPodcastId) params.set("podcast_id", resolvedPodcastId);
    if (resolvedHandle) params.set("x_handle", resolvedHandle);
    params.set("status", "approved,pending,rejected");
    params.set("asset_type", effectiveAssetType);
    return `/api/v2/embedded-media?${params.toString()}`;
  }, [resolvedPodcastId, resolvedHandle, effectiveAssetType]);

  // Stable fetcher — GET is public, no auth needed
  const fetcher = useCallback(async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) {
      const result = await res.json().catch(() => ({}));
      throw new Error(result.message || result.error || "Failed to fetch media");
    }
    return res.json();
  }, []);

  // Broadcast revalidation to all hooks that watch embedded-media for this podcast
  const broadcastMutate = useCallback(() => {
    if (!resolvedPodcastId) return;
    swrMutate((key) => typeof key === "string" && key.includes("/api/v2/embedded-media") && key.includes(resolvedPodcastId));
  }, [resolvedPodcastId]);

  const { data, error, isLoading, mutate } = useSWR(
    open ? apiUrl : null,   // suspend fetching when modal is closed
    fetcher,
    {
      revalidateOnFocus: false,
      keepPreviousData: true, // don't blank out data during revalidation
    }
  );

  // Parallel query for the OTHER asset type so we always have both counts for the sub-tab strip.
  const otherAssetType: "media" | "link" = effectiveAssetType === "media" ? "link" : "media";

  const otherApiUrl = useMemo(() => {
    if (!resolvedPodcastId && !resolvedHandle) return null;
    const params = new URLSearchParams();
    if (resolvedPodcastId) params.set("podcast_id", resolvedPodcastId);
    if (resolvedHandle) params.set("x_handle", resolvedHandle);
    params.set("status", "approved,pending,rejected");
    params.set("asset_type", otherAssetType);
    return `/api/v2/embedded-media?${params.toString()}`;
  }, [resolvedPodcastId, resolvedHandle, otherAssetType]);

  const { data: otherData } = useSWR(
    open ? otherApiUrl : null,
    fetcher,
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  );
  const otherCount = ((otherData?.data as PodcastEmbeddedMedia[] | undefined) ?? []).length;

  const createMediaAction = async (
    url: string,
    { arg }: { arg: { data: any; accessToken: string } }
  ) => {
    const { accessToken, data } = arg;
    // Always use the base endpoint, data contains all needed params
    const response = await fetch("/api/v2/embedded-media", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const result = await response.json();
      const errorMsg = result.message || result.error || "Failed to create media";
      throw new Error(errorMsg);
    }
    return await response.json();
  };

  const { trigger: createMediaTrigger } = useSWRMutation(
    apiUrl || "/api/v2/embedded-media",
    createMediaAction,
    {
      populateCache: false,
      revalidate: false,
    }
  );

  const media = (data?.data as PodcastEmbeddedMedia[]) || [];
  // isLoading: true when first fetching (no data yet). keepPreviousData means
  // subsequent revalidations don't re-trigger the spinner.
  const loadingMedia = isLoading;

  // Counts for the Manage sub-tab strip — one comes from the active query, the other from the parallel query.
  const mediaCount = effectiveAssetType === "media" ? media.length : otherCount;
  const linkCount = effectiveAssetType === "link" ? media.length : otherCount;

  const nextOrder = useMemo(() => {
    if (media.length === 0) return 0;
    const maxOrder = Math.max(...media.map(m => m.order), -1);
    return maxOrder + 1;
  }, [media]);

  // Clear all form state
  const clearAllState = useCallback(() => {
    setActiveTab(initialMode);
    setSelectedLocations([]);
    setSelectedPodcastId("");
    setSelectedXHandle("");
    setStoredPodcastName("");
    setStoredSpeakerName("");
    setStoredPodcastSlug("");
    setStoredPodcastImageUrl("");
    setStoredSpeakerImageUrl("");
    setFormData({ asset_url: "", description: "", order: 0 });
    setLastAddedMediaId(null);
    setLastAddedMediaData(null);
  }, [initialMode]);

  // Reset form when dialog closes or mode changes
  useEffect(() => {
    if (!open) {
      clearAllState();
    } else {
      setActiveTab(initialMode);
    }
  }, [open, initialMode, clearAllState]);

  // Initialize with provided podcast/speaker context
  useEffect(() => {
    if (!open) return;
    
    // require at least one context to be provided
    if (!propPodcast && !propSpeaker) return;

    // Set podcast context if provided
    if (propPodcast) {
      setSelectedPodcastId(propPodcast.id);
      setStoredPodcastName(propPodcast.name);
      setStoredPodcastSlug(propPodcast.slug);
    }

    // Set speaker context if provided
    if (propSpeaker) {
      const formattedHandle = formatTwitterHandle(propSpeaker.x_handle);
      if (formattedHandle) {
        setSelectedXHandle(formattedHandle);
        const speakerName = propSpeaker.first_name && propSpeaker.last_name
          ? `${propSpeaker.first_name} ${propSpeaker.last_name}`
          : propSpeaker.first_name || formattedHandle;
        setStoredSpeakerName(speakerName);
      }
    }

    // Set location based on what was provided
    if (propPodcast && propSpeaker) {
      setSelectedLocations(["nomination_page"]);
      return;
    }

    if (propPodcast) {
      setSelectedLocations(["podcast_page"]);
      return;
    }

    if (propSpeaker) {
      setSelectedLocations(["speaker_page"]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, propPodcast?.id, propSpeaker?.x_handle]);

  // Initialize order when podcast/speaker is first selected and form is empty
  useEffect(() => {
    if ((selectedPodcastId || selectedXHandle) && !formData.asset_url && !formData.description) {
      setFormData(prev => ({
        ...prev,
        order: nextOrder,
      }));
    }
  }, [nextOrder, selectedPodcastId, selectedXHandle]);

  // Combobox selection handlers
  const selectedPodcastObj = useMemo(() => {
    if (!selectedPodcastId || !storedPodcastName) return null;
    return {
      id: selectedPodcastId,
      name: storedPodcastName,
      slug: storedPodcastSlug,
      image_url: storedPodcastImageUrl || undefined,
    };
  }, [selectedPodcastId, storedPodcastName, storedPodcastSlug, storedPodcastImageUrl]);

  const selectedSpeakerObj = useMemo(() => {
    if (!selectedXHandle) return null;
    return {
      x_handle: selectedXHandle,
      name: storedSpeakerName || selectedXHandle,
      image_url: storedSpeakerImageUrl || undefined,
    };
  }, [selectedXHandle, storedSpeakerName, storedSpeakerImageUrl]);

  const handlePodcastSelect = useCallback((podcast: { id: string; name: string; slug: string; image_url?: string }) => {
    setSelectedPodcastId(podcast.id);
    setStoredPodcastName(podcast.name);
    setStoredPodcastSlug(podcast.slug);
    setStoredPodcastImageUrl(podcast.image_url || "");
    // Auto-add podcast_page location if no locations selected yet
    if (selectedLocations.length === 0) {
      setSelectedLocations(["podcast_page"]);
    } else if (!selectedLocations.includes("podcast_page")) {
      setSelectedLocations(prev => [...prev, "podcast_page"]);
    }
  }, [selectedLocations]);

  const handleSpeakerSelect = useCallback((speaker: { x_handle: string; name: string; image_url?: string }) => {
    setSelectedXHandle(speaker.x_handle);
    setStoredSpeakerName(speaker.name);
    setStoredSpeakerImageUrl(speaker.image_url || "");
    // Auto-add speaker_page location if no locations selected yet
    if (selectedLocations.length === 0) {
      setSelectedLocations(["speaker_page"]);
    } else if (!selectedLocations.includes("speaker_page")) {
      setSelectedLocations(prev => [...prev, "speaker_page"]);
    }
  }, [selectedLocations]);

  const handlePodcastClear = useCallback(() => {
    setSelectedPodcastId("");
    setStoredPodcastName("");
    setStoredPodcastSlug("");
    setStoredPodcastImageUrl("");
  }, []);

  const handleSpeakerClear = useCallback(() => {
    setSelectedXHandle("");
    setStoredSpeakerName("");
    setStoredSpeakerImageUrl("");
  }, []);

  // Derived state for whether additional context is needed
  const needsPodcast = useMemo(() => {
    return (selectedLocations.includes("podcast_page") || selectedLocations.includes("nomination_page")) && !selectedPodcastId;
  }, [selectedLocations, selectedPodcastId]);

  const needsSpeaker = useMemo(() => {
    return (selectedLocations.includes("speaker_page") || selectedLocations.includes("nomination_page")) && !selectedXHandle;
  }, [selectedLocations, selectedXHandle]);

  const createMedia = async (mediaData: CreateMediaData) => {
    // Check if we have at least one required field (podcast_id or x_handle) based on selected locations
    if (!selectedPodcastId && !formattedHandle) {
      toast({
        title: "Error",
        description: "Either podcast URL or speaker handle is required. Please provide at least one.",
        variant: "destructive",
      });
      return;
    }

    if (selectedLocations.length === 0) {
      toast({
        title: "Error",
        description: "Please select at least one location where the media should appear",
        variant: "destructive",
      });
      return;
    }

    if (!accessToken) {
      toast({
        title: "Error",
        description: "Authentication required",
        variant: "destructive",
      });
      return;
    }

    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const result = await createMediaTrigger({
        data: {
          podcast_id: selectedPodcastId || null,
          x_handle: formattedHandle || null,
          asset_url: mediaData.asset_url,
          description: mediaData.description || null,
          order: mediaData.order || 0,
          show_on_podcast: mediaData.show_on_podcast,
          show_on_speaker: mediaData.show_on_speaker,
          show_on_nomination: mediaData.show_on_nomination,
          asset_type: effectiveAssetType,
        },
        accessToken,
      });

      if (result.success && result.data?.id) {
        // Store the added media info for potential update - keep form data so user can modify
        setLastAddedMediaId(result.data.id);
        setLastAddedMediaData({
          asset_url: mediaData.asset_url,
          description: mediaData.description || "",
          order: mediaData.order || 0,
          show_on_podcast: mediaData.show_on_podcast,
          show_on_speaker: mediaData.show_on_speaker,
          show_on_nomination: mediaData.show_on_nomination,
        });
        
        toast({
          title: "Success",
          description: "Media added successfully. Modify the fields above and click Update to change it, or clear to add another.",
        });
        // Keep form data populated so user can modify and update
        mutate();
        broadcastMutate();
      } else {
        const errorMsg = result.message || result.error || "Failed to add media";
        if (
          errorMsg.includes("already been added") ||
          errorMsg.includes("duplicate") ||
          errorMsg.includes("unique constraint")
        ) {
          throw new Error("This media asset has already been added");
        }
        throw new Error(errorMsg);
      }
    } catch (err) {
      console.error("Error creating media:", err);
      
      let errorMessage = "Failed to add media";
      if (err instanceof Error) {
        errorMessage = err.message;
        if (
          err.message.includes("already been added") ||
          err.message.includes("duplicate") ||
          err.message.includes("unique constraint") ||
          err.message.includes("23505")
        ) {
          errorMessage = "This media asset has already been added";
        }
      }
      
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const updateMedia = async (
    mediaId: string,
    updateData: UpdateMediaData
  ) => {
    if (!accessToken) {
      toast({
        title: "Error",
        description: "Authentication required",
        variant: "destructive",
      });
      return;
    }

    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const response = await fetch(`/api/v2/embedded-media/${mediaId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(updateData),
      });

      const result = await response.json();

      if (result.success) {
        toast({
          title: "Success",
          description: `Media ${updateData.status || "updated"} successfully`,
        });
        mutate();
        broadcastMutate();
      } else {
        throw new Error(result.message || result.error || "Failed to update media");
      }
    } catch (err) {
      console.error("Error updating media:", err);
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update media",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const deleteMedia = async (mediaId: string) => {
    if (!accessToken) {
      toast({
        title: "Error",
        description: "Authentication required",
        variant: "destructive",
      });
      return;
    }

    if (isProcessing) return;
    setIsProcessing(true);

    try {
      const response = await fetch(`/api/v2/embedded-media/${mediaId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const result = await response.json();

      if (result.success) {
        toast({
          title: "Success",
          description: "Media deleted successfully",
        });
        mutate();
        broadcastMutate();
      } else {
        throw new Error(result.message || result.error || "Failed to delete media");
      }
    } catch (err) {
      console.error("Error deleting media:", err);
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to delete media",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Check if form data has changed from last added media (for update mode)
  const isUpdateMode = useMemo(() => {
    // If editing a specific media item, we're in update mode
    if (editingMediaId) return true;
    
    if (!lastAddedMediaId || !lastAddedMediaData) return false;
    
    const currentData = {
      asset_url: formData.asset_url.trim(),
      description: formData.description.trim() || "",
      order: formData.order || 0,
      show_on_podcast: selectedLocations.includes("podcast_page"),
      show_on_speaker: selectedLocations.includes("speaker_page"),
      show_on_nomination: selectedLocations.includes("nomination_page"),
    };
    
    return (
      currentData.asset_url !== lastAddedMediaData.asset_url ||
      currentData.description !== lastAddedMediaData.description ||
      currentData.order !== lastAddedMediaData.order ||
      currentData.show_on_podcast !== lastAddedMediaData.show_on_podcast ||
      currentData.show_on_speaker !== lastAddedMediaData.show_on_speaker ||
      currentData.show_on_nomination !== lastAddedMediaData.show_on_nomination
    );
  }, [editingMediaId, lastAddedMediaId, lastAddedMediaData, formData, selectedLocations]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.asset_url.trim()) {
      toast({
        title: "Error",
        description: "Asset URL is required",
        variant: "destructive",
      });
      return;
    }

    // If in update mode and we have a media ID, update instead of create
    const mediaIdToUpdate = editingMediaId || lastAddedMediaId;
    if (isUpdateMode && mediaIdToUpdate) {
      await updateMedia(mediaIdToUpdate, {
        asset_url: formData.asset_url.trim(),
        description: formData.description.trim() || null,
        order: formData.order || 0,
        show_on_podcast: selectedLocations.includes("podcast_page"),
        show_on_speaker: selectedLocations.includes("speaker_page"),
        show_on_nomination: selectedLocations.includes("nomination_page"),
      });
      // Clear update mode after successful update
      setEditingMediaId(null);
      setLastAddedMediaId(null);
      setLastAddedMediaData(null);
      // Reset form for next add
      setFormData({ asset_url: "", description: "", order: nextOrder });
      setSelectedLocations([]);
      return;
    }

    await createMedia({
      asset_url: formData.asset_url.trim(),
      description: formData.description.trim() || null,
      order: formData.order || 0,
      show_on_podcast: selectedLocations.includes("podcast_page"),
      show_on_speaker: selectedLocations.includes("speaker_page"),
      show_on_nomination: selectedLocations.includes("nomination_page"),
    });
  };

  const handleUpdateStatus = async (mediaId: string, status: EmbeddedMediaUpdateStatus) => {
    await updateMedia(mediaId, { status });
  };

  const handleDelete = async (mediaId: string) => {
    await deleteMedia(mediaId);
  };

  // Sort by (order ASC, created_at ASC) — oldest first on ties.
  // This is the canonical ordering used for reorder operations so that
  // items with duplicate `order` values get a stable, predictable position.
  const sortByOrderThenCreated = useCallback((items: PodcastEmbeddedMedia[]) => {
    return [...items].sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    });
  }, []);

  const handleMoveOrder = async (itemId: string, direction: "up" | "down") => {
    if (!accessToken || isProcessing) return;

    const sortedMedia = sortByOrderThenCreated(media);
    const currentIndex = sortedMedia.findIndex((item) => item.id === itemId);
    if (currentIndex === -1) return;

    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= sortedMedia.length) return;

    const cur = sortedMedia[currentIndex];
    const tgt = sortedMedia[targetIndex];

    // Build minimal updates: swap order values when they differ, otherwise
    // bump the one that should come later by +1. Touch only those two rows.
    const updates: Array<{ id: string; order: number }> =
      cur.order !== tgt.order
        ? [
            { id: cur.id, order: tgt.order },
            { id: tgt.id, order: cur.order },
          ]
        : direction === "up"
          ? [{ id: tgt.id, order: tgt.order + 1 }]
          : [{ id: cur.id, order: cur.order + 1 }];

    setIsProcessing(true);
    try {
      await Promise.all(
        updates.map(({ id, order }) =>
          fetch(`/api/v2/embedded-media/${id}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ order }),
          }).then(async (res) => {
            if (!res.ok) {
              const result = await res.json().catch(() => ({}));
              throw new Error(result.message || result.error || "Failed to update order");
            }
          })
        )
      );
      mutate();
      broadcastMutate();
    } catch (err) {
      console.error("Error moving order:", err);
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to reorder media",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Set an explicit order for a single item (from the inline editable "#N" box).
  // Lets admins jump a row anywhere in the list without clicking the chevrons
  // repeatedly (BLD-2171). Duplicate orders are fine — sortByOrderThenCreated
  // breaks ties by created_at, and "Fix Order" can re-sequence afterwards.
  const handleSetOrder = async (itemId: string, newOrder: number) => {
    if (!accessToken || isProcessing) return;
    const item = media.find((m) => m.id === itemId);
    if (!item || item.order === newOrder) return;

    setIsProcessing(true);
    try {
      const res = await fetch(`/api/v2/embedded-media/${itemId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ order: newOrder }),
      });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        throw new Error(result.message || result.error || "Failed to update order");
      }
      mutate();
      broadcastMutate();
    } catch (err) {
      console.error("Error setting order:", err);
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update order",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Fix Order: sort the loaded items by created_at ASC and PUT updated orders
  // for any whose position changed. Uses the existing per-item PUT endpoint.
  const handleFixOrder = async () => {
    if (!accessToken || isProcessing || media.length === 0) return;

    const ordered = [...media].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const updates = ordered
      .map((item, idx) => ({ id: item.id, currentOrder: item.order, newOrder: idx }))
      .filter(({ currentOrder, newOrder }) => currentOrder !== newOrder);

    if (updates.length === 0) {
      toast({
        title: "Already in order",
        description: "All items already have sequential orders.",
      });
      return;
    }

    setIsProcessing(true);
    try {
      await Promise.all(
        updates.map(({ id, newOrder }) =>
          fetch(`/api/v2/embedded-media/${id}`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ order: newOrder }),
          }).then(async (res) => {
            if (!res.ok) {
              const result = await res.json().catch(() => ({}));
              throw new Error(result.message || result.error || "Failed to update order");
            }
          })
        )
      );
      toast({
        title: "Fixed",
        description: `Reordered ${updates.length} item${updates.length === 1 ? "" : "s"} by date created.`,
      });
      mutate();
      broadcastMutate();
    } catch (err) {
      console.error("Error fixing order:", err);
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to fix order",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Check if we have enough info based on selected locations
  const isLinkParsed = useMemo(() => {
    if (selectedLocations.includes("nomination_page")) {
      // Nomination requires both
      return Boolean(selectedPodcastId && selectedXHandle);
    } else if (selectedLocations.length === 1) {
      // Single location: only need that one
      if (selectedLocations.includes("podcast_page")) {
        return Boolean(selectedPodcastId);
      } else if (selectedLocations.includes("speaker_page")) {
        return Boolean(selectedXHandle);
      }
    } else {
      // Multiple locations (podcast + speaker): need both
      return Boolean(selectedPodcastId && selectedXHandle);
    }
    return false;
  }, [selectedLocations, selectedPodcastId, selectedXHandle]);

  // Use props directly so the manage pane renders immediately on open
  const hasContext = Boolean(resolvedPodcastId || resolvedHandle);

  // Handle dialog close - clear all state
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      clearAllState();
    }
    onOpenChange(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex flex-col max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[900px] gap-0 p-0 overflow-hidden">
        <DialogHeader className="flex-shrink-0 px-6 pt-6 pb-4 border-b">
          <DialogTitle className="text-xl font-bold">
            {activeTab === "add" ? "Add Embedded Media" : "Manage Embedded Media"}
          </DialogTitle>
          <DialogDescription>
            {activeTab === "add"
              ? "Add rich media content to podcast pages, speaker profiles, and nomination pages"
              : "View and manage existing embedded media"}
          </DialogDescription>
        </DialogHeader>

          <div className="flex-1 overflow-y-auto min-h-0 px-6 py-5 custom-scrollbar space-y-8">
          {activeTab === "add" && (
            <>
              {/* Step 1: Search for podcast and/or speaker */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <PodcastSearchCombobox
                  selectedPodcast={selectedPodcastObj}
                  onSelect={handlePodcastSelect}
                  onClear={handlePodcastClear}
                  disabled={!!propPodcast}
                />
                <SpeakerSearchCombobox
                  selectedSpeaker={selectedSpeakerObj}
                  onSelect={handleSpeakerSelect}
                  onClear={handleSpeakerClear}
                  disabled={!!propSpeaker}
                />
              </div>

              {/* Step 2: Show accordion and form after context is set */}
              {hasContext && (
                <>
                  {/* Existing Media Accordion - Collapsed by default */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-base font-semibold">Existing Media ({media.length})</Label>
                      {media.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleFixOrder}
                          disabled={isProcessing}
                          className="flex items-center gap-2"
                          title="Resequence orders 0..N by date created (oldest first)"
                        >
                          {isProcessing ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <ListOrdered className="h-4 w-4" />
                          )}
                          Fix Order
                        </Button>
                      )}
                    </div>
                    {media.length > 0 ? (
                      <Accordion type="single" collapsible className="border rounded-lg">
                        <AccordionItem value="existing-media" className="border-0">
                          <AccordionTrigger className="px-4 py-3 hover:no-underline">
                            <span className="text-sm font-medium">
                              View existing media
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="px-4 pb-4">
                            <div className="space-y-2 max-h-96 overflow-y-auto custom-scrollbar">
                              {sortByOrderThenCreated(media)
                                .map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex items-center justify-between p-3 border rounded-md bg-background hover:bg-accent/50 transition-colors group"
                                  >
                                    <div className="flex-1 min-w-0 space-y-2">
                                      {/* First row: Order, URL, and Rejected status */}
                                      <div className="flex items-center gap-2">
                                        <OrderInput
                                          value={item.order}
                                          disabled={isProcessing}
                                          onCommit={(order) => handleSetOrder(item.id, order)}
                                        />
                                        <Link
                                          href={item.asset_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-sm text-primary hover:underline break-all min-w-0 truncate font-medium"
                                          title={item.asset_url}
                                        >
                                          {item.asset_url}
                                        </Link>
                                        {item.status === "rejected" && (
                                          <Badge
                                            variant="destructive"
                                            className="text-xs flex-shrink-0"
                                          >
                                            {item.status}
                                          </Badge>
                                        )}
                                      </div>
                                      
                                      {/* Second row: Displayed on */}
                                      <div className="flex items-center gap-1 flex-wrap">
                                        <span className="text-xs text-muted-foreground">Displayed on:</span>
                                        {item.show_on_podcast && (
                                          <Badge variant="outline" className="text-xs">Podcast</Badge>
                                        )}
                                        {item.show_on_speaker && (
                                          <Badge variant="outline" className="text-xs">Speaker</Badge>
                                        )}
                                        {item.show_on_nomination && (
                                          <Badge variant="outline" className="text-xs">Nomination</Badge>
                                        )}
                                        {!item.show_on_podcast && !item.show_on_speaker && !item.show_on_nomination && (
                                          <Badge variant="outline" className="text-xs text-muted-foreground">None</Badge>
                                        )}
                                      </div>
                                      
                                      {/* Third row: Description */}
                                      {item.description && (
                                        <p className="text-xs text-muted-foreground line-clamp-2">
                                          {item.description}
                                        </p>
                                      )}
                                    </div>
                                    
                                    {/* Action buttons - grouped together and vertically centered */}
                                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity ml-2 flex-shrink-0">
                                      {/* Order controls */}
                                      <div className="flex flex-col gap-0.5">
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => handleMoveOrder(item.id, "up")}
                                          disabled={isProcessing}
                                          className="h-7 w-7 p-0"
                                          title="Move up"
                                        >
                                          <ChevronUp className="h-4 w-4" />
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => handleMoveOrder(item.id, "down")}
                                          disabled={isProcessing}
                                          className="h-7 w-7 p-0"
                                          title="Move down"
                                        >
                                          <ChevronDown className="h-4 w-4" />
                                        </Button>
                                      </div>
                                      
                                      {/* Edit, Reject, Delete grouped together */}
                                      <div className="flex items-center gap-0.5">
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            setEditingMediaId(item.id);
                                            setFormData({
                                              asset_url: item.asset_url,
                                              description: item.description || "",
                                              order: item.order,
                                            });
                                            setSelectedLocations([
                                              ...(item.show_on_podcast ? ["podcast_page" as LocationType] : []),
                                              ...(item.show_on_speaker ? ["speaker_page" as LocationType] : []),
                                              ...(item.show_on_nomination ? ["nomination_page" as LocationType] : []),
                                            ]);
                                            setLastAddedMediaId(null);
                                            setLastAddedMediaData(null);
                                          }}
                                          disabled={isProcessing}
                                          className="h-7 w-7 p-0"
                                          title="Edit"
                                        >
                                          <Pencil className="h-4 w-4" />
                                        </Button>
                                        {item.status === "rejected" && (
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => handleUpdateStatus(item.id, "approved")}
                                            disabled={isProcessing}
                                            className="h-7 w-7 p-0"
                                            title="Approve"
                                          >
                                            <CheckCircle className="h-4 w-4" />
                                          </Button>
                                        )}
                                        {item.status !== "rejected" && (
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => handleUpdateStatus(item.id, "rejected")}
                                            disabled={isProcessing}
                                            className="h-7 w-7 p-0"
                                            title="Reject"
                                          >
                                            <XCircle className="h-4 w-4" />
                                          </Button>
                                        )}
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => handleDelete(item.id)}
                                          disabled={isProcessing}
                                          className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                          title="Delete"
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    ) : (
                      <p className="text-sm text-muted-foreground py-2">No existing media found</p>
                    )}
                  </div>

                  {/* Add/Edit Media Form */}
                  <div className="space-y-1.5">
                    <Label className="text-base font-semibold">{editingMediaId ? "Edit Media" : "Add New Media"}</Label>
                    <div className="p-6 border-2 rounded-lg bg-card shadow-sm space-y-4">
                    
                    <form onSubmit={handleSubmit} className="space-y-4">
                      {!editingMediaId && (
                        <div className="space-y-1.5">
                          <Label className="text-sm font-medium">Type</Label>
                          <div className="inline-flex rounded-md border p-0.5 bg-muted">
                            <button
                              type="button"
                              onClick={() => setAssetTypeState("media")}
                              className={
                                "px-3 py-1 text-xs rounded-sm transition-colors " +
                                (effectiveAssetType === "media"
                                  ? "bg-background text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground")
                              }
                            >
                              Media
                            </button>
                            <button
                              type="button"
                              onClick={() => setAssetTypeState("link")}
                              className={
                                "px-3 py-1 text-xs rounded-sm transition-colors " +
                                (effectiveAssetType === "link"
                                  ? "bg-background text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground")
                              }
                            >
                              Link
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor="asset_url">
                          Media URL <span className="text-destructive">*</span>
                        </Label>
                        <Input
                          id="asset_url"
                          type="url"
                          value={formData.asset_url}
                          onChange={(e) =>
                            setFormData((prev) => ({ ...prev, asset_url: e.target.value }))
                          }
                          placeholder="https://www.youtube.com/watch?v=example123"
                          required
                          className="font-mono text-sm"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="description">Description (optional)</Label>
                        <Textarea
                          id="description"
                          value={formData.description}
                          onChange={(e) =>
                            setFormData((prev) => ({ ...prev, description: e.target.value }))
                          }
                          placeholder="Brief description..."
                          rows={3}
                          className="resize-none"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Where to Display</Label>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedLocations.includes("podcast_page")) {
                                setSelectedLocations(selectedLocations.filter(l => l !== "podcast_page"));
                              } else {
                                setSelectedLocations([...selectedLocations, "podcast_page"]);
                              }
                            }}
                            className={`p-3 border-2 rounded-lg transition-all text-left ${
                              selectedLocations.includes("podcast_page")
                                ? "border-primary bg-primary/10"
                                : "border-border hover:border-primary/50"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Podcast className={`h-5 w-5 ${
                                selectedLocations.includes("podcast_page")
                                  ? "text-primary"
                                  : "text-muted-foreground"
                              }`} />
                              <span className="font-medium">Podcast Page</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedLocations.includes("speaker_page")) {
                                setSelectedLocations(selectedLocations.filter(l => l !== "speaker_page"));
                              } else {
                                setSelectedLocations([...selectedLocations, "speaker_page"]);
                              }
                            }}
                            className={`p-3 border-2 rounded-lg transition-all text-left ${
                              selectedLocations.includes("speaker_page")
                                ? "border-primary bg-primary/10"
                                : "border-border hover:border-primary/50"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <User className={`h-5 w-5 ${
                                selectedLocations.includes("speaker_page")
                                  ? "text-primary"
                                  : "text-muted-foreground"
                              }`} />
                              <span className="font-medium">Speaker Page</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedLocations.includes("nomination_page")) {
                                setSelectedLocations(selectedLocations.filter(l => l !== "nomination_page"));
                              } else {
                                setSelectedLocations([...selectedLocations, "nomination_page"]);
                              }
                            }}
                            className={`p-3 border-2 rounded-lg transition-all text-left ${
                              selectedLocations.includes("nomination_page")
                                ? "border-primary bg-primary/10"
                                : "border-border hover:border-primary/50"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <FileVideo className={`h-5 w-5 ${
                                selectedLocations.includes("nomination_page")
                                  ? "text-primary"
                                  : "text-muted-foreground"
                              }`} />
                              <span className="font-medium">Nomination Page</span>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Additional context needed based on selected locations */}
                      {needsPodcast && (
                        <PodcastSearchCombobox
                          selectedPodcast={selectedPodcastObj}
                          onSelect={handlePodcastSelect}
                          onClear={handlePodcastClear}
                          placeholder="Search podcast (required for selected locations)..."
                        />
                      )}
                      {needsSpeaker && (
                        <SpeakerSearchCombobox
                          selectedSpeaker={selectedSpeakerObj}
                          onSelect={handleSpeakerSelect}
                          onClear={handleSpeakerClear}
                          placeholder="Search speaker (required for selected locations)..."
                        />
                      )}

                      {/* Display Order */}
                      <div className="space-y-2 pt-2">
                        <div className="flex items-center gap-2">
                          <Label htmlFor="order">Display Order</Label>
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="inline-flex items-center justify-center rounded-full hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
                              >
                                <Info className="h-4 w-4 text-muted-foreground" />
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-80" side="top">
                              <div className="space-y-2">
                                <p className="text-sm font-medium">Display Order</p>
                                <p className="text-sm text-muted-foreground">
                                  Order determines the display sequence of media items. Lower numbers appear first. Currently {media.length} item(s), next order would be {nextOrder}.
                                </p>
                              </div>
                            </PopoverContent>
                          </Popover>
                        </div>
                        <Input
                          id="order"
                          type="number"
                          min="0"
                          value={formData.order}
                          onChange={(e) =>
                            setFormData((prev) => ({ ...prev, order: parseInt(e.target.value) || 0 }))
                          }
                          placeholder="0"
                          className="w-32"
                        />
                      </div>


                      <div className="flex gap-2">
                        <Button
                          type="submit"
                          disabled={isProcessing || !formData.asset_url.trim() || !isLinkParsed}
                          className="flex-1"
                        >
                          {isProcessing ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              {isUpdateMode ? "Updating..." : "Adding..."}
                            </>
                          ) : (
                            <>
                              {isUpdateMode ? (
                                <>
                                  <CheckCircle className="mr-2 h-4 w-4" />
                                  Update Media
                                </>
                              ) : (
                                <>
                                  <Plus className="mr-2 h-4 w-4" />
                                  Add Media
                                </>
                              )}
                            </>
                          )}
                        </Button>
                      </div>
                    </form>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {activeTab === "manage" && (
            <div className="space-y-4">
              {/* Step 1: Search for podcast and/or speaker */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <PodcastSearchCombobox
                  selectedPodcast={selectedPodcastObj}
                  onSelect={handlePodcastSelect}
                  onClear={handlePodcastClear}
                  disabled={!!propPodcast}
                />
                <SpeakerSearchCombobox
                  selectedSpeaker={selectedSpeakerObj}
                  onSelect={handleSpeakerSelect}
                  onClear={handleSpeakerClear}
                  disabled={!!propSpeaker}
                />
              </div>

              {hasContext && (
                <>
                  {/* Media / Links sub-tab strip */}
                  <div className="flex gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setAssetTypeState("media")}
                      className={
                        "px-3 py-1.5 rounded-md text-sm font-medium transition-colors " +
                        (effectiveAssetType === "media"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground")
                      }
                    >
                      Media ({mediaCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAssetTypeState("link")}
                      className={
                        "px-3 py-1.5 rounded-md text-sm font-medium transition-colors " +
                        (effectiveAssetType === "link"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground")
                      }
                    >
                      Links ({linkCount})
                    </button>
                  </div>

                  {loadingMedia ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <Label className="text-base font-semibold">Existing Media ({media.length})</Label>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleFixOrder}
                            disabled={isProcessing || media.length === 0}
                            className="flex items-center gap-2"
                            title="Resequence orders 0..N by date created (oldest first)"
                          >
                            {isProcessing ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ListOrdered className="h-4 w-4" />
                            )}
                            Fix Order
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setActiveTab("add");
                              // Clear editing state when switching to add
                              setEditingMediaId(null);
                              setLastAddedMediaId(null);
                              setLastAddedMediaData(null);
                            }}
                            className="flex items-center gap-2"
                          >
                            <Plus className="h-4 w-4" />
                            Add Media
                          </Button>
                        </div>
                      </div>
                  {media.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-12">
                      No embeds found for this podcast and speaker combination.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {sortByOrderThenCreated(media)
                        .map((item) => (
                          <EmbeddedMediaItem
                            key={item.id}
                            item={item}
                            isProcessing={isProcessing}
                            onMoveOrder={handleMoveOrder}
                            onSetOrder={handleSetOrder}
                            onEdit={(item) => {
                              // Switch to add tab in edit mode
                              setActiveTab("add");
                              setEditingMediaId(item.id);
                              setFormData({
                                asset_url: item.asset_url,
                                description: item.description || "",
                                order: item.order,
                              });
                              setSelectedLocations([
                                ...(item.show_on_podcast ? ["podcast_page" as LocationType] : []),
                                ...(item.show_on_speaker ? ["speaker_page" as LocationType] : []),
                                ...(item.show_on_nomination ? ["nomination_page" as LocationType] : []),
                              ]);
                              setLastAddedMediaId(null);
                              setLastAddedMediaData(null);
                            }}
                            onUpdateStatus={handleUpdateStatus}
                            onDelete={handleDelete}
                          />
                        ))}
                    </div>
                  )}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex-shrink-0 flex-col gap-2 sm:flex-row px-6 py-4 border-t">
          <Button
            variant="outline"
            onClick={clearAllState}
            className="w-full sm:w-auto"
          >
            Reset
          </Button>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            className="w-full sm:w-auto"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
