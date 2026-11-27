"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Loader2, X, Plus, ImageIcon, Mail, MessageSquare, Share2 } from "lucide-react";
import { toast } from "sonner";
import { getFEAccessToken } from "@/utils/auth";
import { PetitionEmailTemplatesManager } from "./PetitionEmailTemplatesManager";
import { CampaignMediaManager } from "@/components/campaign/CampaignMediaManager";
import type { CampaignMediaItem } from "@/interfaces/campaign";

interface ShareMessage {
  platform: "x" | "whatsapp" | "threads" | "sms";
  message: string;
}

interface Petition {
  id: string;
  slug: string;
  title: string;
  hook?: string;
  description?: string;
  hero_image_url?: string;
  hero_video_url?: string;
  gofundme_url?: string;
  gofundme_amount_raised?: number;
  gofundme_donor_count?: number;
  signature_goal?: number;
  video_goal?: number;
  status: "active" | "paused" | "completed" | "archived";
  topics?: string[];
  media?: unknown[];
  sources?: unknown[];
  // Sharing & SEO fields
  seo_image_url?: string;
  spread_headline?: string;
  spread_context?: string;
  spread_cta?: string;
  share_messages?: ShareMessage[];
  created_at?: string;
  updated_at?: string;
}

interface PetitionEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  petition?: Petition | null;
}

// Helper to generate slug from title
function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim();
}

export function PetitionEditor({
  isOpen,
  onClose,
  onSuccess,
  petition,
}: PetitionEditorProps) {
  const isEditing = !!petition;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState("basic");

  // Form state
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [hook, setHook] = useState("");
  const [description, setDescription] = useState("");
  const [heroImageUrl, setHeroImageUrl] = useState("");
  const [heroVideoUrl, setHeroVideoUrl] = useState("");
  const [gofundmeUrl, setGofundmeUrl] = useState("");
  const [signatureGoal, setSignatureGoal] = useState("");
  const [videoGoal, setVideoGoal] = useState("");
  const [status, setStatus] = useState<Petition["status"]>("active");
  const [topics, setTopics] = useState<string[]>([]);
  const [newTopic, setNewTopic] = useState("");

  // Embeds state
  const [mediaItems, setMediaItems] = useState<CampaignMediaItem[]>([]);
  const [showMediaManager, setShowMediaManager] = useState(false);

  // Sharing & SEO state
  const [seoImageUrl, setSeoImageUrl] = useState("");
  const [spreadHeadline, setSpreadHeadline] = useState("");
  const [spreadContext, setSpreadContext] = useState("");
  const [spreadCta, setSpreadCta] = useState("");
  const [shareMessageX, setShareMessageX] = useState("");
  const [shareMessageWhatsapp, setShareMessageWhatsapp] = useState("");
  const [shareMessageThreads, setShareMessageThreads] = useState("");
  const [shareMessageSms, setShareMessageSms] = useState("");

  // Helper to get share message for a platform
  const getShareMessage = (messages: ShareMessage[] | undefined, platform: string): string => {
    return messages?.find(m => m.platform === platform)?.message || "";
  };

  // Reset form when modal opens/closes or petition changes
  useEffect(() => {
    if (isOpen) {
      if (petition) {
        setTitle(petition.title);
        setSlug(petition.slug);
        setSlugManuallyEdited(true); // Don't auto-update slug when editing
        setHook(petition.hook || "");
        setDescription(petition.description || "");
        setHeroImageUrl(petition.hero_image_url || "");
        setHeroVideoUrl(petition.hero_video_url || "");
        setGofundmeUrl(petition.gofundme_url || "");
        setSignatureGoal(petition.signature_goal?.toString() || "");
        setVideoGoal(petition.video_goal?.toString() || "");
        setStatus(petition.status);
        setTopics(petition.topics || []);
        setMediaItems((petition.media as CampaignMediaItem[]) || []);
        // Sharing & SEO fields
        setSeoImageUrl(petition.seo_image_url || "");
        setSpreadHeadline(petition.spread_headline || "");
        setSpreadContext(petition.spread_context || "");
        setSpreadCta(petition.spread_cta || "");
        setShareMessageX(getShareMessage(petition.share_messages, "x"));
        setShareMessageWhatsapp(getShareMessage(petition.share_messages, "whatsapp"));
        setShareMessageThreads(getShareMessage(petition.share_messages, "threads"));
        setShareMessageSms(getShareMessage(petition.share_messages, "sms"));
      } else {
        // Reset for new petition
        setTitle("");
        setSlug("");
        setSlugManuallyEdited(false);
        setHook("");
        setDescription("");
        setHeroImageUrl("");
        setHeroVideoUrl("");
        setGofundmeUrl("");
        setSignatureGoal("");
        setVideoGoal("");
        setStatus("active");
        setTopics([]);
        setMediaItems([]);
        // Reset sharing & SEO fields
        setSeoImageUrl("");
        setSpreadHeadline("");
        setSpreadContext("");
        setSpreadCta("");
        setShareMessageX("");
        setShareMessageWhatsapp("");
        setShareMessageThreads("");
        setShareMessageSms("");
      }
      setActiveTab("basic");
    }
  }, [isOpen, petition]);

  // Auto-generate slug from title
  useEffect(() => {
    if (!slugManuallyEdited && title) {
      setSlug(generateSlug(title));
    }
  }, [title, slugManuallyEdited]);

  const handleSlugChange = (value: string) => {
    setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
    setSlugManuallyEdited(true);
  };

  const handleAddTopic = () => {
    const trimmedTopic = newTopic.trim();
    if (trimmedTopic && !topics.includes(trimmedTopic)) {
      setTopics([...topics, trimmedTopic]);
      setNewTopic("");
    }
  };

  const handleRemoveTopic = (topicToRemove: string) => {
    setTopics(topics.filter((t) => t !== topicToRemove));
  };

  const handleSubmit = async () => {
    // Validation
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!slug.trim()) {
      toast.error("Slug is required");
      return;
    }

    setIsSubmitting(true);

    try {
      const token = await getFEAccessToken();

      // Build share messages array (only include non-empty messages)
      const shareMessages: ShareMessage[] = [];
      if (shareMessageX.trim()) shareMessages.push({ platform: "x", message: shareMessageX.trim() });
      if (shareMessageWhatsapp.trim()) shareMessages.push({ platform: "whatsapp", message: shareMessageWhatsapp.trim() });
      if (shareMessageThreads.trim()) shareMessages.push({ platform: "threads", message: shareMessageThreads.trim() });
      if (shareMessageSms.trim()) shareMessages.push({ platform: "sms", message: shareMessageSms.trim() });

      const payload: Record<string, unknown> = {
        title: title.trim(),
        slug: slug.trim(),
        hook: hook.trim() || null,
        description: description.trim() || null,
        hero_image_url: heroImageUrl.trim() || null,
        hero_video_url: heroVideoUrl.trim() || null,
        gofundme_url: gofundmeUrl.trim() || null,
        signature_goal: signatureGoal ? parseInt(signatureGoal, 10) : null,
        video_goal: videoGoal ? parseInt(videoGoal, 10) : null,
        status,
        topics,
        // Sharing & SEO fields
        seo_image_url: seoImageUrl.trim() || null,
        spread_headline: spreadHeadline.trim() || null,
        spread_context: spreadContext.trim() || null,
        spread_cta: spreadCta.trim() || null,
        share_messages: shareMessages.length > 0 ? shareMessages : null,
      };

      const url = isEditing
        ? `/api/v2/admin/petitions/${petition.id}`
        : "/api/v2/admin/petitions";

      const res = await fetch(url, {
        method: isEditing ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to save petition");
      }

      toast.success(isEditing ? "Petition updated successfully" : "Petition created successfully");
      onSuccess();
    } catch (error) {
      console.error("Error saving petition:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save petition");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit Petition" : "Create New Petition"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the petition details below."
              : "Fill in the details to create a new petition."}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className={`grid w-full ${isEditing ? "grid-cols-6" : "grid-cols-3"}`}>
            <TabsTrigger value="basic">Basic Info</TabsTrigger>
            <TabsTrigger value="media">Media</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
            {isEditing && (
              <TabsTrigger value="sharing" className="gap-1">
                <Share2 className="w-3 h-3" />
                Sharing
              </TabsTrigger>
            )}
            {isEditing && (
              <TabsTrigger value="embeds" className="gap-1">
                <MessageSquare className="w-3 h-3" />
                Embeds
              </TabsTrigger>
            )}
            {isEditing && (
              <TabsTrigger value="emails" className="gap-1">
                <Mail className="w-3 h-3" />
                Emails
              </TabsTrigger>
            )}
          </TabsList>

          {/* Basic Info Tab */}
          <TabsContent value="basic" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="title">Title *</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Justice for..."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="slug">
                URL Slug *{" "}
                <span className="text-xs text-gray-500">(/petitions/{slug || "..."})</span>
              </Label>
              <Input
                id="slug"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder="justice-for-someone"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="hook">Hook (Short Tagline)</Label>
              <Textarea
                id="hook"
                value={hook}
                onChange={(e) => setHook(e.target.value)}
                placeholder="A compelling one-liner that explains what this petition is about..."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">
                Description (Why This Matters){" "}
                <span className="text-xs text-gray-500">HTML supported</span>
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detailed description of why this matters..."
                rows={6}
              />
            </div>

            <div className="space-y-2">
              <Label>Topics</Label>
              <div className="flex flex-wrap gap-2 mb-2">
                {topics.map((topic) => (
                  <Badge key={topic} variant="secondary" className="gap-1">
                    {topic}
                    <button
                      type="button"
                      onClick={() => handleRemoveTopic(topic)}
                      className="hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="Add a topic..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTopic();
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={handleAddTopic}>
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* Media Tab */}
          <TabsContent value="media" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="heroImageUrl">Hero Image URL</Label>
              <Input
                id="heroImageUrl"
                value={heroImageUrl}
                onChange={(e) => setHeroImageUrl(e.target.value)}
                placeholder="https://..."
              />
              {heroImageUrl && (
                <div className="mt-2 relative aspect-video w-full max-w-xs rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
                  <img
                    src={heroImageUrl}
                    alt="Hero preview"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="heroVideoUrl">Hero Video URL (optional)</Label>
              <Input
                id="heroVideoUrl"
                value={heroVideoUrl}
                onChange={(e) => setHeroVideoUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="gofundmeUrl">GoFundMe URL (optional)</Label>
              <Input
                id="gofundmeUrl"
                value={gofundmeUrl}
                onChange={(e) => setGofundmeUrl(e.target.value)}
                placeholder="https://www.gofundme.com/..."
              />
            </div>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as Petition["status"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="signatureGoal">Signature Goal</Label>
                <Input
                  id="signatureGoal"
                  type="number"
                  value={signatureGoal}
                  onChange={(e) => setSignatureGoal(e.target.value)}
                  placeholder="10000"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="videoGoal">Video Goal</Label>
                <Input
                  id="videoGoal"
                  type="number"
                  value={videoGoal}
                  onChange={(e) => setVideoGoal(e.target.value)}
                  placeholder="100"
                />
              </div>
            </div>
          </TabsContent>

          {/* Sharing Tab (only for existing petitions) */}
          {isEditing && petition && (
            <TabsContent value="sharing" className="space-y-6 mt-4">
              {/* SEO Image Section */}
              <div className="space-y-3">
                <div>
                  <Label htmlFor="seoImageUrl">SEO / Social Image</Label>
                  <p className="text-xs text-muted-foreground">
                    Used for og:image and Twitter cards. Falls back to Hero Image if not set.
                  </p>
                </div>
                <Input
                  id="seoImageUrl"
                  value={seoImageUrl}
                  onChange={(e) => setSeoImageUrl(e.target.value)}
                  placeholder="https://..."
                />
                {(seoImageUrl || heroImageUrl) && (
                  <div className="mt-2 relative aspect-video w-full max-w-xs rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
                    <img
                      src={seoImageUrl || heroImageUrl}
                      alt="SEO preview"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                    {!seoImageUrl && heroImageUrl && (
                      <span className="absolute bottom-1 left-1 text-[10px] bg-black/50 text-white px-1 rounded">
                        Using Hero Image
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Spread Modal Content Section */}
              <div className="space-y-3 pt-4 border-t">
                <div>
                  <h3 className="text-sm font-medium">Spread Modal Content</h3>
                  <p className="text-xs text-muted-foreground">
                    Customize the text shown in the &quot;Drive More Dialogue&quot; modal.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="spreadHeadline">Headline</Label>
                  <Input
                    id="spreadHeadline"
                    value={spreadHeadline}
                    onChange={(e) => setSpreadHeadline(e.target.value)}
                    placeholder="Vote for the shows and voices that should cover this."
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="spreadContext">Context</Label>
                  <Textarea
                    id="spreadContext"
                    value={spreadContext}
                    onChange={(e) => setSpreadContext(e.target.value)}
                    placeholder="What's the bigger picture? Why does this matter?"
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="spreadCta">Call to Action</Label>
                  <Input
                    id="spreadCta"
                    value={spreadCta}
                    onChange={(e) => setSpreadCta(e.target.value)}
                    placeholder="When they talk about it, we'll update you."
                  />
                </div>
              </div>

              {/* Share Messages Section */}
              <div className="space-y-3 pt-4 border-t">
                <div>
                  <h3 className="text-sm font-medium">Share Messages</h3>
                  <p className="text-xs text-muted-foreground">
                    Custom messages for each platform. Use <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{"{{url}}"}</code> and <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{"{{title}}"}</code> as placeholders.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="shareMessageX">X (Twitter)</Label>
                    <Textarea
                      id="shareMessageX"
                      value={shareMessageX}
                      onChange={(e) => setShareMessageX(e.target.value)}
                      placeholder={"I'm supporting {{title}}. Add your voice and help decide which podcasts and speakers should cover this.\n\n{{url}}\n\n@dlogosxyz"}
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="shareMessageWhatsapp">WhatsApp</Label>
                    <Textarea
                      id="shareMessageWhatsapp"
                      value={shareMessageWhatsapp}
                      onChange={(e) => setShareMessageWhatsapp(e.target.value)}
                      placeholder={"Check this out - {{title}}\n\nI signed to support this cause. You can vote for which podcasts and speakers should cover it.\n\n{{url}}"}
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="shareMessageThreads">Threads</Label>
                    <Textarea
                      id="shareMessageThreads"
                      value={shareMessageThreads}
                      onChange={(e) => setShareMessageThreads(e.target.value)}
                      placeholder={"{{title}} needs more attention.\n\nI'm voting for who should tell this story. Join in: {{url}}"}
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="shareMessageSms">SMS / Text</Label>
                    <Textarea
                      id="shareMessageSms"
                      value={shareMessageSms}
                      onChange={(e) => setShareMessageSms(e.target.value)}
                      placeholder={"{{title}} - I signed and voted. Add your voice: {{url}}"}
                      rows={2}
                    />
                  </div>
                </div>
              </div>
            </TabsContent>
          )}

          {/* Embeds Tab (only for existing petitions) */}
          {isEditing && petition && (
            <TabsContent value="embeds" className="mt-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium">What People Are Saying</h3>
                    <p className="text-xs text-muted-foreground">
                      Manage embedded tweets, videos, and other media shown on the petition page.
                    </p>
                  </div>
                  <Button onClick={() => setShowMediaManager(true)} size="sm">
                    <Plus className="w-4 h-4 mr-2" />
                    Manage Media
                  </Button>
                </div>

                {mediaItems.length === 0 ? (
                  <div className="text-center py-8 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-lg">
                    <MessageSquare className="w-8 h-8 mx-auto text-gray-400 mb-2" />
                    <p className="text-sm text-muted-foreground">No embedded media yet</p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => setShowMediaManager(true)}
                    >
                      Add First Media
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {mediaItems.length} media item{mediaItems.length !== 1 ? "s" : ""} configured
                    </p>
                    <div className="max-h-48 overflow-y-auto space-y-1">
                      {mediaItems.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className="flex items-center gap-2 p-2 text-sm bg-gray-50 dark:bg-gray-800 rounded"
                        >
                          <span className="text-xs text-gray-500">#{idx + 1}</span>
                          <span className="px-1.5 py-0.5 text-xs bg-gray-200 dark:bg-gray-700 rounded">
                            {item.type}
                          </span>
                          <span className="truncate flex-1 text-xs text-gray-600 dark:text-gray-400">
                            {item.title || item.url}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Media Manager Modal */}
                <CampaignMediaManager
                  open={showMediaManager}
                  onOpenChange={setShowMediaManager}
                  campaignSlug={petition.slug}
                  media={mediaItems}
                  onSuccess={() => {
                    // Refresh the petition data to get updated media
                    onSuccess();
                  }}
                />
              </div>
            </TabsContent>
          )}

          {/* Emails Tab (only for existing petitions) */}
          {isEditing && petition && (
            <TabsContent value="emails" className="mt-4">
              <PetitionEmailTemplatesManager
                campaignId={petition.id}
                campaignTitle={petition.title}
              />
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter className="mt-6">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {isEditing ? "Save Changes" : "Create Petition"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
