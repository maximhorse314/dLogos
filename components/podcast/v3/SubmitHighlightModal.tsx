"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Loader2, Link2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { toast } from "@/components/ui/use-toast";
import { useAccessToken } from "@/hooks/useAccessToken";

interface SubmitHighlightModalProps {
  isOpen: boolean;
  onClose: () => void;
  podcastId: string;
  podcastName: string;
  onSuccess?: () => void;
  // Optional. Defaults preserve current Community Highlights behavior.
  speakerXHandle?: string | null;
  showOnPodcast?: boolean;
  showOnSpeaker?: boolean;
  showOnNomination?: boolean;
}

export function SubmitHighlightModal({
  isOpen,
  onClose,
  podcastId,
  podcastName,
  onSuccess,
  speakerXHandle = null,
  showOnPodcast = true,
  showOnSpeaker = false,
  showOnNomination = false,
}: SubmitHighlightModalProps) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const { accessToken } = useAccessToken();

  // Form state
  const [submitUrl, setSubmitUrl] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Set up portal container
  useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      const scrollY = window.scrollY;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSubmitUrl("");
      setSubmitMessage("");
    }
  }, [isOpen]);

  const handleSubmit = useCallback(async () => {
    if (!submitUrl.trim()) return;

    setIsSubmitting(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers["Authorization"] = `Bearer ${accessToken}`;
      }

      const res = await fetch("/api/v2/embedded-media/submit", {
        method: "POST",
        headers,
        body: JSON.stringify({
          podcast_id: podcastId,
          asset_url: submitUrl.trim(),
          description: submitMessage.trim() || undefined,
          asset_type: "media",
          speaker_x_handle: speakerXHandle ?? undefined,
          show_on_podcast: showOnPodcast,
          show_on_speaker: showOnSpeaker,
          show_on_nomination: showOnNomination,
        }),
      });

      if (!res.ok) throw new Error("Failed to submit");

      toast({
        title: "Highlight submitted!",
        description: "Your highlight has been added successfully.",
      });
      onSuccess?.();
      onClose();
    } catch {
      toast({
        title: "Error",
        description: "Failed to submit highlight. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [
    submitUrl,
    submitMessage,
    podcastId,
    accessToken,
    onSuccess,
    onClose,
    speakerXHandle,
    showOnPodcast,
    showOnSpeaker,
    showOnNomination,
  ]);

  if (!isOpen || !portalContainer) return null;

  const formContent = (
    <>
      {/* Link input */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          Link <span className="text-red-500">*</span>
        </label>
        <div className="relative">
          <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="url"
            placeholder="https://x.com/... or YouTube link"
            value={submitUrl}
            onChange={(e) => setSubmitUrl(e.target.value)}
            className="w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm"
          />
        </div>
      </div>

      {/* Reason textarea */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
          Why is this great? <span className="text-gray-400 font-normal">(optional)</span>
        </label>
        <textarea
          placeholder="Tell us why this should be featured..."
          value={submitMessage}
          onChange={(e) => setSubmitMessage(e.target.value)}
          rows={3}
          className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-900 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm resize-none"
        />
      </div>
    </>
  );

  const modalContent = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-md w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800">
            <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
              Submit a Highlight
            </h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Description */}
          <div className="px-6 pt-4 pb-2">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Share a clip, tweet, or post related to {podcastName}.
            </p>
          </div>

          {/* Form */}
          <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-4">
            {formContent}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">
            <Button
              onClick={handleSubmit}
              disabled={!submitUrl.trim() || isSubmitting}
              variant="primary"
              size="lg"
              className="w-full"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Submitting...
                </>
              ) : (
                "Submit Highlight"
              )}
            </Button>
          </div>
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl pointer-events-auto max-h-[95vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
          <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white">
            Submit a Highlight
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Description */}
        <div className="px-4 pt-3 pb-1">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Share a clip, tweet, or post related to {podcastName}.
          </p>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {formContent}
        </div>

        {/* Footer */}
        <div className="px-4 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 pb-safe">
          <Button
            onClick={handleSubmit}
            disabled={!submitUrl.trim() || isSubmitting}
            variant="primary"
            size="lg"
            className="w-full"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Submitting...
              </>
            ) : (
              "Submit Highlight"
            )}
          </Button>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer
  );
}
