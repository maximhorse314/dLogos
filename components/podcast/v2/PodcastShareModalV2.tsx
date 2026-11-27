"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Copy, Link2, Share2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useShare } from "@/hooks/useShare";
import type { Podcast } from "@/interfaces/podcast";
import { stripHtml } from "@/utils/stripHtml";

// Social share icons
const XIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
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

const TelegramIcon = () => (
  <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </svg>
);

interface PodcastShareModalV2Props {
  isOpen: boolean;
  onClose: () => void;
  podcast: Podcast;
  shareUrl: string;
}

export function PodcastShareModalV2({
  isOpen,
  onClose,
  podcast,
  shareUrl,
}: PodcastShareModalV2Props) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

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

  // Use SEO image or fallback to regular image
  const previewImage = podcast.seo_image_url || podcast.image_url;
  const pageTitle = podcast.hero_title || `Help ${podcast.name} Find Their Next Great Guest`;
  const pageDescription =
    podcast.hero_description ||
    stripHtml(podcast.description) ||
    `Suggest and vote for guests you want to see on ${podcast.name}. Join the community in shaping conversations that matter.`;

  // Share message (without the URL — the share chokepoint appends it per platform).
  const shareMessage = `Help ${podcast.name} find its next great guest. Vote for speakers you want to see on the podcast:`;

  // Share through the single chokepoint — performs the action AND fires
  // canonical share_v1:podcast_share analytics internally.
  const { share, copied, canNativeShare } = useShare({
    target: {
      kind: "podcast",
      podcastId: podcast.id ?? "unknown",
      podcastName: podcast.name ?? undefined,
      podcastSlug: podcast.slug ?? undefined,
    },
    surface: "podcast_share_modal_v2",
    url: shareUrl,
    text: shareMessage,
    title: pageTitle,
  });

  if (!isOpen || !portalContainer) return null;

  const handleCopyLink = async () => {
    await share("copy_link");
    toast({
      title: "Link copied!",
      description: "Share it with your network",
    });
  };

  const handleShareToX = () => share("x");
  const handleShareToFacebook = () => share("facebook");
  const handleShareToWhatsApp = () => share("whatsapp");
  const handleShareToTelegram = () => share("telegram");
  const handleNativeShare = () => share("native");

  // Extract domain from URL for display
  const displayUrl = shareUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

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
          <div className="flex items-center justify-between px-6 pt-5 pb-4">
            <h2 className="font-author text-xl font-bold text-gray-900 dark:text-white">
              Share this page
            </h2>
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Twitter Preview Card */}
          <div className="px-6 pb-4">
            <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
              {previewImage && (
                <div className="relative w-full aspect-[1.91/1] bg-gray-100 dark:bg-gray-800">
                  <Image
                    src={previewImage}
                    alt={podcast.name}
                    fill
                    className="object-cover"
                  />
                </div>
              )}
              <div className="p-3 bg-gray-50 dark:bg-gray-800/50">
                <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-1">
                  {pageTitle}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                  {pageDescription}
                </p>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 flex items-center gap-1">
                  <Link2 className="w-3 h-3" />
                  {displayUrl.split("/")[0]}
                </p>
              </div>
            </div>
          </div>

          {/* Share on X Button */}
          <div className="px-6 pb-4">
            <button
              onClick={handleShareToX}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-xl font-medium hover:bg-gray-800 dark:hover:bg-gray-100 transition-colors"
            >
              <XIcon />
              Share on X
            </button>
          </div>

          {/* Copy Link Section */}
          <div className="px-6 pb-4">
            <div className="flex items-center gap-2 p-2 bg-gray-100 dark:bg-gray-800 rounded-xl">
              <div className="flex-1 px-3 py-2 text-sm text-gray-600 dark:text-gray-300 truncate">
                {displayUrl}
              </div>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors shadow-sm"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-green-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Other Sharing Options */}
          <div className="px-6 pb-6">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 text-center">
              Other sharing options
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={handleShareToFacebook}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                title="Share on Facebook"
              >
                <FacebookIcon />
              </button>
              <button
                onClick={handleShareToWhatsApp}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-green-500 text-white hover:bg-green-600 transition-colors"
                title="Share on WhatsApp"
              >
                <WhatsAppIcon />
              </button>
              <button
                onClick={handleShareToTelegram}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-sky-500 text-white hover:bg-sky-600 transition-colors"
                title="Share on Telegram"
              >
                <TelegramIcon />
              </button>
              {canNativeShare && (
                <button
                  onClick={handleNativeShare}
                  className="flex items-center justify-center w-11 h-11 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 hover:bg-purple-200 dark:hover:bg-purple-900/50 transition-colors"
                  title="More options"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Mobile Drawer */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl pointer-events-auto max-h-[90vh] flex flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="font-author text-lg font-bold text-gray-900 dark:text-white">
            Share this page
          </h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Twitter Preview Card */}
        <div className="px-4 pb-4">
          <div className="border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden">
            {previewImage && (
              <div className="relative w-full aspect-[1.91/1] bg-gray-100 dark:bg-gray-800">
                <Image
                  src={previewImage}
                  alt={podcast.name}
                  fill
                  className="object-cover"
                />
              </div>
            )}
            <div className="p-3 bg-gray-50 dark:bg-gray-800/50">
              <p className="text-sm font-medium text-gray-900 dark:text-white line-clamp-1">
                {pageTitle}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                {pageDescription}
              </p>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 flex items-center gap-1">
                <Link2 className="w-3 h-3" />
                {displayUrl.split("/")[0]}
              </p>
            </div>
          </div>
        </div>

        {/* Share on X Button */}
        <div className="px-4 pb-4">
          <button
            onClick={handleShareToX}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-xl font-medium hover:bg-gray-800 dark:hover:bg-gray-100 transition-colors"
          >
            <XIcon />
            Share on X
          </button>
        </div>

        {/* Copy Link Section */}
        <div className="px-4 pb-4">
          <div className="flex items-center gap-2 p-2 bg-gray-100 dark:bg-gray-800 rounded-xl">
            <div className="flex-1 px-3 py-2 text-sm text-gray-600 dark:text-gray-300 truncate">
              {displayUrl}
            </div>
            <button
              onClick={handleCopyLink}
              className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors shadow-sm"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-green-500" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        {/* Other Sharing Options */}
        <div className="px-4 pb-6 pb-safe">
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 text-center">
            Other sharing options
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handleShareToFacebook}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              title="Share on Facebook"
            >
              <FacebookIcon />
            </button>
            <button
              onClick={handleShareToWhatsApp}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-green-500 text-white hover:bg-green-600 transition-colors"
              title="Share on WhatsApp"
            >
              <WhatsAppIcon />
            </button>
            <button
              onClick={handleShareToTelegram}
              className="flex items-center justify-center w-11 h-11 rounded-full bg-sky-500 text-white hover:bg-sky-600 transition-colors"
              title="Share on Telegram"
            >
              <TelegramIcon />
            </button>
            {canNativeShare && (
              <button
                onClick={handleNativeShare}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 hover:bg-purple-200 dark:hover:bg-purple-900/50 transition-colors"
                title="More options"
              >
                <Share2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">{isOpen && modalContent}</AnimatePresence>,
    portalContainer
  );
}

export default PodcastShareModalV2;
