import React, { useState } from "react";
import Link from "next/link";
import { ReloadIcon } from "@radix-ui/react-icons";
import { ExternalLink, Crown, Medal, Award, TrendingUp } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useKeyAmplifiers } from "@/hooks/useKeyAmplifiers";
import { useSignatureData } from "@/hooks/useSignatureData";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { getPublicFileUrl } from "@/utils/utils";
import { FanTooltip } from "@/components/FanTooltip";

interface KeyAmplifiersProps {
  petitionSlug: string;
}

export function KeyAmplifiers({ petitionSlug }: KeyAmplifiersProps) {
  const { userInfo } = useAuthState();
  const { keyAmplifiers, isLoading, error } = useKeyAmplifiers(petitionSlug);
  const { signatureData } = useSignatureData(petitionSlug);
  const [copied, setCopied] = useState(false);

  // State for tooltip hover management
  const [hoveredSignature, setHoveredSignature] = useState<string | null>(null);
  const [hoverTimeout, setHoverTimeout] = useState<NodeJS.Timeout | null>(null);
  const [isTooltipHovered, setIsTooltipHovered] = useState(false);
  const [isAvatarHovered, setIsAvatarHovered] = useState(false);

  const getUserReferralLink = (signatureData: any) => {
    if (!userInfo || !petitionSlug) return "";

    if (signatureData?.invite_code) {
      return `${window.location.origin}/petitions/${petitionSlug}?ref=${signatureData.invite_code}`;
    }

    return `${window.location.origin}/petitions/${petitionSlug}`;
  };

  const handleCopyReferralLink = () => {
    const referralLink = getUserReferralLink(signatureData);
    if (navigator.clipboard && referralLink) {
      navigator.clipboard.writeText(referralLink);
      setCopied(true);
      toast({
        title: "Referral link copied!",
        description: "Share this link to earn amplifier status",
      });

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

  // Hover handler functions for tooltip
  const handleAvatarMouseEnter = (signatureId: string) => {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
    }
    setIsAvatarHovered(true);
    setHoveredSignature(signatureId);
  };

  const handleAvatarMouseLeave = () => {
    setIsAvatarHovered(false);
    const timeout = setTimeout(() => {
      if (!isTooltipHovered) {
        setHoveredSignature(null);
      }
    }, 50);
    setHoverTimeout(timeout);
  };

  const handleTooltipMouseEnter = () => {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
    }
    setIsTooltipHovered(true);
  };

  const handleTooltipMouseLeave = () => {
    setIsTooltipHovered(false);
    if (!isAvatarHovered) {
      setHoveredSignature(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <ReloadIcon className="h-6 w-6 animate-spin" />
        <span className="ml-2">Loading amplifiers...</span>
      </div>
    );
  }

  if (keyAmplifiers.length === 0) {
    return (
      <div className="text-center py-8">
        <TrendingUp className="h-12 w-12 text-gray-400 mx-auto mb-4" />
        <p className="text-gray-600 dark:text-gray-400 text-lg font-medium mb-2">
          No amplifiers yet
        </p>
        <p className="text-gray-500 dark:text-gray-500 text-sm">
          When supporters share this petition and bring in new signatures, they&apos;ll appear here in the leaderboard.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-gray-600 dark:text-gray-400 mb-6">
        These supporters made a big difference by sharing the petition and helping it reach more people. Become a key amplifier by{" "}
        <button
          onClick={handleCopyReferralLink}
          className="underline hover:text-purple-600 dark:hover:text-purple-400 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-opacity-50 rounded"
        >
          sharing your unique link
        </button>{" "}
        with others!
      </p>

      <div className="grid grid-cols-1 gap-4">
        {keyAmplifiers.slice(0, 3).map((amplifier, index) => {
          const isFirst = index === 0;
          const isSecond = index === 1;
          const isThird = index === 2;

          let containerClasses = "relative rounded-lg p-4 transition-all duration-200 border";
          let borderClasses = "";
          let positionBadge = null;

          if (isFirst) {
            containerClasses += " bg-gradient-to-r from-yellow-400/10 to-amber-500/10";
            borderClasses = "border-yellow-400/50 shadow-lg shadow-yellow-400/10";
            positionBadge = (
              <div className="flex items-center gap-1 text-yellow-600 dark:text-yellow-300">
                <Crown className="h-4 w-4" />
                <span className="text-sm font-semibold">1st place</span>
              </div>
            );
          } else if (isSecond) {
            containerClasses += " bg-gradient-to-r from-slate-400/10 to-gray-400/10";
            borderClasses = "border-slate-300/50 shadow-lg shadow-slate-400/10";
            positionBadge = (
              <div className="flex items-center gap-1 text-slate-600 dark:text-slate-200">
                <Medal className="h-4 w-4" />
                <span className="text-sm font-semibold">2nd place</span>
              </div>
            );
          } else if (isThird) {
            containerClasses += " bg-gradient-to-r from-orange-600/10 to-amber-700/10";
            borderClasses = "border-orange-500/50 shadow-lg shadow-orange-500/10";
            positionBadge = (
              <div className="flex items-center gap-1 text-orange-600 dark:text-orange-300">
                <Award className="h-4 w-4" />
                <span className="text-sm font-semibold">3rd place</span>
              </div>
            );
          } else {
            containerClasses += " bg-gray-50/50 dark:bg-gray-800/20";
            borderClasses = "border-gray-200 dark:border-gray-700";
            positionBadge = (
              <span className="text-sm text-muted-foreground">{index + 1}th place</span>
            );
          }

          // Convert amplifier to signature-like object for tooltip
          const signatureForTooltip = {
            id: amplifier.signature_id,
            petition_id: "",
            signer_id: amplifier.signer_id,
            display_name: amplifier.display_name,
            signer_image: amplifier.signer_image,
            signer_x_handle: amplifier.signer_x_handle,
            amount: 0, // Amplifiers don't have amounts
            comment: `${amplifier.referral_count} referrals made`,
            is_public: true,
            created_at: amplifier.created_at,
            updated_at: amplifier.created_at
          } as any;

          return (
            <div
              key={amplifier.signature_id}
              className={`${containerClasses} ${borderClasses}`}
            >
              <div className="flex items-center gap-4">
                {/* Avatar */}
                <div
                  className="relative cursor-pointer"
                  onMouseEnter={() => handleAvatarMouseEnter(amplifier.signature_id)}
                  onMouseLeave={handleAvatarMouseLeave}
                >
                  <Avatar className="h-12 w-12 border border-gray-200 dark:border-gray-600 transition-transform hover:scale-110">
                    <AvatarImage
                      src={getPublicFileUrl(amplifier.signer_image) || undefined}
                      alt={amplifier.display_name}
                    />
                    <AvatarFallback className="bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-sm">
                      {amplifier.display_name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                  <FanTooltip
                    signature={signatureForTooltip}
                    isVisible={hoveredSignature === amplifier.signature_id}
                    onMouseEnter={handleTooltipMouseEnter}
                    onMouseLeave={handleTooltipMouseLeave}
                  />
                </div>

                {/* Name and Details */}
                <div className="flex-grow min-w-0">
                  <h4 className="text-foreground font-medium text-base mb-1 truncate">
                    {amplifier.display_name}
                  </h4>
                  <div className="flex items-center justify-between mb-1">
                    {positionBadge}
                    <div className="flex items-center gap-1 text-purple-600 dark:text-purple-400">
                      <TrendingUp className="h-4 w-4" />
                      <span className="text-sm font-medium">
                        {amplifier.referral_count} {amplifier.referral_count === 1 ? "referral" : "referrals"}
                      </span>
                    </div>
                  </div>
                  {amplifier.signer_x_handle && (
                    <Link
                      href={`https://x.com/${amplifier.signer_x_handle.replace("@", "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors text-sm inline-flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {amplifier.signer_x_handle}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  )}
                  {amplifier.comment && (
                    <p className="text-sm text-gray-600 dark:text-gray-400 mt-2 line-clamp-2">
                      &quot;{amplifier.comment}&quot;
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
} 
