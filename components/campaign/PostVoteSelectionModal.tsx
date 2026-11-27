"use client";

import React from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { X, ChevronRight, Loader2, Check, ExternalLink, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import type { CampaignSpeaker, CampaignPodcastNomination } from "@/interfaces/campaign";

// ICE Campaign specific context
const ICE_CAMPAIGN_CONTEXT = {
  headline: "Renee's death is a flashpoint. The implications are bigger.",
  context: "ICE accountability. Federal overreach. What happens when armed agents operate in American cities with no local oversight. This isn't just Minneapolis—it's a question about what kind of country we live in.",
  cta: "Vote for the podcasts and voices that should lead this conversation. Top picks get pitched. When they say yes, you'll know.",
  speakerPrompt: (name: string) =>
    `Which podcast should host ${name} to discuss this?`,
  podcastPrompt: (name: string) =>
    `Who should ${name} interview about ICE accountability and federal overreach?`,
  shortCta: "Help shape this national conversation",
};

interface PostVoteSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  voteType: "speaker" | "podcast";
  votedItem: CampaignSpeaker | CampaignPodcastNomination;
  suggestedItems: CampaignSpeaker[] | CampaignPodcastNomination[];
  campaignSlug: string;
  campaignTitle: string;
  onSelectItem: (item: CampaignSpeaker | CampaignPodcastNomination) => void;
  onSkip: () => void;
  isSelecting?: boolean;
  selectedItemId?: string | null;
  // Completion state props
  completedItem?: CampaignSpeaker | CampaignPodcastNomination | null;
  onViewNomination?: () => void;
  onShare?: () => void;
}

// Type guards
function isSpeaker(item: CampaignSpeaker | CampaignPodcastNomination): item is CampaignSpeaker {
  return "display_name" in item && "x_handle" in item;
}

function isPodcast(item: CampaignSpeaker | CampaignPodcastNomination): item is CampaignPodcastNomination {
  return "podcast_name" in item && "podcast_id" in item;
}

export const PostVoteSelectionModal: React.FC<PostVoteSelectionModalProps> = ({
  isOpen,
  onClose,
  voteType,
  votedItem,
  suggestedItems,
  onSelectItem,
  onSkip,
  isSelecting = false,
  selectedItemId = null,
  completedItem = null,
  onViewNomination,
  onShare,
}) => {
  const [portalContainer, setPortalContainer] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  // Prevent body scroll when modal is open
  React.useEffect(() => {
    if (isOpen) {
      const scrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [isOpen]);

  // Handle ESC key
  React.useEffect(() => {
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

  // Get info from voted item
  const votedItemInfo = isSpeaker(votedItem)
    ? {
        name: votedItem.display_name,
        image: votedItem.image_url,
        isAvatar: true,
      }
    : {
        name: (votedItem as CampaignPodcastNomination).podcast_name,
        image: (votedItem as CampaignPodcastNomination).podcast_image_url,
        isAvatar: false,
      };

  // Get info from completed item (if in completion state)
  const completedItemInfo = completedItem
    ? isSpeaker(completedItem)
      ? {
          name: completedItem.display_name,
          image: completedItem.image_url,
          isAvatar: true,
        }
      : {
          name: (completedItem as CampaignPodcastNomination).podcast_name,
          image: (completedItem as CampaignPodcastNomination).podcast_image_url,
          isAvatar: false,
        }
    : null;

  // Get prompt based on vote type
  const prompt = voteType === "speaker"
    ? ICE_CAMPAIGN_CONTEXT.speakerPrompt(votedItemInfo.name)
    : ICE_CAMPAIGN_CONTEXT.podcastPrompt(votedItemInfo.name);

  // Filter out items user has already voted for
  const availableSuggestions = suggestedItems.filter(item => !item.has_voted).slice(0, 5);
  const hasNoSuggestions = availableSuggestions.length === 0;

  // Render completion view when item is selected
  const renderCompletionView = (isMobile: boolean = false) => {
    if (!completedItemInfo) return null;

    const avatarSize = isMobile ? "w-14 h-14" : "w-16 h-16";
    const imageSize = isMobile ? 56 : 64;

    return (
      <div className={`flex flex-col items-center ${isMobile ? "py-6 px-4" : "py-8 px-6"}`}>
        {/* Success Icon */}
        <div className="w-14 h-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-4">
          <Check className="w-7 h-7 text-green-600 dark:text-green-400" />
        </div>

        {/* Success Message */}
        <h3 className={`font-bold text-gray-900 dark:text-white mb-2 ${isMobile ? "text-lg" : "text-xl"}`}>
          Voted!
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
          You voted for <span className="font-medium text-gray-900 dark:text-white">{votedItemInfo.name}</span>
          {" and "}
          <span className="font-medium text-gray-900 dark:text-white">{completedItemInfo.name}</span>
        </p>

        {/* Both voted items visual */}
        <div className="flex items-center justify-center gap-4 mb-8">
          {/* First voted item - with gold ring if speaker, purple if podcast */}
          {votedItemInfo.isAvatar ? (
            // Speaker with gold ring
            <div className="relative">
              {/* Gold glow */}
              <div className="absolute -inset-1.5 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              {/* Gold ring */}
              <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                  <Avatar className={avatarSize}>
                    <AvatarImage src={votedItemInfo.image} alt={votedItemInfo.name} />
                    <AvatarFallback className="text-base font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                      {votedItemInfo.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>
          ) : (
            // Podcast with purple ring
            <div className="relative">
              {/* Purple glow */}
              <div className="absolute -inset-1.5 rounded-xl opacity-50 blur-md animate-pulse bg-dld-violetMid" />
              {/* Purple ring */}
              <div className="relative rounded-xl bg-dld-violetMid p-[2px]">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                  <div className={`${avatarSize} rounded-lg overflow-hidden`}>
                    {votedItemInfo.image ? (
                      <Image
                        src={votedItemInfo.image}
                        alt={votedItemInfo.name}
                        width={imageSize}
                        height={imageSize}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl bg-gray-100 dark:bg-gray-800">
                        🎙
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* BlinkerArrow between */}
          <BlinkerArrow size={isMobile ? "md" : "lg"} direction="right" duration={4000} />

          {/* Second voted item (completed) - with gold ring if speaker, purple if podcast */}
          {completedItemInfo.isAvatar ? (
            // Speaker with gold ring
            <div className="relative">
              {/* Gold glow */}
              <div className="absolute -inset-1.5 rounded-full opacity-50 blur-md animate-pulse bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              {/* Gold ring */}
              <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
                <div className="rounded-full bg-white dark:bg-gray-900 p-[2px]">
                  <Avatar className={avatarSize}>
                    <AvatarImage src={completedItemInfo.image} alt={completedItemInfo.name} />
                    <AvatarFallback className="text-base font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                      {completedItemInfo.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>
          ) : (
            // Podcast with purple ring
            <div className="relative">
              {/* Purple glow */}
              <div className="absolute -inset-1.5 rounded-xl opacity-50 blur-md animate-pulse bg-dld-violetMid" />
              {/* Purple ring */}
              <div className="relative rounded-xl bg-dld-violetMid p-[2px]">
                <div className="rounded-lg bg-white dark:bg-gray-900 p-[2px]">
                  <div className={`${avatarSize} rounded-lg overflow-hidden`}>
                    {completedItemInfo.image ? (
                      <Image
                        src={completedItemInfo.image}
                        alt={completedItemInfo.name}
                        width={imageSize}
                        height={imageSize}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl bg-gray-100 dark:bg-gray-800">
                        🎙
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons - Share primary, View secondary, Done subtle */}
        <div className="flex flex-col gap-2 w-full max-w-xs">
          {onShare && (
            <Button
              onClick={onShare}
              className="w-full gap-2 bg-purple-600 hover:bg-purple-700 text-white"
            >
              <Share2 className="w-4 h-4" />
              Share
            </Button>
          )}
          {onViewNomination && (
            <Button
              onClick={onViewNomination}
              variant="outline"
              className="w-full gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              View Nomination Page
            </Button>
          )}
          <button
            onClick={onClose}
            className="w-full text-sm text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400 py-2 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    );
  };

  const renderSuggestionItem = (item: CampaignSpeaker | CampaignPodcastNomination, index: number) => {
    const isItemSpeaker = isSpeaker(item);
    const itemInfo = isItemSpeaker
      ? {
          id: item.id,
          name: (item as CampaignSpeaker).display_name,
          subtitle: (item as CampaignSpeaker).x_handle,
          image: (item as CampaignSpeaker).image_url,
          voteCount: item.vote_count,
        }
      : {
          id: item.id,
          name: (item as CampaignPodcastNomination).podcast_name,
          subtitle: undefined,
          image: (item as CampaignPodcastNomination).podcast_image_url,
          voteCount: item.vote_count,
        };

    const isCurrentlySelecting = isSelecting && selectedItemId === itemInfo.id;

    return (
      <motion.button
        key={itemInfo.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: index * 0.05 }}
        onClick={() => !isSelecting && onSelectItem(item)}
        disabled={isSelecting}
        className={`w-full flex items-center gap-3 p-3 rounded-xl border transition-all ${
          isCurrentlySelecting
            ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
            : "border-gray-200 dark:border-gray-700 hover:border-purple-300 dark:hover:border-purple-600 hover:bg-purple-50/50 dark:hover:bg-purple-900/10"
        } ${isSelecting && !isCurrentlySelecting ? "opacity-50" : ""}`}
      >
        {/* Avatar/Image */}
        {isItemSpeaker ? (
          <Avatar className="w-10 h-10 flex-shrink-0">
            <AvatarImage src={itemInfo.image} alt={itemInfo.name} />
            <AvatarFallback className="text-sm font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
              {itemInfo.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
            </AvatarFallback>
          </Avatar>
        ) : (
          <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 overflow-hidden flex-shrink-0">
            {itemInfo.image ? (
              <Image
                src={itemInfo.image}
                alt={itemInfo.name}
                width={40}
                height={40}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-400">
                🎙
              </div>
            )}
          </div>
        )}

        {/* Info */}
        <div className="flex-1 text-left min-w-0">
          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
            {itemInfo.name}
          </p>
          {itemInfo.subtitle && (
            <p className="text-xs text-gray-500 truncate">
              {itemInfo.subtitle}
            </p>
          )}
          <p className="text-xs text-purple-600 dark:text-purple-400 mt-0.5">
            {itemInfo.voteCount} vote{itemInfo.voteCount !== 1 ? "s" : ""}
          </p>
        </div>

        {/* Select indicator */}
        <div className="flex-shrink-0">
          {isCurrentlySelecting ? (
            <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
          ) : (
            <ChevronRight className="w-4 h-4 text-gray-400" />
          )}
        </div>
      </motion.button>
    );
  };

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
          className="bg-white dark:bg-gray-900 rounded-2xl overflow-hidden shadow-2xl max-w-lg w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-end px-6 pt-4 flex-shrink-0">
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Completion View or Selection View */}
          {completedItem ? (
            renderCompletionView(false)
          ) : (
            <>
              {/* Speaker always left, Podcast always right */}
              <div className="flex items-center justify-center gap-3 py-4 px-6">
                {/* LEFT: Speaker or ? */}
                {voteType === "speaker" ? (
                  <Avatar className="w-14 h-14">
                    <AvatarImage src={votedItemInfo.image} alt={votedItemInfo.name} />
                    <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                      {votedItemInfo.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                ) : (
                  <div className="w-14 h-14 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                    <span className="text-2xl font-bold text-gray-400 dark:text-gray-500">?</span>
                  </div>
                )}

                {/* Blinker Arrow */}
                <BlinkerArrow size="lg" direction="right" duration={4000} />

                {/* RIGHT: Podcast or ? */}
                {voteType === "podcast" ? (
                  <div className="w-14 h-14 rounded-lg bg-gray-100 dark:bg-gray-800 overflow-hidden">
                    {votedItemInfo.image ? (
                      <Image
                        src={votedItemInfo.image}
                        alt={votedItemInfo.name}
                        width={56}
                        height={56}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl">
                        🎙
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                    <span className="text-2xl font-bold text-gray-400 dark:text-gray-500">?</span>
                  </div>
                )}
              </div>

              {/* ICE Context */}
              <div className="px-6 pb-4 text-center">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                  {ICE_CAMPAIGN_CONTEXT.headline}
                </h2>
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  {ICE_CAMPAIGN_CONTEXT.context}
                </p>
              </div>

              {/* Divider */}
              <div className="border-t border-gray-200 dark:border-gray-700" />

              {/* Content */}
              <div className="p-6 flex-1 overflow-y-auto">
                {/* Prompt */}
                <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">
                  {prompt}
                </h3>

                {/* Suggestions */}
                {hasNoSuggestions ? (
                  <div className="text-center py-8">
                    <p className="text-gray-500 dark:text-gray-400 mb-4">
                      You&apos;ve voted on all available options. Be the first to nominate more!
                    </p>
                    <Button
                      variant="outline"
                      onClick={onSkip}
                    >
                      Continue
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {availableSuggestions.map((item, index) => renderSuggestionItem(item, index))}
                  </div>
                )}

                {/* CTA text */}
                {!hasNoSuggestions && (
                  <p className="text-xs text-gray-500 dark:text-gray-400 text-center mt-4">
                    {ICE_CAMPAIGN_CONTEXT.cta}
                  </p>
                )}
              </div>

              {/* Footer */}
              {!hasNoSuggestions && (
                <div className="border-t border-gray-200 dark:border-gray-700 p-4">
                  <button
                    onClick={onSkip}
                    disabled={isSelecting}
                    className="w-full text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
                  >
                    Just share my vote
                  </button>
                </div>
              )}
            </>
          )}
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
        <div className="flex items-center justify-end px-4 pb-2 flex-shrink-0">
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Completion View or Selection View */}
        {completedItem ? (
          renderCompletionView(true)
        ) : (
          <>
            {/* Speaker always left, Podcast always right */}
            <div className="flex items-center justify-center gap-3 py-3 px-4">
              {/* LEFT: Speaker or ? */}
              {voteType === "speaker" ? (
                <Avatar className="w-12 h-12">
                  <AvatarImage src={votedItemInfo.image} alt={votedItemInfo.name} />
                  <AvatarFallback className="text-base font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                    {votedItemInfo.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                  </AvatarFallback>
                </Avatar>
              ) : (
                <div className="w-12 h-12 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                  <span className="text-xl font-bold text-gray-400 dark:text-gray-500">?</span>
                </div>
              )}

              {/* Blinker Arrow */}
              <BlinkerArrow size="md" direction="right" duration={4000} />

              {/* RIGHT: Podcast or ? */}
              {voteType === "podcast" ? (
                <div className="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-800 overflow-hidden">
                  {votedItemInfo.image ? (
                    <Image
                      src={votedItemInfo.image}
                      alt={votedItemInfo.name}
                      width={48}
                      height={48}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-400 text-xl">
                      🎙
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-12 h-12 rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 flex items-center justify-center">
                  <span className="text-xl font-bold text-gray-400 dark:text-gray-500">?</span>
                </div>
              )}
            </div>

            {/* ICE Context */}
            <div className="px-4 pb-3 text-center">
              <h2 className="text-base font-bold text-gray-900 dark:text-white mb-1">
                {ICE_CAMPAIGN_CONTEXT.headline}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                {ICE_CAMPAIGN_CONTEXT.context}
              </p>
            </div>

            {/* Divider */}
            <div className="border-t border-gray-200 dark:border-gray-700" />

            {/* Content */}
            <div className="px-4 py-4 flex-1 overflow-y-auto">
              {/* Prompt */}
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
                {prompt}
              </h3>

              {/* Suggestions */}
              {hasNoSuggestions ? (
                <div className="text-center py-6">
                  <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                    You&apos;ve voted on all available options. Be the first to nominate more!
                  </p>
                  <Button
                    variant="outline"
                    onClick={onSkip}
                    size="sm"
                  >
                    Continue
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {availableSuggestions.map((item, index) => renderSuggestionItem(item, index))}
                </div>
              )}

              {/* CTA text */}
              {!hasNoSuggestions && (
                <p className="text-xs text-gray-500 dark:text-gray-400 text-center mt-3">
                  {ICE_CAMPAIGN_CONTEXT.cta}
                </p>
              )}
            </div>

            {/* Footer */}
            {!hasNoSuggestions && (
              <div className="border-t border-gray-200 dark:border-gray-700 p-4 pb-safe">
                <button
                  onClick={onSkip}
                  disabled={isSelecting}
                  className="w-full text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
                >
                  Just share my vote
                </button>
              </div>
            )}
          </>
        )}
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && modalContent}
    </AnimatePresence>,
    portalContainer
  );
};
