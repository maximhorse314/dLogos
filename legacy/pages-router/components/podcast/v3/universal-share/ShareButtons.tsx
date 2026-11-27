"use client";

import { Copy, Check, Share2, Send } from "lucide-react";
import { useShare } from "@/hooks/useShare";
import type { ShareTarget } from "@/hooks/useShare";
import type { SharePlatform as CanonicalSharePlatform, ShareSurface } from "@/hooks/useShare";

type SharePlatform = "x" | "whatsapp" | "facebook" | "telegram" | "copy" | "native";

// Local button labels → canonical SharePlatform understood by the share chokepoint.
const CANONICAL: Record<SharePlatform, CanonicalSharePlatform> = {
  x: "x",
  whatsapp: "whatsapp",
  facebook: "facebook",
  telegram: "telegram",
  copy: "copy_link",
  native: "native",
};

interface ShareButtonsProps {
  shareUrl: string;
  shareText: string;
  /** What is being shared — drives the share_v1:* event. */
  target: ShareTarget;
  /** Where this share row lives (PostHog `surface`). */
  surface: ShareSurface;
  platforms?: SharePlatform[];
  size?: "sm" | "md";
  onCopied?: () => void;
}

const sizeStyles = {
  sm: "w-10 h-10",
  md: "w-11 h-11",
};

const platformStyles: Record<SharePlatform, string> = {
  x: "bg-gray-900 dark:bg-white text-white dark:text-gray-900",
  whatsapp: "bg-[#25D366] text-white",
  facebook: "bg-[#1877F2] text-white",
  telegram: "bg-[#0088CC] text-white",
  copy: "bg-gray-100 dark:bg-dld-white/5 text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-dld-white/10",
  native: "bg-dld-violet/15 text-dld-violet",
};

export function ShareButtons({
  shareUrl,
  shareText,
  target,
  surface,
  platforms = ["x", "whatsapp", "copy", "native"],
  size = "md",
  onCopied,
}: ShareButtonsProps) {
  // Mechanics + share_v1:* tracking both happen in the chokepoint.
  const { share, copied, canNativeShare } = useShare({ target, surface, url: shareUrl, text: shareText });

  const handleClick = async (platform: SharePlatform) => {
    await share(CANONICAL[platform]);
    if (platform === "copy") onCopied?.();
  };

  const renderContent = (platform: SharePlatform) => {
    switch (platform) {
      case "x":
        return <span className="font-bold text-sm">{"\ud835\udd4f"}</span>;
      case "whatsapp":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
        );
      case "facebook":
        return <span className="font-bold text-base">f</span>;
      case "telegram":
        return <Send className="w-4 h-4" />;
      case "copy":
        return copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />;
      case "native":
        return <Share2 className="w-4 h-4" />;
    }
  };

  return (
    <div className="flex items-center gap-2.5">
      {platforms.map((platform) => {
        if (platform === "native" && !canNativeShare) return null;

        return (
          <button
            key={platform}
            onClick={() => handleClick(platform)}
            className={`rounded-full flex items-center justify-center text-sm transition-colors ${sizeStyles[size]} ${platformStyles[platform]}`}
          >
            {renderContent(platform)}
          </button>
        );
      })}
    </div>
  );
}
