"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { toast } from "@/components/ui/use-toast";
import { generateDisplayName, getHighResTwitterAvatar, generatePodGuestUrl } from "@/utils/utils";
import type { Podcast, PodcastNomination } from "@/interfaces/podcast";

// Social share icons
const XIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z"
    />
  </svg>
);

interface PostVoteShareModalV2Props {
  isOpen: boolean;
  onClose: () => void;
  nomination: PodcastNomination;
  podcast: Podcast;
}

export function PostVoteShareModalV2({
  isOpen,
  onClose,
  nomination,
  podcast,
}: PostVoteShareModalV2Props) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const [copied, setCopied] = useState(false);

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
    const handleEscKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener("keydown", handleEscKey);
    }

    return () => {
      document.removeEventListener("keydown", handleEscKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !portalContainer) return null;

  const displayName = generateDisplayName(nomination.nominee) || nomination.x_handle || "Anonymous";
  const avatarUrl = getHighResTwitterAvatar(nomination.nominee?.image_url || nomination.image_url || "");
  const initials = displayName.slice(0, 2).toUpperCase();
  const voteCount = nomination.votes_count || 1;

  // Generate share URL
  const baseUrl = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
  // Ensure x_handle has @ prefix for URL generation
  const xHandleForUrl = nomination.x_handle?.startsWith("@")
    ? nomination.x_handle
    : `@${nomination.x_handle || ""}`;
  const guestUrl = generatePodGuestUrl(podcast.slug, xHandleForUrl);
  const shareUrl = `${baseUrl}${guestUrl}`;
  const hostHandle = podcast.hosts?.[0]?.x_handle?.replace(/^@/, "") ?? null;
  const hostMention = hostHandle ? `@${hostHandle}` : podcast.name;

  // Generate share message
  const shareMessage = `I just voted for ${displayName} to appear on the ${hostMention} podcast.

${voteCount} ${voteCount === 1 ? "person has" : "people have"} voted. Add your voice:

${shareUrl}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: "Link copied!",
        description: "Share it with your network",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: "Failed to copy",
        description: "Please copy manually",
        variant: "destructive",
      });
    }
  };

  const handleShareToX = () => {
    const text = encodeURIComponent(shareMessage);
    window.open(`https://twitter.com/intent/tweet?text=${text}`, "_blank", "width=550,height=420");
  };

  const handleShareToWhatsApp = () => {
    const text = encodeURIComponent(shareMessage);
    window.open(`https://wa.me/?text=${text}`, "_blank");
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Vote for ${displayName} on ${podcast.name}`,
          text: shareMessage,
          url: shareUrl,
        });
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          console.error("Share failed:", error);
        }
      }
    }
  };

  const canNativeShare = typeof navigator !== "undefined" && !!navigator.share;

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
          className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-md w-full pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-end px-6 pt-4">
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Success Icon */}
          <div className="flex flex-col items-center pt-2 pb-4">
            <div className="w-14 h-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-4">
              <Check className="w-7 h-7 text-green-600 dark:text-green-400" />
            </div>
            <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white mb-1">
              Vote recorded!
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {voteCount} {voteCount === 1 ? "vote" : "votes"} so far
            </p>
          </div>

          {/* Visual: Speaker → Podcast */}
          <div className="flex items-center justify-center gap-4 py-4 px-6">
            {/* Speaker (gold ring) */}
            <div className="relative">
              <div className="absolute -inset-1.5 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                  <Avatar className="w-16 h-16">
                    <AvatarImage src={avatarUrl || undefined} alt={displayName} />
                    <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-900/50 dark:to-amber-800/50 text-amber-700 dark:text-amber-300">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>

            <BlinkerArrow size="lg" direction="right" duration={4000} />

            {/* Podcast (purple ring) */}
            <div className="relative">
              <div className="absolute -inset-1.5 rounded-xl opacity-50 blur-md animate-pulse bg-purple-500" />
              <div className="relative rounded-xl bg-purple-500 p-[2px]">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                  <div className="w-16 h-16 rounded-lg overflow-hidden">
                    {podcast.image_url ? (
                      <Image
                        src={podcast.image_url}
                        alt={podcast.name}
                        width={64}
                        height={64}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-purple-500 text-2xl bg-purple-50 dark:bg-purple-900/30">
                        🎙
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Names */}
          <div className="text-center px-6 pb-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              <span className="font-semibold text-gray-900 dark:text-white">{displayName}</span>
              {" → "}
              <span className="font-semibold text-gray-900 dark:text-white">{podcast.name}</span>
            </p>
          </div>

          {/* Share section */}
          <div className="px-6 pb-6 space-y-4">
            <div className="text-center">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Help this guest rise to the top
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Share with others who follow {podcast.name}
              </p>
            </div>

            {/* Share buttons */}
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={handleShareToX}
                className="flex items-center justify-center w-12 h-12 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:scale-105 transition-transform"
                title="Share on X"
              >
                <XIcon />
              </button>
              <button
                onClick={handleShareToWhatsApp}
                className="flex items-center justify-center w-12 h-12 rounded-full bg-green-500 text-white hover:scale-105 transition-transform"
                title="Share on WhatsApp"
              >
                <WhatsAppIcon />
              </button>
              <button
                onClick={handleCopyLink}
                className="flex items-center justify-center w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:scale-105 transition-transform"
                title="Copy link"
              >
                {copied ? <Check className="w-5 h-5 text-green-500" /> : <Copy className="w-5 h-5" />}
              </button>
              {canNativeShare && (
                <button
                  onClick={handleNativeShare}
                  className="flex items-center justify-center w-12 h-12 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 hover:scale-105 transition-transform"
                  title="More options"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Done button */}
          <div className="px-6 pb-6">
            <button
              onClick={onClose}
              className="w-full text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 py-2 transition-colors"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl pointer-events-auto max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-end px-4 pb-2">
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Success Icon */}
        <div className="flex flex-col items-center pt-2 pb-4">
          <div className="w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-3">
            <Check className="w-6 h-6 text-green-600 dark:text-green-400" />
          </div>
          <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white mb-1">
            Vote recorded!
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {voteCount} {voteCount === 1 ? "vote" : "votes"} so far
          </p>
        </div>

        {/* Visual */}
        <div className="flex items-center justify-center gap-3 py-3 px-4">
          <div className="relative">
            <div className="absolute -inset-1 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
            <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
              <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                <Avatar className="w-12 h-12">
                  <AvatarImage src={avatarUrl || undefined} alt={displayName} />
                  <AvatarFallback className="font-bold bg-gradient-to-br from-amber-100 to-amber-200 text-amber-700">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </div>
            </div>
          </div>

          <BlinkerArrow size="md" direction="right" duration={4000} />

          <div className="relative">
            <div className="absolute -inset-1 rounded-xl opacity-50 blur-md animate-pulse bg-purple-500" />
            <div className="relative rounded-xl bg-purple-500 p-[2px]">
              <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                <div className="w-12 h-12 rounded-lg overflow-hidden">
                  {podcast.image_url ? (
                    <Image
                      src={podcast.image_url}
                      alt={podcast.name}
                      width={48}
                      height={48}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-purple-500 text-xl bg-purple-50">
                      🎙
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Share section */}
        <div className="px-4 pb-6 space-y-4">
          <div className="text-center">
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Help this guest rise to the top
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Share with others who follow {podcast.name}
            </p>
          </div>

          {/* Share buttons */}
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handleShareToX}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:scale-105 transition-transform"
            >
              <XIcon />
            </button>
            <button
              onClick={handleShareToWhatsApp}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-green-500 text-white hover:scale-105 transition-transform"
            >
              <WhatsAppIcon />
            </button>
            <button
              onClick={handleCopyLink}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:scale-105 transition-transform"
            >
              {copied ? <Check className="w-5 h-5 text-green-500" /> : <Copy className="w-5 h-5" />}
            </button>
            {canNativeShare && (
              <button
                onClick={handleNativeShare}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 hover:scale-105 transition-transform"
              >
                <Share2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Done button */}
        <div className="px-4 pb-6 pb-safe">
          <button
            onClick={onClose}
            className="w-full text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 py-2 transition-colors"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer
  );
}

export default PostVoteShareModalV2;
