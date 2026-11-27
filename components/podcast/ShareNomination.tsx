import React, { useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/atoms/button/Button";
import { Button as ShadcnButton } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { X, Copy, Check, ArrowLeft, Share2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { captureEvent } from "@/utils/analytics";
import { useShare, type SharePlatform } from "@/hooks/useShare";

import Image from "next/image";
interface ShareNominationProps {
  isOpen: boolean;
  onClose: () => void;
  guestName: string;
  podcastName: string;
  guestImage: string;
  podcastImage: string;
  nominationUrl: string;
  voteCount: number;
  customHeader?: string;
  guestHandle?: string;
  // Props for share tracking
  podcastId?: string;
  xHandle?: string;
  // Campaign integration
  campaignPageUrl?: string;
  onViewCampaign?: () => void;
  campaignShareMessage?: string;
  // What type of single vote this is (if set, shows "Share later" instead of "View Campaign Page")
  singleVoteType?: "speaker" | "podcast" | null;
}

interface ShareOption {
  name: string;
  displayName?: string;
  icon: React.ReactNode;
  color: string;
  url?: string;
}

const ShareNomination: React.FC<ShareNominationProps> = ({
  isOpen,
  onClose,
  guestName,
  podcastName,
  guestImage,
  podcastImage,
  nominationUrl,
  voteCount,
  customHeader = "Share this nomination",
  guestHandle,
  podcastId,
  xHandle,
  campaignPageUrl,
  onViewCampaign,
  campaignShareMessage,
  singleVoteType,
}) => {
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [selectedOption, setSelectedOption] = useState<ShareOption | null>(null);
  const hasTrackedModalViewRef = React.useRef(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

  const guestDisplay = guestHandle ? `${guestName} (${guestHandle})` : guestName;

  // Canonical @-prefixed handle for share tracking
  const shareHandle = (() => {
    const h = xHandle || guestHandle || "";
    return h.startsWith("@") ? h : (h ? `@${h}` : "@unknown");
  })();

  // Capture share modal open event
  React.useEffect(() => {
    if (hasTrackedModalViewRef.current) return;
    if (!isOpen) return;
    if (!guestName || !podcastName || !nominationUrl) return;

    captureEvent("podcast_v1:share_nomination_modal_view", {
      guest_name: guestName,
      podcast_name: podcastName,
      nomination_url: nominationUrl,
      vote_count: voteCount,
      source: "share_nomination",
    });
    hasTrackedModalViewRef.current = true;
  }, [isOpen, guestName, podcastName, nominationUrl, voteCount]);

  // Create portal container on mount
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setPortalContainer(document.body);
    }
  }, []);

  // Reset to step 1 when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setSelectedOption(null);
    }
  }, [isOpen]);

  // Share message - use campaign message if provided
  const shareMessage = campaignShareMessage
    ? `${campaignShareMessage}\n\n${nominationUrl}\n\nPowered by @dlogosxyz`
    : `Help get ${guestDisplay} on ${podcastName}! ${voteCount.toLocaleString()} people are already supporting this nomination. Let's make it happen!\n\n${nominationUrl}\n\nPowered by @dlogosxyz`;

  // Message without URL for platforms that add URL separately (e.g., Telegram)
  const shareMessageWithoutUrl = campaignShareMessage
    ? `${campaignShareMessage}\n\nPowered by @dlogosxyz`
    : `Help get ${guestDisplay} on ${podcastName}! ${voteCount.toLocaleString()} people are already supporting this nomination. Let's make it happen!\n\nPowered by @dlogosxyz`;

  // THE share chokepoint — performs the action AND fires share_v1:guest_share AND
  // writes the durable nomination_shares row. `text` is the base message without
  // the URL (the hook appends the canonical URL per platform).
  const { share, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: podcastId || "unknown",
      nomineeXHandle: shareHandle,
      podcastName,
      nomineeName: guestName,
      voteCount,
    },
    surface: "legacy",
    url: nominationUrl,
    text: shareMessageWithoutUrl,
  });

  const handleCopyLink = async () => {
    await share("copy_link");
  };

  // Share options
  const shareOptions: ShareOption[] = [
      {
        name: "X",
        icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        ),
        color: "#000000",
      url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareMessage)}`,
      },
      {
        name: "Facebook",
        icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
          </svg>
        ),
        color: "#1877F2",
        url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(nominationUrl)}`,
      },
      {
        name: "WhatsApp",
        icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
        ),
        color: "#25D366",
      url: `https://wa.me/?text=${encodeURIComponent(shareMessage)}`,
      },
      {
        name: "Text",
        icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z" />
          </svg>
        ),
        color: "#34C759",
        url: `sms:&body=${encodeURIComponent(shareMessage)}`,
      },
    {
      name: "Telegram",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      ),
      color: "#0088CC",
      url: `https://t.me/share/url?url=${encodeURIComponent(nominationUrl)}&text=${encodeURIComponent(shareMessageWithoutUrl)}`,
    },
    {
      name: "More",
      icon: <Share2 className="w-5 h-5" />,
      color: "#7e7287",
    },
  ];

  // Map option names to platform codes for tracking
  const platformMap: Record<string, SharePlatform> = {
    "X": "x",
    "Facebook": "facebook",
    "WhatsApp": "whatsapp",
    "Telegram": "telegram",
    "Text": "text",
    "More": "native",
  };

  const handleShareClick = async (option: ShareOption) => {
    // Canonical guest-share via the chokepoint: performs the platform action,
    // fires share_v1:guest_share, and writes the durable nomination_shares row.
    const platform = platformMap[option.name] ?? "native";
    await share(platform);

    // For native share, the chokepoint already invoked the native sheet — don't
    // go to step 2.
    if (platform === "native") {
      return;
    }

    // The chokepoint already opened the platform intent above; show the step-2
    // success screen and copy the full pre-written message so the user can paste.
    setSelectedOption(option);
    setCurrentStep(2);

    // Copy message to clipboard
    try {
      await navigator.clipboard.writeText(shareMessage);
    } catch (err) {
      console.error("Failed to copy message:", err);
    }
  };

  const handleBackClick = () => {
    setCurrentStep(1);
    setSelectedOption(null);
  };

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

  // Handle ESC key to close modal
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

  // Shared header component with speaker -> podcast visual
  const NominationHeader = ({ mobile = false }: { mobile?: boolean }) => {
    const avatarSize = mobile ? "w-14 h-14" : "w-16 h-16";

    return (
      <div className={`flex items-center justify-center gap-3 ${mobile ? "py-4" : "py-6"}`}>
        {/* Guest Avatar with Gold Ring */}
        <div className="relative">
          {/* Gold glow */}
          <div className="absolute -inset-1 rounded-full opacity-40 blur-md bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
          {/* Gold ring */}
          <div className="relative rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
            <div className="rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
              <Avatar className={avatarSize}>
                <AvatarImage src={guestImage} alt={guestName} />
                <AvatarFallback className="text-lg font-bold bg-gradient-to-br from-purple-500 to-blue-600 text-white">
                  {guestName.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                </AvatarFallback>
              </Avatar>
            </div>
          </div>
        </div>

        {/* Blinker Arrow */}
        <BlinkerArrow size={mobile ? "md" : "lg"} direction="right" duration={4000} />

        {/* Podcast Avatar with V3 Purple Gradient Ring */}
        <div className="relative">
          {/* Purple glow */}
          <div className="absolute -inset-1 rounded-xl opacity-40 blur-md" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }} />
          {/* Purple gradient ring */}
          <div className="relative rounded-xl p-[2px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
            <div className="rounded-lg bg-white dark:bg-[#0e0b16] p-[2px]">
              <div className={`relative ${avatarSize} rounded-lg overflow-hidden`}>
                {podcastImage ? (
                  <Image
                    src={podcastImage}
                    alt={podcastName}
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400 text-2xl bg-gray-100 dark:bg-dld-white/[0.03]">
                    🎙
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Step 2: Success screen
  const SuccessScreen = ({ mobile = false }: { mobile?: boolean }) => (
    <motion.div 
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -50 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`flex flex-col items-center justify-center ${mobile ? "py-8 px-4" : "py-12 px-6"} flex-1`}
    >
      {/* Checkmark with glowing gradient ring */}
      <motion.div 
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, delay: 0.1, ease: "easeOut" }}
        className="relative mb-8 w-20 h-20 flex items-center justify-center"
      >
        {/* Outer glow */}
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-blue-400/30 via-purple-400/20 to-pink-400/30 blur-xl" />
        
        {/* Gradient ring - animated rotation */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 20, repeat: Infinity, ease: "linear" }}
          className="absolute inset-0"
        >
          <svg className="w-full h-full" viewBox="0 0 80 80">
            {/* Gradient ring with dots effect */}
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="url(#successGradient)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="6 8"
            />
            <defs>
              <linearGradient id="successGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#60A5FA" />
                <stop offset="50%" stopColor="#A78BFA" />
                <stop offset="100%" stopColor="#F472B6" />
              </linearGradient>
            </defs>
          </svg>
        </motion.div>

        {/* Static background ring */}
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 80 80">
          <circle
            cx="40"
            cy="40"
            r="36"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="text-gray-300 dark:text-dld-white/10"
          />
        </svg>
          
        {/* Center checkmark */}
        <motion.div 
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.3, delay: 0.3, type: "spring", stiffness: 200 }}
          className="relative z-10"
        >
          <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center shadow-lg">
            <Check className="w-6 h-6 text-gray-900" strokeWidth={3} />
          </div>
        </motion.div>
      </motion.div>

      {/* Title */}
      <motion.h2 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.2 }}
        className={`font-bold text-gray-900 dark:text-white mb-3 ${mobile ? "text-2xl" : "text-3xl"}`}
      >
        Your post is ready!
      </motion.h2>

      {/* Subtitle */}
      <motion.p 
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.3 }}
        className="text-gray-500 dark:text-gray-400 text-center max-w-sm"
      >
        We&apos;ve copied a pre-written message about this nomination to your clipboard.{" "}
        <span className="font-semibold text-gray-700 dark:text-gray-200">
          Just paste it into {selectedOption?.name}!
        </span>
      </motion.p>
    </motion.div>
  );

  // Opening platform indicator
  const OpeningIndicator = ({ mobile = false }: { mobile?: boolean }) => (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.4 }}
      className={`flex items-center justify-center gap-3 ${mobile ? "py-4 px-4" : "py-5 px-6"} bg-gray-100 dark:bg-dld-white/5 border-t border-gray-200 dark:border-dld-white/10`}
    >
      {/* Platform icon with pulse animation */}
      <motion.div
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        className="w-10 h-10 rounded-full flex items-center justify-center border-2 border-gray-200 dark:border-dld-white/15"
        style={{ backgroundColor: selectedOption?.color, color: "white" }}
      >
        {selectedOption?.icon}
      </motion.div>

      {/* Text */}
      <span className="text-gray-500 dark:text-gray-400">
        Opening {selectedOption?.name}...{" "}
        <button
          onClick={() => {
            if (selectedOption?.url) {
              window.open(selectedOption.url, "_blank", "noopener,noreferrer");
            }
          }}
          className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
        >
          Not opening? Click here
        </button>
      </span>
    </motion.div>
  );

  const modalContent = (
    <div className="fixed inset-0 z-[100] flex flex-col">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 dark:bg-black/60 dark:backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <div
          className="bg-white dark:bg-[#0e0b16] dark:backdrop-blur-sm border border-gray-200 dark:border-dld-white/10 rounded-2xl overflow-hidden shadow-2xl max-w-md w-full max-h-[85vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-4 flex-shrink-0">
            {currentStep === 2 ? (
              <button
                onClick={handleBackClick}
                className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="w-5" />
            )}
            <button
              onClick={onClose}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <AnimatePresence mode="wait">
            {currentStep === 1 ? (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -50 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="flex flex-col flex-1"
              >
              {/* Speaker -> Podcast Visual */}
              <NominationHeader />

              {/* Names */}
              <div className="text-center px-6 pb-4">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-900 dark:text-white">{guestName}</span>
                  {" → "}
                  <span className="font-medium text-gray-900 dark:text-white">{podcastName}</span>
                </p>
                <p className="text-xs text-purple-600 dark:text-purple-400 mt-1">
                  {voteCount.toLocaleString()} {voteCount === 1 ? "vote" : "votes"}
                  </p>
                </div>

              {/* Divider */}
              <div className="border-t border-gray-200 dark:border-dld-white/10" />

              {/* Content */}
              <div className="p-6 flex-1 overflow-y-auto custom-scrollbar">
                {/* Title */}
                <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                  Spread the word
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-5">
                  We&apos;ve crafted a share message for you. Pick a platform and we&apos;ll copy it to your clipboard, ready to paste.
                </p>

                {/* Share Options Grid */}
                <div className="grid grid-cols-3 gap-3 mb-6">
                  {shareOptions.map((option, index) => (
                    <motion.button
                        key={option.name}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: index * 0.05 }}
                        onClick={() => handleShareClick(option)}
                      className="flex flex-col items-center gap-2 p-4 rounded-xl border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-all hover:scale-105"
                    >
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: option.color, color: "white" }}
                      >
                            {option.icon}
                          </div>
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        {option.displayName || option.name}
                      </span>
                    </motion.button>
                    ))}
                </div>

                {/* Copy Link Section */}
                <div className="border-t border-gray-200 dark:border-dld-white/10 pt-4">
                  <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2 block">
                    Your unique nomination link
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-1 px-3 py-2.5 bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-600 dark:text-gray-300 font-mono truncate">
                      {nominationUrl}
                    </div>
                    <ShadcnButton
                      onClick={handleCopyLink}
                      variant="outline"
                      size="sm"
                      className="px-4 h-auto"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-green-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </ShadcnButton>
                  </div>
                </div>

                {/* View Campaign Page / Share Later Button */}
                {campaignPageUrl && (
                  <div className="pt-4">
                    <ShadcnButton
                      onClick={() => {
                        if (singleVoteType) {
                          // Single vote - just close modal to continue nominating
                          onClose();
                        } else if (onViewCampaign) {
                          onViewCampaign();
                        } else {
                          window.open(campaignPageUrl, "_blank", "noopener,noreferrer");
                        }
                      }}
                      variant="secondary"
                      className="w-full"
                    >
                      {singleVoteType === "speaker"
                        ? "Share later. Nominate more voices."
                        : singleVoteType === "podcast"
                        ? "Share later. Nominate more shows."
                        : "View Campaign Page"}
                    </ShadcnButton>
                  </div>
                )}
              </div>
              </motion.div>
            ) : (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 50 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 50 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="flex flex-col flex-1"
              >
                {/* Success Screen */}
                <SuccessScreen />
                
                {/* Opening Indicator */}
                <OpeningIndicator />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Mobile Drawer */}
      <div
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#0e0b16] dark:backdrop-blur-sm border-t border-x border-gray-200 dark:border-dld-white/10 rounded-t-2xl shadow-2xl animate-in slide-in-from-bottom duration-300 pointer-events-auto max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-gray-300 dark:bg-dld-white/10 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-2 flex-shrink-0">
          {currentStep === 2 ? (
            <button
              onClick={handleBackClick}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="w-7" />
          )}
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <AnimatePresence mode="wait">
          {currentStep === 1 ? (
            <motion.div
              key="mobile-step1"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -50 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="flex flex-col flex-1"
            >
              {/* Speaker -> Podcast Visual */}
              <NominationHeader mobile />

              {/* Names */}
              <div className="text-center px-4 pb-3">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-900 dark:text-white">{guestName}</span>
                  {" → "}
                  <span className="font-medium text-gray-900 dark:text-white">{podcastName}</span>
                </p>
                <p className="text-xs text-purple-600 dark:text-purple-400 mt-1">
                  {voteCount.toLocaleString()} {voteCount === 1 ? "vote" : "votes"}
                </p>
              </div>

              {/* Divider */}
              <div className="border-t border-gray-200 dark:border-dld-white/10" />

              {/* Content */}
              <div className="px-4 py-4 flex-1 overflow-y-auto custom-scrollbar">
                {/* Title */}
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  Spread the word
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
                  We&apos;ve crafted a share message for you. Pick a platform and we&apos;ll copy it to your clipboard, ready to paste.
                </p>

                {/* Share Options Grid */}
                <div className="grid grid-cols-3 gap-3 mb-4">
                  {shareOptions.map((option, index) => (
                    <motion.button
                      key={option.name}
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: index * 0.04 }}
                      onClick={() => handleShareClick(option)}
                      className="flex flex-col items-center gap-2 p-3 rounded-xl border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-all active:scale-95"
                    >
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: option.color, color: "white" }}
                      >
                        {option.icon}
                      </div>
                      <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        {option.displayName || option.name}
                      </span>
                    </motion.button>
                  ))}
                </div>

                {/* Copy Link Section */}
                <div className="border-t border-gray-200 dark:border-dld-white/10 pt-4">
                  <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2 block">
                    Your unique nomination link
                  </label>
                  <div className="flex gap-2">
                    <div className="flex-1 px-3 py-2.5 bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-600 dark:text-gray-300 font-mono truncate">
                      {nominationUrl}
                    </div>
                    <ShadcnButton
                      onClick={handleCopyLink}
                      variant="outline"
                      size="sm"
                      className="px-4 h-auto"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-green-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </ShadcnButton>
                  </div>
                </div>

                {/* View Campaign Page / Share Later Button */}
                {campaignPageUrl && (
                  <div className="pt-4">
                    <ShadcnButton
                      onClick={() => {
                        if (singleVoteType) {
                          // Single vote - just close modal to continue nominating
                          onClose();
                        } else if (onViewCampaign) {
                          onViewCampaign();
                        } else {
                          window.open(campaignPageUrl, "_blank", "noopener,noreferrer");
                        }
                      }}
                      variant="secondary"
                      className="w-full"
                    >
                      {singleVoteType === "speaker"
                        ? "Share later. Nominate more voices."
                        : singleVoteType === "podcast"
                        ? "Share later. Nominate more shows."
                        : "View Campaign Page"}
                    </ShadcnButton>
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="mobile-step2"
              initial={{ opacity: 0, x: 50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="flex flex-col flex-1"
            >
              {/* Success Screen */}
              <SuccessScreen mobile />
              
              {/* Opening Indicator */}
              <OpeningIndicator mobile />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  return createPortal(modalContent, portalContainer);
};

export default ShareNomination;
