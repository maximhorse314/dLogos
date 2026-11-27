"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { Link2, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { toast } from "@/components/ui/use-toast";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { submitHighlight } from "./dialogActions";

/**
 * "Submit a Highlight" — the App Router copy of
 * `components/podcast/v3/SubmitHighlightModal.tsx` (same markup, classes, copy,
 * toasts and body, sent through the `submitHighlight` Server Action), for every page with a
 * Voices section (finalization F6). The page passes where the highlight shows:
 * a podcast page keeps the defaults (`show_on_podcast`); a nomination page
 * passes the guest's handle and `showOnNomination`.
 *
 * Mounted open by the page's `ActionHost` (which signs a visitor in first);
 * closing unmounts it, so the form needs no reset. The submitter is the
 * identity cookie, read by the action.
 */

export interface SubmitHighlightDialogProps {
  onClose: () => void;
  podcastId: string;
  podcastName: string;
  /** After a successful submit (the page refreshes its media). */
  onSuccess?: () => void;
  /** The speaker's profile slug, for a speaker or nomination placement. */
  speakerSlug?: string | null;
  showOnPodcast?: boolean;
  showOnSpeaker?: boolean;
  showOnNomination?: boolean;
}

const noop = () => () => {};

export function SubmitHighlightDialog({
  onClose,
  podcastId,
  podcastName,
  onSuccess,
  speakerSlug = null,
  showOnPodcast = true,
  showOnSpeaker = false,
  showOnNomination = false,
}: SubmitHighlightDialogProps) {
  const client = useSyncExternalStore(noop, () => true, () => false);
  const [submitUrl, setSubmitUrl] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const scrollY = window.scrollY;
    const body = document.body.style;
    body.position = "fixed";
    body.top = `-${scrollY}px`;
    body.width = "100%";
    body.overflow = "hidden";
    return () => {
      body.position = "";
      body.top = "";
      body.width = "";
      body.overflow = "";
      window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSubmit = async () => {
    if (!submitUrl.trim()) return;
    setIsSubmitting(true);
    try {
      const result = await submitHighlight({
        podcast_id: podcastId,
        asset_url: submitUrl.trim(),
        description: submitMessage.trim() || undefined,
        asset_type: "media",
        speaker: speakerSlug ?? undefined,
        show_on_podcast: showOnPodcast,
        show_on_speaker: showOnSpeaker,
        show_on_nomination: showOnNomination,
      });
      if (!result.success) {
        toast({ title: "Error", description: result.message || "Failed to submit highlight. Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: "Highlight submitted!", description: result.message || "Your highlight has been added successfully." });
      onSuccess?.();
      onClose();
    } catch {
      toast({ title: "Error", description: "Failed to submit highlight. Please try again.", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!client) return null;

  const form = (
    <>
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

  const submit = (
    <Button onClick={handleSubmit} disabled={!submitUrl.trim() || isSubmitting} variant="primary" size="lg" className="w-full">
      {isSubmitting ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin mr-2" />
          Submitting...
        </>
      ) : (
        "Submit Highlight"
      )}
    </Button>
  );

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col">
          <div className="fixed inset-0 bg-black/50 transition-opacity" onClick={onClose} />

          <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-md w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800">
                <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">Submit a Highlight</h2>
                <button onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="px-6 pt-4 pb-2">
                <p className="text-sm text-gray-500 dark:text-gray-400">Share a clip, tweet, or post related to {podcastName}.</p>
              </div>
              <div className="flex-1 overflow-y-auto px-6 pb-4 space-y-4">{form}</div>
              <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50">{submit}</div>
            </motion.div>
          </div>

          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
            className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl pointer-events-auto max-h-[95vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800">
              <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white">Submit a Highlight</h2>
              <button onClick={onClose} className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-4 pt-3 pb-1">
              <p className="text-sm text-gray-500 dark:text-gray-400">Share a clip, tweet, or post related to {podcastName}.</p>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">{form}</div>
            <div className="px-4 py-4 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/50 pb-safe">{submit}</div>
          </motion.div>
        </div>,
        document.body,
      )}
      <LazyToaster />
    </>
  );
}
