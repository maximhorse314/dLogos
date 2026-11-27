"use client";

import React, { useState } from "react";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, CheckCircle2, UserPlus } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

interface SuggestSpeakerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SuggestSpeakerModal({ isOpen, onClose }: SuggestSpeakerModalProps) {
  const [speakerName, setSpeakerName] = useState("");
  const [xHandle, setXHandle] = useState("");
  const [instagramHandle, setInstagramHandle] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [linkedinHandle, setLinkedinHandle] = useState("");
  const [redditHandle, setRedditHandle] = useState("");
  const [youtubeHandle, setYoutubeHandle] = useState("");
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { userSignedIn, userInfo } = useAuthState();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!speakerName.trim()) {
      toast({
        title: "Missing speaker name",
        description: "Please enter the name of the speaker you'd like to suggest.",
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

      const response = await fetch("/api/v2/speaker-suggestions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          speakerName,
          xHandle,
          instagramHandle,
          tiktokHandle,
          linkedinHandle,
          redditHandle,
          youtubeHandle,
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
        description: "We'll review your speaker recommendation and add them to our database.",
      });

      setTimeout(() => {
        setSpeakerName("");
        setXHandle("");
        setInstagramHandle("");
        setTiktokHandle("");
        setLinkedinHandle("");
        setRedditHandle("");
        setYoutubeHandle("");
        setReason("");
        setIsSubmitted(false);
        onClose();
      }, 2000);
    } catch (error) {
      console.error("Failed to submit speaker suggestion:", error);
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
    setSpeakerName("");
    setXHandle("");
    setInstagramHandle("");
    setTiktokHandle("");
    setLinkedinHandle("");
    setRedditHandle("");
    setYoutubeHandle("");
    setReason("");
    setIsSubmitted(false);
    onClose();
  };

  const inputClass = "bg-white dark:bg-dld-white/[0.04] border-gray-200 dark:border-dld-white/10 focus:ring-2 focus:ring-dld-violet/30";

  return (
    <V3ResponsiveModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Add New Speaker"
      maxWidth="max-w-[550px]"
    >
      <div className="px-6 pb-6">
        {/* Icon */}
        <div className="mx-auto w-12 h-12 rounded-full bg-dld-violet/10 flex items-center justify-center mb-4">
          <UserPlus className="w-6 h-6 text-dld-violet" />
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
          Know someone who should be on podcasts? Add them to our list so you can nominate them as a guest.
        </p>

        {isSubmitted ? (
          <div className="flex flex-col items-center justify-center py-8">
            <CheckCircle2 className="w-16 h-16 text-green-500 mb-4" />
            <p className="text-lg font-medium text-center">Suggestion Received!</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 text-center mt-2">
              Thank you for helping us grow our speaker database.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="speakerName">Speaker Name *</Label>
              <Input
                id="speakerName"
                placeholder="e.g., Jordan Hall"
                value={speakerName}
                onChange={(e) => setSpeakerName(e.target.value)}
                disabled={isSubmitting}
                className={inputClass}
              />
            </div>

            {/* Social Media Handles Section */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">Social Media Handles (all optional)</Label>
              <p className="text-xs text-gray-500 dark:text-gray-400 -mt-1">
                Adding handles helps us verify and add them faster
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="xHandle" className="text-xs text-gray-500">X (Twitter)</Label>
                  <Input
                    id="xHandle"
                    placeholder="@username"
                    value={xHandle}
                    onChange={(e) => setXHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="instagramHandle" className="text-xs text-gray-500">Instagram</Label>
                  <Input
                    id="instagramHandle"
                    placeholder="@username"
                    value={instagramHandle}
                    onChange={(e) => setInstagramHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="tiktokHandle" className="text-xs text-gray-500">TikTok</Label>
                  <Input
                    id="tiktokHandle"
                    placeholder="@username"
                    value={tiktokHandle}
                    onChange={(e) => setTiktokHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="youtubeHandle" className="text-xs text-gray-500">YouTube</Label>
                  <Input
                    id="youtubeHandle"
                    placeholder="@channel"
                    value={youtubeHandle}
                    onChange={(e) => setYoutubeHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="linkedinHandle" className="text-xs text-gray-500">LinkedIn</Label>
                  <Input
                    id="linkedinHandle"
                    placeholder="username or URL"
                    value={linkedinHandle}
                    onChange={(e) => setLinkedinHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="redditHandle" className="text-xs text-gray-500">Reddit</Label>
                  <Input
                    id="redditHandle"
                    placeholder="u/username"
                    value={redditHandle}
                    onChange={(e) => setRedditHandle(e.target.value)}
                    disabled={isSubmitting}
                    className={`h-9 ${inputClass}`}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="reason">Why should they be on podcasts? (optional)</Label>
              <Textarea
                id="reason"
                placeholder="Tell us why this person would make a great podcast guest..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isSubmitting}
                rows={3}
                className={inputClass}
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
                  "Add Speaker"
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </V3ResponsiveModal>
  );
}
