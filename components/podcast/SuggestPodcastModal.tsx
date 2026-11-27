"use client";

import React, { useState } from "react";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, CheckCircle2, Mic } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

interface SuggestPodcastModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SuggestPodcastModal({ isOpen, onClose }: SuggestPodcastModalProps) {
  const [podcastName, setPodcastName] = useState("");
  const [podcastUrl, setPodcastUrl] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { userSignedIn, userInfo } = useAuthState();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!podcastName.trim()) {
      toast({
        title: "Missing podcast name",
        description: "Please enter the name of the podcast you'd like to suggest.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const pageUrl = typeof window !== "undefined" ? window.location.href : "";
      const userAgent = typeof window !== "undefined" ? window.navigator.userAgent : "";

      const userDetails = userSignedIn && userInfo ? {
        email: userInfo.email || "",
        firstName: userInfo.first_name || "",
        lastName: userInfo.last_name || "",
        userId: userInfo.id || ""
      } : null;

      const response = await fetch("/api/v2/podcast-suggestions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          podcastName,
          podcastUrl,
          reason,
          pageUrl,
          userAgent,
          userDetails
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to submit suggestion");
      }

      setIsSubmitted(true);

      toast({
        title: "Thanks for your suggestion!",
        description: "We'll review your podcast recommendation and add it if it meets our criteria.",
      });

      setTimeout(() => {
        setPodcastName("");
        setPodcastUrl("");
        setReason("");
        setIsSubmitted(false);
        onClose();
      }, 2000);
    } catch (error) {
      console.error("Failed to submit podcast suggestion:", error);
      toast({
        title: "Error",
        description: "Something went wrong while submitting your suggestion. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setPodcastName("");
    setPodcastUrl("");
    setReason("");
    setIsSubmitted(false);
    onClose();
  };

  return (
    <V3ResponsiveModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Suggest a Podcast"
      maxWidth="max-w-[425px]"
    >
      <div className="px-6 pb-6">
        {/* Icon */}
        <div className="mx-auto w-12 h-12 rounded-full bg-dld-violet/10 flex items-center justify-center mb-4">
          <Mic className="w-6 h-6 text-dld-violet" />
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
          Know a great podcast that should be on dLogos? Let us know!
        </p>

        {isSubmitted ? (
          <div className="flex flex-col items-center justify-center py-8">
            <CheckCircle2 className="w-16 h-16 text-green-500 mb-4" />
            <p className="text-lg font-medium text-center">Suggestion Received!</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-2">
              Thank you for helping us grow our podcast catalog.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="podcastName">Podcast Name *</Label>
              <Input
                id="podcastName"
                placeholder="e.g., The Tim Ferriss Show"
                value={podcastName}
                onChange={(e) => setPodcastName(e.target.value)}
                disabled={isSubmitting}
                className="bg-white dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 focus:ring-2 focus:ring-dld-violet/30"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="podcastUrl">Podcast URL (optional)</Label>
              <Input
                id="podcastUrl"
                placeholder="https://..."
                value={podcastUrl}
                onChange={(e) => setPodcastUrl(e.target.value)}
                disabled={isSubmitting}
                className="bg-white dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 focus:ring-2 focus:ring-dld-violet/30"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="reason">Why should we add this podcast? (optional)</Label>
              <Textarea
                id="reason"
                placeholder="Tell us why this podcast would be great for dLogos..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isSubmitting}
                rows={3}
                className="bg-white dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 focus:ring-2 focus:ring-dld-violet/30"
              />
            </div>

            <div className="flex gap-3 pt-4">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-dld-violet hover:bg-dld-violet/90 text-white"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Suggest Podcast"
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </V3ResponsiveModal>
  );
}
