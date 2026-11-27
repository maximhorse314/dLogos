"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, Copy, Check, ExternalLink, Sparkles } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/atoms/typography/Text";
import type { SignalGuest, SignalThread, SharePlatform, ShareTone } from "./types";
import { formatEngagement } from "./data";

interface SignalShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  thread: SignalThread;
  guests: SignalGuest[];
  selectedGuestId?: string;
  totalEndorsements: number;
  userSupporterNumber?: number | null;
}

const PLATFORM_OPTIONS: { value: SharePlatform; label: string; icon: React.ReactNode; color: string }[] = [
  {
    value: "x",
    label: "X / Twitter",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
    color: "bg-black hover:bg-gray-800",
  },
  {
    value: "reddit",
    label: "Reddit",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm6.67-10a1.46 1.46 0 00-2.47-1 7.12 7.12 0 00-3.85-1.23L13 6.65l2.14.45a1 1 0 10.13-.61L12.82 6a.31.31 0 00-.37.24l-.74 3.47a7.14 7.14 0 00-3.9 1.23 1.46 1.46 0 10-1.61 2.39 2.87 2.87 0 000 .44c0 2.24 2.61 4.06 5.83 4.06s5.83-1.82 5.83-4.06a2.87 2.87 0 000-.44 1.46 1.46 0 00.81-1.33z" />
      </svg>
    ),
    color: "bg-orange-500 hover:bg-orange-600",
  },
  {
    value: "facebook",
    label: "Facebook",
    icon: (
      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
    color: "bg-blue-600 hover:bg-blue-700",
  },
  {
    value: "copy",
    label: "Copy Link",
    icon: <Copy className="w-5 h-5" />,
    color: "bg-gray-600 hover:bg-gray-700",
  },
];

const TONE_OPTIONS: { value: ShareTone; label: string; description: string }[] = [
  { value: "thoughtful", label: "Thoughtful", description: "Informative and considered" },
  { value: "excited", label: "Excited", description: "Enthusiastic and engaging" },
  { value: "professional", label: "Professional", description: "Formal and data-driven" },
];

export function SignalShareModal({
  isOpen,
  onClose,
  thread,
  guests,
  selectedGuestId,
  totalEndorsements,
  userSupporterNumber,
}: SignalShareModalProps) {
  const [platform, setPlatform] = useState<SharePlatform>("x");
  const [tone, setTone] = useState<ShareTone>("excited");
  const [customMessage, setCustomMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const selectedGuest = selectedGuestId
    ? guests.find((g) => g.id === selectedGuestId)
    : null;

  const topGuests = guests.slice(0, 5);

  // Generate share message based on tone and context
  const generatedMessage = useMemo(() => {
    const topGuestsList = topGuests
      .map((g, i) => `${i + 1}. ${g.name}`)
      .join("\n");

    const templates: Record<ShareTone, string> = {
      thoughtful: selectedGuest
        ? `${selectedGuest.name} is the #${selectedGuest.rank} most-requested guest for ${thread.podcast.name}, according to ${formatEngagement(totalEndorsements)} fans.

Why now: ${selectedGuest.whyNow}

See the full community synthesis:`
        : `What ${formatEngagement(thread.engagementStats.replies)} replies to @${thread.authorHandle.replace("@", "")}'s thread reveal about who should appear on ${thread.podcast.name}:

${topGuestsList}

Community-driven podcast guest discovery:`,

      excited: selectedGuest
        ? `🔥 ${selectedGuest.name} is what the people want!

#${selectedGuest.rank} most-requested on ${thread.podcast.name}
${formatEngagement(selectedGuest.voteCount)} votes and counting

I'm supporter #${userSupporterNumber || "XXX"} — join us!`
        : `🎙️ The community has spoken! Top 5 guests fans want on ${thread.podcast.name}:

${topGuests.map((g, i) => `${["🥇", "🥈", "🥉", "4️⃣", "5️⃣"][i]} ${g.name}`).join("\n")}

${formatEngagement(totalEndorsements)} fans can't be wrong!`,

      professional: selectedGuest
        ? `Community signal analysis for ${thread.podcast.name}:

${selectedGuest.name} — Rank #${selectedGuest.rank}
• ${formatEngagement(selectedGuest.mentionCount)} organic mentions
• ${formatEngagement(selectedGuest.voteCount)} community votes
• Platform breakdown: X ${selectedGuest.platformBreakdown.x}% | Reddit ${selectedGuest.platformBreakdown.reddit}% | YT ${selectedGuest.platformBreakdown.youtube}%

Full data:`
        : `Podcast Guest Demand Report — ${thread.podcast.name}

Based on ${formatEngagement(thread.engagementStats.replies)} replies to viral thread:

${topGuests.map((g) => `• ${g.name}: ${formatEngagement(g.mentionCount)} mentions, ${formatEngagement(g.voteCount)} votes`).join("\n")}

Total endorsements: ${formatEngagement(totalEndorsements)}`,
    };

    return templates[tone];
  }, [tone, selectedGuest, topGuests, thread, totalEndorsements, userSupporterNumber]);

  const shareUrl = `https://dlogos.xyz/signal/${thread.id}${selectedGuestId ? `?guest=${selectedGuestId}` : ""}`;

  const finalMessage = customMessage || generatedMessage;
  const characterCount = finalMessage.length;
  const maxCharacters = platform === "x" ? 280 : 500;
  const isOverLimit = characterCount > maxCharacters;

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

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setCustomMessage("");
      setCopied(false);
    }
  }, [isOpen]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(`${finalMessage}\n\n${shareUrl}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = () => {
    const encodedMessage = encodeURIComponent(finalMessage);
    const encodedUrl = encodeURIComponent(shareUrl);

    let shareLink = "";
    switch (platform) {
      case "x":
        shareLink = `https://twitter.com/intent/tweet?text=${encodedMessage}&url=${encodedUrl}`;
        break;
      case "reddit":
        shareLink = `https://reddit.com/submit?url=${encodedUrl}&title=${encodedMessage.split("\n")[0]}`;
        break;
      case "facebook":
        shareLink = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedMessage}`;
        break;
      case "copy":
        handleCopy();
        return;
    }

    window.open(shareLink, "_blank", "noopener,noreferrer");
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-xl bg-white dark:bg-gray-900 rounded-2xl shadow-2xl overflow-hidden">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="p-6 pb-4 border-b border-gray-200 dark:border-gray-800">
          <Text className="text-gray-900 dark:text-white font-bold text-xl">
            Share to {platform === "x" ? "X" : platform === "copy" ? "Clipboard" : platform.charAt(0).toUpperCase() + platform.slice(1)}
          </Text>
          <Text className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            {selectedGuest
              ? `Share ${selectedGuest.name}'s demand signal`
              : "Share the community synthesis"}
          </Text>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          {/* Platform Selection */}
          <div className="space-y-2">
            <Text className="text-gray-700 dark:text-gray-300 text-sm font-medium">
              Platform
            </Text>
            <div className="flex gap-2">
              {PLATFORM_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setPlatform(opt.value)}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 rounded-lg text-white transition-all",
                    opt.color,
                    platform === opt.value
                      ? "ring-2 ring-offset-2 ring-purple-500"
                      : "opacity-70 hover:opacity-100"
                  )}
                >
                  {opt.icon}
                  <span className="text-sm font-medium hidden sm:inline">
                    {opt.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Tone Selection */}
          <div className="space-y-2">
            <Text className="text-gray-700 dark:text-gray-300 text-sm font-medium">
              Tone
            </Text>
            <div className="flex gap-2">
              {TONE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setTone(opt.value);
                    setCustomMessage(""); // Reset custom message when tone changes
                  }}
                  className={cn(
                    "flex-1 px-3 py-2 rounded-lg border transition-all text-sm",
                    tone === opt.value
                      ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300"
                      : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-purple-300"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Message Preview/Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Text className="text-gray-700 dark:text-gray-300 text-sm font-medium">
                Your Message
              </Text>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setCustomMessage("")}
                className="text-xs text-purple-600 hover:text-purple-700"
              >
                <Sparkles className="w-3 h-3 mr-1" />
                Regenerate
              </Button>
            </div>
            <Textarea
              value={customMessage || generatedMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="min-h-[140px] bg-gray-50 dark:bg-gray-800 resize-none"
            />
            <div className="flex items-center justify-between text-xs">
              <span
                className={cn(
                  isOverLimit ? "text-red-500" : "text-gray-400"
                )}
              >
                {characterCount}/{maxCharacters} characters
              </span>
              <span className="text-gray-400">
                + link will be appended
              </span>
            </div>
          </div>

          {/* URL Preview */}
          <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 truncate">
                <ExternalLink className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">{shareUrl}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCopy}
                className="flex-shrink-0"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-green-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 pt-0">
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={onClose}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button
              onClick={handleShare}
              disabled={isOverLimit}
              className={cn(
                "flex-1 font-bold",
                platform === "x" && "bg-black hover:bg-gray-800",
                platform === "reddit" && "bg-orange-500 hover:bg-orange-600",
                platform === "facebook" && "bg-blue-600 hover:bg-blue-700",
                platform === "copy" && "bg-gray-600 hover:bg-gray-700"
              )}
            >
              {platform === "copy" ? (
                <>
                  {copied ? (
                    <Check className="w-4 h-4 mr-2" />
                  ) : (
                    <Copy className="w-4 h-4 mr-2" />
                  )}
                  {copied ? "Copied!" : "Copy to Clipboard"}
                </>
              ) : (
                <>Share to {platform === "x" ? "X" : platform.charAt(0).toUpperCase() + platform.slice(1)}</>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SignalShareModal;
