"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Copy, Check } from "lucide-react";
import { Button as ShadcnButton } from "@/components/ui/button";
import { Button } from "@/components/ui/atoms/button/Button";
import Image from "next/image";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import {
  SharePlatform,
  ToneId,
  TONE_OPTIONS,
  SHARE_PLATFORMS,
  getRandomMessage,
  XIcon,
} from "./campaignShareUtils";

interface CampaignShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignSlug: string;
  campaignTitle: string;
  initialPlatform?: SharePlatform;
}

export function CampaignShareModal({
  isOpen,
  onClose,
  campaignSlug,
  campaignTitle,
  initialPlatform = "x",
}: CampaignShareModalProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<SharePlatform>(null);
  const [selectedTone, setSelectedTone] = useState<ToneId>("direct");
  const [copied, setCopied] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  // Lock in random messages per tone on mount (so they don't change on re-render)
  const [lockedMessages, setLockedMessages] = useState<Record<ToneId, string> | null>(null);

  const shareUrl = typeof window !== "undefined"
    ? `${window.location.origin}/petitions/${campaignSlug}`
    : `https://dlogos.xyz/petitions/${campaignSlug}`;

  useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  // Generate locked messages when modal opens
  useEffect(() => {
    if (isOpen && !lockedMessages) {
      const url = typeof window !== "undefined"
        ? `${window.location.origin}/petitions/${campaignSlug}`
        : `https://dlogos.xyz/petitions/${campaignSlug}`;
      setLockedMessages({
        direct: getRandomMessage("direct", url),
        rally: getRandomMessage("rally", url),
        callout: getRandomMessage("callout", url),
      });
    }
  }, [isOpen, lockedMessages, campaignSlug]);

  // Reset state when modal opens - pre-select the clicked platform
  useEffect(() => {
    if (isOpen) {
      setSelectedPlatform(initialPlatform);
      setSelectedTone("direct");
      setCopied(false);
    }
  }, [isOpen, initialPlatform]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Generate share text based on platform and tone
  const getShareText = (platform: SharePlatform): string => {
    if (!lockedMessages) return "";
    const baseMessage = lockedMessages[selectedTone];

    switch (platform) {
      case "x":
        return `${baseMessage}\n\nPowered by @dlogosxyz`;
      case "instagram":
        // Remove URL from Instagram (can't click links) and add hashtags
        const instagramMessage = baseMessage.replace(/: https?:\/\/[^\s]+$/, "");
        return `${instagramMessage}\n\nLink in bio or search "dLogos"\n\n#Minneapolis #Justice #Accountability #ICE #Renee\n\nPowered by @dlogosxyz`;
      case "threads":
        return `${baseMessage}\n\nPowered by @dlogosxyz`;
      case "text":
      case "whatsapp":
      case "native":
      default:
        return baseMessage;
    }
  };

  const handleCopyLink = async () => {
    try {
      const textToCopy = selectedPlatform ? getShareText(selectedPlatform) : shareUrl;
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      toast({
        title: "Copied!",
        description: "Paste it anywhere to share",
      });
      setTimeout(() => setCopied(false), 2000);

      captureEvent("campaign_v1:share_modal_copy", {
        campaign_slug: campaignSlug,
        platform: selectedPlatform,
        tone: selectedTone,
      });
    } catch (err) {
      console.error("Failed to copy:", err);
      toast({
        title: "Failed to copy",
        description: "Please copy manually",
        variant: "destructive",
      });
    }
  };

  const handlePlatformClick = (platformId: SharePlatform) => {
    if (selectedPlatform === platformId) {
      setSelectedPlatform(null);
    } else {
      setSelectedPlatform(platformId);
      captureEvent("campaign_v1:share_modal_select", {
        campaign_slug: campaignSlug,
        platform: platformId,
      });
    }
  };

  const handleShare = async () => {
    if (!selectedPlatform) return;

    const shareText = getShareText(selectedPlatform);

    captureEvent("campaign_v1:share_modal_action", {
      campaign_slug: campaignSlug,
      platform: selectedPlatform,
      tone: selectedTone,
    });

    switch (selectedPlatform) {
      case "whatsapp":
        window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank");
        break;
      case "text":
        window.location.href = `sms:?body=${encodeURIComponent(shareText)}`;
        break;
      case "x":
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`, "_blank");
        break;
      case "threads":
        window.open(`https://www.threads.net/intent/post?text=${encodeURIComponent(shareText)}`, "_blank");
        break;
      case "instagram":
        await handleCopyLink();
        toast({
          title: "Text copied!",
          description: "Opening Instagram... paste to share",
        });
        setTimeout(() => {
          window.open("https://instagram.com", "_blank");
        }, 500);
        break;
      case "native":
        if (navigator.share) {
          try {
            await navigator.share({
              title: campaignTitle,
              text: shareText,
              url: shareUrl,
            });
          } catch (err) {
            if ((err as Error).name !== "AbortError") {
              await handleCopyLink();
            }
          }
        } else {
          await handleCopyLink();
        }
        break;
    }

    // Close modal after action (except for native which has its own flow)
    if (selectedPlatform !== "native" && selectedPlatform !== "instagram") {
      setTimeout(() => onClose(), 500);
    }
  };

  const selectedPlatformConfig = SHARE_PLATFORMS.find(p => p.id === selectedPlatform);

  if (!portalContainer) return null;

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100]"
            onClick={onClose}
          />

          {/* Desktop: Centered container */}
          <div className="hidden md:flex fixed inset-0 z-[101] items-center justify-center p-4 pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="bg-white dark:bg-gray-900 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-hidden pointer-events-auto shadow-2xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-6 pt-5 pb-4">
                <h2 className="font-author text-lg font-semibold text-gray-900 dark:text-white uppercase tracking-wide">
                  Spread the Word
                </h2>
                <button
                  onClick={onClose}
                  className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              {/* Content */}
              <div className="px-6 pb-6 overflow-y-auto max-h-[calc(90vh-80px)]">
                {/* Platform buttons */}
                <div className="flex justify-center gap-2 mb-4 py-1">
                  {SHARE_PLATFORMS.map((platform) => {
                    const Icon = platform.icon;
                    const isSelected = selectedPlatform === platform.id;

                    return (
                      <button
                        key={platform.id}
                        onClick={() => handlePlatformClick(platform.id)}
                        className={`
                          flex flex-col items-center gap-1.5 px-3 py-3 rounded-xl transition-all duration-200
                          ${platform.bgHover}
                          ${isSelected ? "ring-2 ring-purple-500 bg-purple-50 dark:bg-purple-950/30" : ""}
                        `}
                      >
                        <div className={platform.color}>
                          <Icon className="w-6 h-6" />
                        </div>
                        <span className="text-[10px] text-gray-600 dark:text-gray-400">
                          {platform.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Expandable preview panel */}
                <AnimatePresence>
                  {selectedPlatform && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                        {/* SEO Image Preview */}
                        <div className="relative aspect-[1.91/1] w-full">
                          <Image
                            src="/renee_seo.png"
                            alt="Stand with Renee"
                            fill
                            className="object-cover"
                            priority
                          />
                        </div>

                        <div className="p-4">
                          {/* Tone selector */}
                          <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
                            {TONE_OPTIONS.map((tone) => (
                              <button
                                key={tone.id}
                                onClick={() => setSelectedTone(tone.id)}
                                className={`
                                  px-3 py-1.5 rounded-full text-sm font-medium transition-all
                                  ${
                                    selectedTone === tone.id
                                      ? "bg-purple-600 text-white"
                                      : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600"
                                  }
                                `}
                              >
                                {tone.emoji} {tone.label}
                              </button>
                            ))}
                          </div>

                          {/* Preview header */}
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              {selectedPlatformConfig && (
                                <>
                                  <div className={selectedPlatformConfig.color}>
                                    <selectedPlatformConfig.icon className="w-5 h-5" />
                                  </div>
                                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                                    {selectedPlatform === "native" ? "Message" : selectedPlatformConfig.label} preview
                                  </span>
                                </>
                              )}
                            </div>
                            <button
                              onClick={() => setSelectedPlatform(null)}
                              className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            >
                              <X className="w-4 h-4 text-gray-500" />
                            </button>
                          </div>

                          {/* Preview text */}
                          <div className="bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 mb-4">
                            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                              {getShareText(selectedPlatform)}
                            </p>
                          </div>

                          {/* Action buttons */}
                          <div className="flex gap-3">
                            <ShadcnButton
                              onClick={handleCopyLink}
                              variant="outline"
                              className="flex-1 h-12"
                            >
                              {copied ? (
                                <>
                                  <Check className="w-4 h-4 mr-2" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4 mr-2" />
                                  Copy
                                </>
                              )}
                            </ShadcnButton>
                            <Button
                              onClick={handleShare}
                              variant="primary"
                              className="flex-1 h-12"
                            >
                              {selectedPlatformConfig && <selectedPlatformConfig.icon className="w-4 h-4 mr-2" />}
                              Share
                            </Button>
                          </div>

                          {/* Platform-specific hint */}
                          {selectedPlatform === "instagram" && (
                            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-2 text-center">
                              Instagram will open. Paste to create a story or post.
                            </p>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>

          {/* Mobile: Bottom sheet */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="md:hidden fixed bottom-0 left-0 right-0 z-[101] bg-white dark:bg-gray-900 rounded-t-3xl max-h-[90vh] overflow-y-auto"
          >
            {/* Handle bar */}
            <div className="flex justify-center pt-3 pb-2">
              <div className="w-10 h-1 bg-gray-300 dark:bg-gray-700 rounded-full" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-6 pb-4">
              <h2 className="font-author text-lg font-semibold text-gray-900 dark:text-white uppercase tracking-wide">
                Spread the Word
              </h2>
              <button
                onClick={onClose}
                className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>

            {/* Content - extra bottom padding for safe area */}
            <div className="px-6 pb-10">
              {/* Platform buttons */}
              <div className="flex justify-center gap-2 mb-4 py-1">
                {SHARE_PLATFORMS.map((platform) => {
                  const Icon = platform.icon;
                  const isSelected = selectedPlatform === platform.id;

                  return (
                    <button
                      key={platform.id}
                      onClick={() => handlePlatformClick(platform.id)}
                      className={`
                        flex flex-col items-center gap-1.5 px-3 py-3 rounded-xl transition-all duration-200
                        ${platform.bgHover}
                        ${isSelected ? "ring-2 ring-purple-500 bg-purple-50 dark:bg-purple-950/30" : ""}
                      `}
                    >
                      <div className={platform.color}>
                        <Icon className="w-6 h-6" />
                      </div>
                      <span className="text-[10px] text-gray-600 dark:text-gray-400">
                        {platform.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Expandable preview panel */}
              <AnimatePresence>
                {selectedPlatform && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
                      {/* SEO Image Preview */}
                      <div className="relative aspect-[1.91/1] w-full">
                        <Image
                          src="/renee_seo.png"
                          alt="Stand with Renee"
                          fill
                          className="object-cover"
                          priority
                        />
                      </div>

                      <div className="p-4">
                        {/* Tone selector */}
                        <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
                          {TONE_OPTIONS.map((tone) => (
                            <button
                              key={tone.id}
                              onClick={() => setSelectedTone(tone.id)}
                              className={`
                                px-3 py-1.5 rounded-full text-sm font-medium transition-all
                                ${
                                  selectedTone === tone.id
                                    ? "bg-purple-600 text-white"
                                    : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600"
                                }
                              `}
                            >
                              {tone.emoji} {tone.label}
                            </button>
                          ))}
                        </div>

                        {/* Preview header */}
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            {selectedPlatformConfig && (
                              <>
                                <div className={selectedPlatformConfig.color}>
                                  <selectedPlatformConfig.icon className="w-5 h-5" />
                                </div>
                                <span className="text-sm font-medium text-gray-900 dark:text-white">
                                  {selectedPlatformConfig.label} preview
                                </span>
                              </>
                            )}
                          </div>
                          <button
                            onClick={() => setSelectedPlatform(null)}
                            className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                          >
                            <X className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>

                        {/* Preview text */}
                        <div className="bg-white dark:bg-gray-900 rounded-lg p-3 border border-gray-200 dark:border-gray-700 mb-4">
                          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                            {getShareText(selectedPlatform)}
                          </p>
                        </div>

                        {/* Action buttons */}
                        <div className="flex gap-3">
                          <Button
                            onClick={handleCopyLink}
                            variant="secondary"
                            className="flex-1 h-12"
                          >
                            {copied ? (
                              <>
                                <Check className="w-4 h-4 mr-2" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4 mr-2" />
                                Copy
                              </>
                            )}
                          </Button>
                          <Button
                            onClick={handleShare}
                            className="flex-1 h-12 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white"
                          >
                            {selectedPlatformConfig && <selectedPlatformConfig.icon className="w-4 h-4 mr-2" />}
                            Share
                          </Button>
                        </div>

                        {/* Platform-specific hint */}
                        {selectedPlatform === "instagram" && (
                          <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-2 text-center">
                            Instagram will open. Paste to create a story or post.
                          </p>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  return createPortal(modalContent, portalContainer);
}
