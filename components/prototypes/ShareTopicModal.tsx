import React, { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { X, Copy, Check, Share2, ArrowLeft } from "lucide-react";

interface ShareTopicModalProps {
  isOpen: boolean;
  onClose: () => void;
  topicQuestion: string;
  topicTags?: string[];
  topicUrl: string;
  voteCount: number;
  topicType?: "topic" | "question";
  guestName?: string;
  guestXHandle?: string;
  podcastName?: string;
  podcastImageUrl?: string;
}

interface ShareOption {
  name: string;
  displayName?: string;
  icon: React.ReactNode;
  color: string;
  url?: string;
  action?: () => void;
}

const ShareTopicModal: React.FC<ShareTopicModalProps> = ({
  isOpen,
  onClose,
  topicQuestion,
  topicTags = [],
  topicUrl,
  voteCount,
  topicType = "topic",
  guestName,
  guestXHandle,
  podcastName,
  podcastImageUrl,
}) => {
  const [copied, setCopied] = useState(false);
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [selectedOption, setSelectedOption] = useState<ShareOption | null>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);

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

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(topicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  // Format X handle with @ prefix
  const formattedXHandle = guestXHandle
    ? (guestXHandle.startsWith("@") ? guestXHandle : `@${guestXHandle}`)
    : null;

  // Build the share message
  // Topics: "I'd like NAME to discuss TOPIC on PODCAST"
  // Questions: "I'd like to ask NAME on PODCAST: QUESTION"
  const buildMessage = (name: string, includeHandle: boolean) => {
    const displayName = includeHandle && formattedXHandle
      ? `${name} (${formattedXHandle})`
      : name;

    if (topicType === "question") {
      // Question format: "I'd like to ask NAME QUESTION on PODCAST"
      if (name && podcastName) {
        return `I'd like to ask ${displayName} ${topicQuestion} on ${podcastName}\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
      } else if (name) {
        return `I'd like to ask ${displayName} ${topicQuestion}\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
      }
      return `I'd like to ask: ${topicQuestion}\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
    } else {
      // Topic format: "I'd like NAME to discuss TOPIC on PODCAST"
      if (name && podcastName) {
        return `I'd like ${displayName} to discuss ${topicQuestion} on ${podcastName}\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
      } else if (name) {
        return `I'd like ${displayName} to discuss ${topicQuestion}\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
      }
      return `I'd like to see ${topicQuestion} discussed\n\n${topicUrl}\n\nPowered by @dlogosxyz`;
    }
  };

  // Share message (base version without X handle)
  const shareMessage = buildMessage(guestName || "", false);

  // Share message for X (includes nominee's X handle)
  const xShareMessage = formattedXHandle
    ? buildMessage(guestName || "", true)
    : shareMessage;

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
      url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(xShareMessage)}`,
    },
    {
      name: "Facebook",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
        </svg>
      ),
      color: "#1877F2",
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(topicUrl)}`,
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
      url: `https://t.me/share/url?url=${encodeURIComponent(topicUrl)}&text=${encodeURIComponent(shareMessage)}`,
    },
    {
      name: "More",
      icon: <Share2 className="w-5 h-5" />,
      color: "#7e7287",
      action: async () => {
        if (navigator.share) {
          try {
            await navigator.share({
              title: `Vote for this ${topicType}`,
              text: shareMessage,
              url: topicUrl,
            });
          } catch (err) {
            console.log("Share cancelled or failed:", err);
          }
        }
      },
    },
  ];

  const handleShareClick = async (option: ShareOption) => {
    // For native share, execute immediately without going to step 2
    if (option.action) {
      await option.action();
      return;
    }

    setSelectedOption(option);
    setCurrentStep(2);

    // Copy message to clipboard (use X-specific message for X platform)
    const messageToShare = option.name === "X" ? xShareMessage : shareMessage;
    try {
      await navigator.clipboard.writeText(messageToShare);
    } catch (err) {
      console.error("Failed to copy message:", err);
    }

    // Open platform after 2 seconds delay
    setTimeout(() => {
      if (option.url) {
        window.open(option.url, "_blank", "noopener,noreferrer");
      }
    }, 2000);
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

  // Topic Preview Header with podcast image
  const TopicHeader = ({ mobile = false }: { mobile?: boolean }) => (
    <div className={`${mobile ? "px-4 py-4" : "px-6 py-5"}`}>
      <div className="flex gap-4 items-start">
        {podcastImageUrl && (
          <img
            src={podcastImageUrl}
            alt={podcastName || "Podcast"}
            className={`${mobile ? "w-14 h-14" : "w-16 h-16"} rounded-xl object-cover flex-shrink-0 shadow-md`}
          />
        )}
        <div className="flex-1 min-w-0">
          {podcastName && (
            <p className={`${mobile ? "text-xs" : "text-sm"} font-medium text-muted-foreground mb-1`}>
              {podcastName}
            </p>
          )}
          <p className={`${mobile ? "text-sm" : "text-base"} font-semibold text-foreground line-clamp-2 leading-snug`}>
            &ldquo;{topicQuestion}&rdquo;
          </p>
          <p className={`${mobile ? "text-xs" : "text-sm"} text-primary font-medium mt-1.5`}>
            {voteCount.toLocaleString()} {voteCount === 1 ? "vote" : "votes"}
          </p>
        </div>
      </div>
    </div>
  );

  // Success Screen
  const SuccessScreen = ({ mobile = false }: { mobile?: boolean }) => (
    <div className={`flex flex-col items-center justify-center ${mobile ? "py-8 px-4" : "py-12 px-6"} flex-1`}>
      {/* Checkmark */}
      <div className="relative mb-6 w-16 h-16 flex items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-green-400/30 to-emerald-400/30 blur-xl" />
        <div className="relative z-10 w-12 h-12 rounded-full bg-green-500 flex items-center justify-center">
          <Check className="w-6 h-6 text-white" strokeWidth={3} />
        </div>
      </div>

      <h2 className={`font-bold text-foreground mb-2 ${mobile ? "text-xl" : "text-2xl"}`}>
        Ready to share!
      </h2>

      <p className="text-muted-foreground text-center max-w-sm text-sm">
        We&apos;ve copied the message to your clipboard.{" "}
        <span className="font-medium text-foreground">
          Just paste it into {selectedOption?.name}!
        </span>
      </p>
    </div>
  );

  // Opening platform indicator
  const OpeningIndicator = ({ mobile = false }: { mobile?: boolean }) => (
    <div className={`flex items-center justify-center gap-3 ${mobile ? "py-4 px-4" : "py-5 px-6"} bg-gray-50 dark:bg-dld-white/5 border-t border-gray-200 dark:border-dld-white/10`}>
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center"
        style={{ backgroundColor: selectedOption?.color, color: "white" }}
      >
        {selectedOption?.icon}
      </div>
      <span className="text-muted-foreground text-sm">
        Opening {selectedOption?.name}...{" "}
        <button
          onClick={() => {
            if (selectedOption?.url) {
              window.open(selectedOption.url, "_blank", "noopener,noreferrer");
            }
          }}
          className="text-primary hover:underline font-medium"
        >
          Click here if not opening
        </button>
      </span>
    </div>
  );

  // Share Options Grid
  const ShareOptionsGrid = ({ mobile = false }: { mobile?: boolean }) => (
    <div className={`grid grid-cols-3 gap-3 ${mobile ? "px-4" : ""}`}>
      {shareOptions.map((option) => (
        <button
          key={option.name}
          onClick={() => handleShareClick(option)}
          className={`flex flex-col items-center gap-2 ${mobile ? "p-3" : "p-4"} rounded-xl border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors`}
        >
          <div
            className={`${mobile ? "w-10 h-10" : "w-12 h-12"} rounded-full flex items-center justify-center`}
            style={{ backgroundColor: option.color, color: "white" }}
          >
            {option.icon}
          </div>
          <span className={`${mobile ? "text-xs" : "text-sm"} font-medium text-foreground`}>
            {option.displayName || option.name}
          </span>
        </button>
      ))}
    </div>
  );

  // Copy Link Section
  const CopyLinkSection = ({ mobile = false }: { mobile?: boolean }) => (
    <div className={`${mobile ? "px-4 py-3" : "px-6 py-4"} border-t border-gray-200 dark:border-dld-white/10`}>
      <label className="text-xs font-medium text-muted-foreground mb-2 block">
        Share link
      </label>
      <div className="flex gap-2">
        <div className="flex-1 px-3 py-2 bg-gray-50 dark:bg-dld-white/5 border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-foreground font-mono truncate">
          {topicUrl}
        </div>
        <Button
          onClick={handleCopyLink}
          variant="outline"
          size="sm"
          className="px-3"
        >
          {copied ? (
            <Check className="w-4 h-4 text-green-600" />
          ) : (
            <Copy className="w-4 h-4" />
          )}
        </Button>
      </div>
    </div>
  );

  const modalContent = (
    <div className="fixed inset-0 z-50 flex flex-col">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 dark:bg-black/60 transition-opacity"
        onClick={onClose}
      />

      {/* Desktop Modal */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <div
          className="bg-white dark:bg-[#0e0b16] border border-gray-200 dark:border-dld-white/10 rounded-2xl overflow-hidden shadow-2xl max-w-md w-full max-h-[90vh] pointer-events-auto relative flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-4 flex-shrink-0">
            {currentStep === 2 ? (
              <button
                onClick={handleBackClick}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <div className="w-5" />
            )}
            <h2 className="text-lg font-semibold text-foreground">{currentStep === 1 ? `Share your ${topicType}` : "Almost there!"}</h2>
            <button
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {currentStep === 1 ? (
            <div className="flex flex-col flex-1">
              {/* Topic Preview */}
              <TopicHeader />

              {/* Divider */}
              <div className="border-t border-gray-200 dark:border-dld-white/10" />

              {/* Content */}
              <div className="p-6 flex-1 overflow-y-auto">
                <h3 className="text-base font-semibold text-foreground mb-1">
                  Rally the community
                </h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Share this {topicType} so others can vote for it too
                </p>

                <ShareOptionsGrid />
              </div>

              {/* Copy Link */}
              <CopyLinkSection />
            </div>
          ) : (
            <div className="flex flex-col flex-1">
              <SuccessScreen />
              <OpeningIndicator />
            </div>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      <div
        className="sm:hidden fixed inset-x-0 bottom-0 bg-white dark:bg-[#0e0b16] border-t border-x border-gray-200 dark:border-dld-white/10 rounded-t-2xl shadow-2xl animate-in slide-in-from-bottom duration-300 pointer-events-auto max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
          <div className="w-10 h-1 bg-muted-foreground/30 rounded-full" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-2 flex-shrink-0">
          {currentStep === 2 ? (
            <button
              onClick={handleBackClick}
              className="text-muted-foreground hover:text-foreground transition-colors p-1"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <div className="w-7" />
          )}
          <h2 className="text-base font-semibold text-foreground">{currentStep === 1 ? `Share your ${topicType}` : "Almost there!"}</h2>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {currentStep === 1 ? (
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Topic Preview */}
            <TopicHeader mobile />

            {/* Divider */}
            <div className="border-t border-border" />

            {/* Content */}
            <div className="py-4 flex-1 overflow-y-auto">
              <h3 className="text-sm font-semibold text-foreground mb-1 px-4">
                Rally the community
              </h3>
              <p className="text-xs text-muted-foreground mb-4 px-4">
                Share this {topicType} so others can vote for it too
              </p>

              <ShareOptionsGrid mobile />
            </div>

            {/* Copy Link */}
            <CopyLinkSection mobile />
          </div>
        ) : (
          <div className="flex flex-col flex-1">
            <SuccessScreen mobile />
            <OpeningIndicator mobile />
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modalContent, portalContainer);
};

export default ShareTopicModal;
