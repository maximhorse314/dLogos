"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, Copy, Check, ChevronLeft, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import Image from "next/image";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { CampaignProgressStepsCompact } from "./CampaignProgressSteps";
import {
  ToneId,
  TONE_OPTIONS,
  XIcon,
  WhatsAppIcon,
  ThreadsIcon,
  InstagramIcon,
  CampaignShareMessage,
  DEFAULT_SHARE_TEMPLATES,
  generateMessageFromTemplate,
} from "./campaignShareUtils";

import type { CampaignFlowStep } from "@/interfaces/campaign";

interface CampaignFinalShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  onComplete: () => void;
  onStepClick?: (step: CampaignFlowStep) => void;
  campaignTitle: string;
  campaignSlug: string;
  supporterCount: number;
  heroImageUrl?: string;
  inviteCode?: string;
  // Customizable content
  seoImageUrl?: string;
  shareHeadline?: string;
  shareContext?: string;
  // Share messages from campaign settings
  shareMessages?: CampaignShareMessage[];
}

// Text/SMS icon
const TextIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z" />
    <path d="M7 9h10v2H7zm0-3h10v2H7z" />
  </svg>
);

// Native share icon
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z" />
  </svg>
);

// Platform config - X prioritized first
const SHARE_PLATFORMS = [
  {
    id: "x",
    label: "X",
    icon: XIcon,
    color: "text-gray-900 dark:text-white",
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    icon: WhatsAppIcon,
    color: "text-green-500",
  },
  {
    id: "text",
    label: "Text",
    icon: TextIcon,
    color: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "threads",
    label: "Threads",
    icon: ThreadsIcon,
    color: "text-gray-900 dark:text-white",
  },
  {
    id: "instagram",
    label: "Instagram",
    icon: InstagramIcon,
    color: "text-pink-600 dark:text-pink-400",
  },
  {
    id: "native",
    label: "More",
    icon: ShareIcon,
    color: "text-purple-600 dark:text-purple-400",
  },
];

export function CampaignFinalShareModal({
  isOpen,
  onClose,
  onBack,
  onComplete,
  onStepClick,
  campaignTitle,
  campaignSlug,
  supporterCount,
  heroImageUrl,
  inviteCode,
  seoImageUrl,
  shareHeadline,
  shareContext,
  shareMessages = [],
}: CampaignFinalShareModalProps) {
  // Default content with fallbacks
  const headline = shareHeadline || "Share this with at least one other person";
  const context = shareContext || "Share this petition because it matters to you, and you may be surprised by how many others around you care too.";
  const displaySeoImage = seoImageUrl || heroImageUrl || "/renee_seo.png";
  const [selectedPlatform, setSelectedPlatform] = useState<string>("x"); // Auto-select X
  const [selectedTone, setSelectedTone] = useState<ToneId>("direct");
  const [copied, setCopied] = useState(false);
  const [isEditingMessage, setIsEditingMessage] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);

  // Generate share URL
  const shareUrl = useMemo(() => {
    const baseUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/petitions/${campaignSlug}`
        : `https://dlogos.xyz/petitions/${campaignSlug}`;

    if (inviteCode) {
      return `${baseUrl}?ref=${inviteCode}`;
    }
    return baseUrl;
  }, [campaignSlug, inviteCode]);

  // Lock in random messages per tone on mount
  const [lockedMessages, setLockedMessages] = useState<Record<ToneId, string> | null>(null);

  // Map tone to platform for looking up share messages
  const toneToDefaultPlatform: Record<ToneId, string> = {
    direct: "x",
    rally: "whatsapp",
    callout: "threads",
  };

  // Generate share message based on campaign share messages or default templates
  const generateShareMessage = (toneId: ToneId, url: string): string => {
    // Check if there's a custom share message from campaign settings
    // Map tones to platform types (direct->x, rally->whatsapp, callout->threads)
    const platformForTone = toneToDefaultPlatform[toneId];
    const customMessage = shareMessages?.find((m) => m.platform === platformForTone);

    if (customMessage?.message) {
      // Replace {{title}} and {{url}} placeholders in custom message
      return generateMessageFromTemplate(customMessage.message, campaignTitle, url);
    }

    // Fall back to generic templates using campaign title
    return generateMessageFromTemplate(DEFAULT_SHARE_TEMPLATES[toneId], campaignTitle, url);
  };

  // Generate locked messages when modal opens
  useEffect(() => {
    if (isOpen && !lockedMessages) {
      setLockedMessages({
        direct: generateShareMessage("direct", shareUrl),
        rally: generateShareMessage("rally", shareUrl),
        callout: generateShareMessage("callout", shareUrl),
      });
    }
  }, [isOpen, lockedMessages, shareUrl]);

  // Reset when modal closes
  useEffect(() => {
    if (!isOpen) {
      setLockedMessages(null);
      setCopied(false);
      setIsEditingMessage(false);
      setCustomMessage(null);
    }
  }, [isOpen]);

  // Get share text for selected platform
  const getShareText = (): string => {
    // If user has custom message, use that
    if (customMessage !== null) {
      return customMessage;
    }
    if (!lockedMessages) return "";
    const baseMessage = lockedMessages[selectedTone];

    // Add "Powered by @dlogosxyz" to all messages
    return `${baseMessage}\n\nPowered by @dlogosxyz`;
  };

  // Handle starting edit mode
  const handleStartEdit = () => {
    setIsEditingMessage(true);
    // Initialize custom message with current generated message if not already set
    if (customMessage === null) {
      setCustomMessage(getShareText());
    }
  };

  // Handle saving edit
  const handleSaveEdit = () => {
    setIsEditingMessage(false);
  };

  // Handle canceling edit - revert to generated message
  const handleCancelEdit = () => {
    setIsEditingMessage(false);
    setCustomMessage(null);
  };

  const handleCopyLink = async () => {
    try {
      const textToCopy = getShareText();
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      toast({
        title: "Copied!",
        description: "Paste it anywhere to share",
      });
      setTimeout(() => setCopied(false), 2000);

      captureEvent("campaign_v1:final_share_copy", {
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

  const handleShare = async (platformId?: string) => {
    const platform = platformId || selectedPlatform;
    const shareText = getShareText();

    captureEvent("campaign_v1:final_share_action", {
      campaign_slug: campaignSlug,
      platform: platform,
      tone: selectedTone,
    });

    switch (platform) {
      case "whatsapp":
        window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank");
        break;
      case "text":
        window.location.href = `sms:?body=${encodeURIComponent(shareText)}`;
        break;
      case "x":
        window.open(
          `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`,
          "_blank"
        );
        break;
      case "threads":
        window.open(
          `https://www.threads.net/intent/post?text=${encodeURIComponent(shareText)}`,
          "_blank"
        );
        break;
      case "instagram":
        // Instagram doesn't support direct sharing - copy to clipboard
        await handleCopyLink();
        toast({
          title: "Copied for Instagram!",
          description: "Open Instagram and paste in your story or post",
        });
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
  };

  const handleComplete = () => {
    captureEvent("campaign_v1:final_share_complete", {
      campaign_slug: campaignSlug,
    });
    onComplete();
  };

  const handleClose = () => {
    onClose();
  };

  const handleBackNav = () => {
    onBack?.();
  };

  if (!isOpen) return null;

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-gray-950">
        {/* Header + Progress Steps */}
        <div className="sticky top-0 z-10 bg-white dark:bg-gray-950">
          <div className="h-safe-area-inset-top" />
          {/* Nav row */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2">
            {onBack ? (
              <button
                onClick={handleBackNav}
                className="p-2 -ml-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Back"
              >
                <ChevronLeft className="w-5 h-5 text-gray-500" />
              </button>
            ) : heroImageUrl ? (
              <div className="w-10 h-10 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
                <Image
                  src={heroImageUrl}
                  alt=""
                  width={40}
                  height={40}
                  sizes="40px"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-10" />
            )}
            <button
              onClick={handleClose}
              className="p-2 -mr-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
          {/* Title row */}
          <div className="px-4 pb-3 border-b border-gray-100 dark:border-gray-900">
            <h1 className="font-author text-2xl md:text-4xl font-bold text-gray-900 dark:text-white text-center">
              {campaignTitle}
            </h1>
          </div>
          {/* Progress Steps - Share step is current (all previous marked complete) */}
          <div className="border-b border-gray-100 dark:border-gray-900">
            <CampaignProgressStepsCompact currentStep="share" onStepClick={onStepClick} />
          </div>
        </div>

        {/* Main Content */}
        <div className="flex flex-col min-h-[calc(100vh-180px)]">
          <div className="flex-1 px-4 py-6 sm:px-6 max-w-lg mx-auto w-full space-y-5">
            {/* Hero Copy */}
            <div className="text-center">
              <h2 className="font-author text-2xl font-bold text-gray-900 dark:text-white mb-1">
                {headline}
              </h2>
              <p className="font-dm-sans text-sm text-gray-500 dark:text-gray-400">
                {context}
              </p>
            </div>

            {/* Preview Card */}
            <div className="bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
              {/* SEO Image */}
              <div className="relative aspect-[1.91/1] w-full">
                {displaySeoImage.startsWith("/") ? (
                  <Image
                    src={displaySeoImage}
                    alt={campaignTitle}
                    fill
                    className="object-cover"
                    priority
                  />
                ) : (
                  <Image
                    src={displaySeoImage}
                    alt={campaignTitle}
                    fill
                    sizes="(min-width: 640px) 560px, 92vw"
                    className="object-cover"
                  />
                )}
              </div>

              {/* Message Preview / Editor */}
              <div className="relative p-4 bg-gray-100 dark:bg-gray-800/50">
                {isEditingMessage ? (
                  <div className="space-y-3">
                    <textarea
                      value={customMessage || ""}
                      onChange={(e) => setCustomMessage(e.target.value)}
                      className="w-full min-h-[120px] p-3 text-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                      placeholder="Write your message..."
                      autoFocus
                    />
                    <div className="flex items-center justify-between">
                      <button
                        onClick={handleCancelEdit}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                      <button
                        onClick={handleSaveEdit}
                        className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-purple-600 hover:bg-purple-700 rounded-full transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      onClick={handleStartEdit}
                      className="absolute top-3 right-3 p-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                      aria-label="Edit message"
                    >
                      <Pencil className="w-4 h-4 text-gray-400" />
                    </button>
                    <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-line pr-8">
                      {getShareText() || "Loading..."}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Share Platforms - horizontal grid */}
            <div className="grid grid-cols-6 gap-3">
              {SHARE_PLATFORMS.map((platform) => {
                const Icon = platform.icon;

                return (
                  <button
                    key={platform.id}
                    onClick={() => {
                      setSelectedPlatform(platform.id);
                      handleShare(platform.id);
                    }}
                    className="flex flex-col items-center gap-1.5 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  >
                    <div className={`${platform.color}`}>
                      <Icon className="w-7 h-7" />
                    </div>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400 font-medium">
                      {platform.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tone selector */}
            <div className="space-y-2">
              <p className="text-xs text-gray-500 dark:text-gray-400 text-center font-medium">
                Choose your message
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
              {TONE_OPTIONS.map((tone) => (
                <button
                  key={tone.id}
                  onClick={() => {
                    setSelectedTone(tone.id);
                    setCustomMessage(null); // Reset custom edits when changing tone
                  }}
                  className={`
                    px-3 py-1.5 rounded-full text-xs font-medium transition-all
                    ${
                      selectedTone === tone.id
                        ? "bg-purple-600 text-white"
                        : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700"
                    }
                  `}
                >
                  {tone.emoji} {tone.label}
                </button>
              ))}
              </div>
            </div>

            {/* Copy button - subtle */}
            <button
              onClick={handleCopyLink}
              className="flex items-center justify-center gap-2 py-2 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 text-sm transition-colors mx-auto"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-green-500" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy message
                </>
              )}
            </button>

            {/* Supporter count callout */}
            <div className="text-center pt-2">
              <p className="font-dm-sans text-xs text-gray-400 dark:text-gray-500">
                Join <span className="font-medium text-purple-600">{supporterCount.toLocaleString()}</span> others supporting this campaign
              </p>
            </div>
          </div>

          {/* Fixed Bottom CTA */}
          <div className="flex-shrink-0 border-t border-gray-100 dark:border-gray-900 bg-white dark:bg-gray-950 p-4 pb-safe">
            <div className="max-w-lg mx-auto w-full">
              <Button
                onClick={handleComplete}
                size="lg"
                className="w-full h-12"
              >
                Share later
              </Button>
            </div>
          </div>
        </div>
    </div>
  );
}
