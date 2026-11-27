"use client";

import React, { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "../auth/AuthenticationDialog";
import { extractMediaType } from "@/utils/utils";
import { getFEAccessToken } from "@/utils/auth";
import { ReloadIcon } from "@radix-ui/react-icons";

interface CrowdsourceMediaProps {
  petitionSlug: string;
  petitionTitle: string;
  petitionId?: string;
  className?: string;
  title?: string;
  description?: string;
  subtext?: string;
  onMediaSubmit?: () => void;
}

export interface CrowdsourceMediaHandle {
  openModal: () => void;
}

interface MediaSubmissionData {
  link: string;
  message: string;
  submitterName: string;
  submitterEmail: string;
}

export const CrowdsourceMedia = forwardRef<CrowdsourceMediaHandle, CrowdsourceMediaProps>(({
  petitionSlug,
  petitionTitle,
  petitionId,
  className = "",
  title,
  description,
  subtext,
  onMediaSubmit: refetchMedia
}: Readonly<CrowdsourceMediaProps>, ref) => {
  const { userSignedIn, userInfo } = useAuthState();
  const profileId = userInfo?.id;
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [savedScrollPosition, setSavedScrollPosition] = useState(0);
  const [formData, setFormData] = useState<MediaSubmissionData>({
    link: "",
    message: "",
    submitterName: "",
    submitterEmail: "",
  });

  // Watch for modal closing and ensure scroll position is restored
  useEffect(() => {
    if (!open && savedScrollPosition > 0) {
      const restoreScroll = () => {
        window.scrollTo({
          top: savedScrollPosition,
          behavior: "instant"
        });
      };
      
      // Additional restoration attempts for X button clicks
      restoreScroll();
      requestAnimationFrame(restoreScroll);
      setTimeout(restoreScroll, 100);
    }
  }, [open, savedScrollPosition]);

  // Expose openModal method via ref
  useImperativeHandle(ref, () => ({
    openModal: () => {
      // Save current scroll position before opening modal
      setSavedScrollPosition(window.scrollY);
      setOpen(true);
    }
  }));

  // Handle modal close to prevent unwanted scrolling
  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen);
    
    // If closing the modal, restore the original scroll position
    if (!newOpen) {
      // Multiple attempts to ensure scroll position is restored
      const restoreScroll = () => {
        window.scrollTo({
          top: savedScrollPosition,
          behavior: "instant"
        });
      };
      
      // Immediate restore
      restoreScroll();
      
      // Backup restores with different timing
      requestAnimationFrame(restoreScroll);
      setTimeout(restoreScroll, 0);
      setTimeout(restoreScroll, 10);
      setTimeout(restoreScroll, 50);
    }
  };
  
  const handleSubmitForPetitionMedia = async (e: React.FormEvent) => {
    if (!formData.link.trim()) {
      toast({
        title: "Error",
        description: "Please provide a link to submit.",
        variant: "destructive",
      });
      return { success: false };
    }

    if (!formData.submitterName.trim() || !formData.submitterEmail.trim()) {
      toast({
        title: "Error",
        description: "Please provide your name and email.",
        variant: "destructive",
      });
      return { success: false };
    }

    const response = await fetch("/api/v2/crowdsource-media", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        petitionSlug,
        petitionTitle,
        petitionId,
        ...formData,
        ...(profileId ? { userId: profileId } : {}),
      }),
    });

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || result.error || "Failed to submit media");
    }

    return { success: true };
  };

  const handleSubmitForPodcastMoments = async (e: React.FormEvent) => {
    if (!userSignedIn || !userInfo) {
      setShowAuthDialog(true);
      return { success: false };
    }

    if (!formData.link.trim()) {
      toast({
        title: "Error",
        description: "Please provide a link to submit.",
        variant: "destructive",
      });
      return { success: false };
    }

    if (!formData.message.trim()) {
      toast({
        title: "Error",
        description: "Please provide a reason for your submission.",
        variant: "destructive",
      });
      return { success: false };
    }

    const accessToken = await getFEAccessToken();
    if (!accessToken) {
      toast({
        title: "Login required",
        description: "You must be logged in to submit a moment.",
        variant: "destructive",
      });
      return { success: false };
    }

    const response = await fetch(`/api/v2/podcasts/${petitionSlug}/moments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        asset_url: formData.link,
        why_submitted: formData.message,
      }),
    });

    const result = await response.json();

    if (!result.success) {
      throw new Error(result.message || result.error || "Failed to submit media");
    }

    return { success: true };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const mediaType = extractMediaType(formData.link);
    if (!mediaType) {
      toast({
        title: "Unsupported Media",
        description: "Please provide a valid link.",
        variant: "destructive",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/v2/crowdsource-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          petitionId: petitionSlug,
          petitionTitle,
          ...(profileId ? { userId: profileId } : {}),
        }),
      });
      const result = await response.json();
      if (!result.success) throw new Error(result.message ?? result.error ?? "Failed to submit");
      toast({ title: "Success!", description: "Submission sent for review." });
      setFormData({ link: "", message: "", submitterName: "", submitterEmail: "" });
      setOpen(false);
      if (refetchMedia) refetchMedia();
    } catch (error) {
      toast({
        title: "Error",
        description: `Failed to submit: ${(error as Error).message}`,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInputChange = (field: keyof MediaSubmissionData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className={`hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors group ${className}`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="mr-2 "
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            <span className="whitespace-nowrap">Submit your favorite clip</span>
          </Button>
        </DialogTrigger>

        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{title ?? "Submit Media Link"}</DialogTitle>
            <DialogDescription>
              {description ?? "Share a relevant link (video, article, social media post, etc.) that supports this petition. Our team will review it for inclusion."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="link">Link URL *</Label>
              <Input
                id="link"
                type="url"
                placeholder="https://..."
                value={formData.link}
                onChange={(e) => handleInputChange("link", e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Why does this matter?</Label>
              <Textarea
                id="message"
                placeholder="In one or two lines, tell us why this clip hits home for you..."
                value={formData.message}
                onChange={(e) => handleInputChange("message", e.target.value)}
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="submitterName">Your Name *</Label>
                <Input
                  id="submitterName"
                  placeholder="We&apos;ll credit you"
                  value={formData.submitterName}
                  onChange={(e) => handleInputChange("submitterName", e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="submitterEmail">Your Email *</Label>
                <Input
                  id="submitterEmail"
                  type="email"
                  placeholder="To follow up — never shared"
                  value={formData.submitterEmail}
                  onChange={(e) => handleInputChange("submitterEmail", e.target.value)}
                  required
                />
              </div>
            </div>

            {subtext && (
              <div className="text-xs text-muted-foreground mt-4 pt-2 border-t border-border">
                {subtext}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-purple-600 hover:bg-purple-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <ReloadIcon className="h-4 w-4 mr-2 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Link"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={() => setShowAuthDialog(false)}
        allowEditEmail={true}
        title="Sign in to submit a moment"
        description="Please sign in or create an account to submit your favorite clip."
      />
    </>

  );
});

CrowdsourceMedia.displayName = "CrowdsourceMedia";
