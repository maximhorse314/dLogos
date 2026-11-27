"use client";

import React, { useState } from "react";
import { Copy, Check } from "lucide-react";
import { CampaignShareModal } from "./CampaignShareModal";
import { SHARE_PLATFORMS, SharePlatform } from "./campaignShareUtils";
import { toast } from "@/components/ui/use-toast";

interface CampaignInlineShareProps {
  campaignSlug: string;
  campaignTitle: string;
  inviteCode?: string;
}

export function CampaignInlineShare({
  campaignSlug,
  campaignTitle,
  inviteCode,
}: CampaignInlineShareProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [initialPlatform, setInitialPlatform] = useState<SharePlatform>("x");
  const [copied, setCopied] = useState(false);

  const handlePlatformClick = (platformId: SharePlatform) => {
    setInitialPlatform(platformId);
    setIsModalOpen(true);
  };

  // Generate unique referral link
  const referralLink = inviteCode
    ? `${typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz"}/petitions/${campaignSlug}?ref=${inviteCode}`
    : null;

  const handleCopyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      toast({
        title: "Link copied!",
        description: "Share it with friends to spread the word",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  return (
    <>
      <div className="mt-4">
        {/* Platform buttons */}
        <div className="flex justify-center gap-2">
          {SHARE_PLATFORMS.map((platform) => {
            const Icon = platform.icon;

            return (
              <button
                key={platform.id}
                onClick={() => handlePlatformClick(platform.id)}
                className={`
                  flex flex-col items-center gap-1 px-3 py-2 rounded-xl transition-all duration-200
                  ${platform.bgHover}
                `}
              >
                <div className={platform.color}>
                  <Icon />
                </div>
                <span className="font-dm-sans text-[10px] text-gray-600 dark:text-gray-400">
                  {platform.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Your unique link - only show if user has signed */}
        {referralLink && (
          <div className="mt-4 flex items-center justify-center gap-3">
            <span className="font-dm-sans text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
              Your unique link
            </span>
            <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-gray-800 rounded-lg px-2.5 py-1.5">
              <span className="text-xs text-gray-600 dark:text-gray-300 font-mono">
                ?ref={inviteCode}
              </span>
              <button
                onClick={handleCopyLink}
                className="p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
                aria-label="Copy link"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-green-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Share Modal */}
      <CampaignShareModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        campaignSlug={campaignSlug}
        campaignTitle={campaignTitle}
        initialPlatform={initialPlatform}
      />
    </>
  );
}
