import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { ExternalLink, Crown, Medal, Award, TrendingUp, Info, Copy, Check } from "lucide-react";
import { TweetPreviewBox } from "@/components/share/TweetPreviewBox";
import { HighlightTweet } from "@/components/HighlightTweet";
import { Petition } from "@/interfaces/petition";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useKeyAmplifiers } from "@/hooks/useKeyAmplifiers";
import { useSignatureData } from "@/hooks/useSignatureData";
import { getPublicFileUrl } from "@/utils/utils";
import { FanTooltip } from "@/components/FanTooltip";

// Mock data interfaces
interface CuratedByPartner {
  name: string;
  icon: string;
  url: string;
}

interface ContextLink {
  title: string;
  url: string;
  description?: string;
}

interface RightPanelProps {
  petition: Petition;
  petitionSigned: boolean;
  curatedBy?: CuratedByPartner;
  contextLinks?: ContextLink[];
  tweetPreviewProps?: {
    tweetText: string;
    onShare: (updatedText?: string) => void;
    imageUrl?: string;
  };
  onShowMoreAmplifiers?: () => void;
  highlightTweetUrl?: string;
}

export const RightPanel: React.FC<RightPanelProps> = ({
  petition,
  petitionSigned,
  curatedBy = {
    name: "Effective Altruism",
    icon: "/partners/ea-logo.png",
    url: "https://www.effectivealtruism.org/",
  },
  contextLinks = [
    {
      title: "Why this conversation matters",
      url: "https://example.com/why-this-matters",
      description: "Learn about the impact of this dialogue on policy making"
    },
    {
      title: "Related research",
      url: "https://example.com/research",
      description: "Academic papers on this topic from leading institutions"
    },
    {
      title: "Recent developments",
      url: "https://example.com/news",
      description: "Latest news and updates on this conversation"
    }
  ],
  tweetPreviewProps,
  onShowMoreAmplifiers,
  highlightTweetUrl = "https://x.com/dlogosxyz/status/1940958080059191647"
}) => {
  const [isDataReady, setIsDataReady] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const { keyAmplifiers, isLoading: amplifiersLoading } = useKeyAmplifiers(petition?.slug, 5);
  const { signatureData } = useSignatureData(petition?.slug);

  // State for tooltip hover management
  const [hoveredSignature, setHoveredSignature] = useState<string | null>(null);
  const [hoverTimeout, setHoverTimeout] = useState<NodeJS.Timeout | null>(null);
  const [isTooltipHovered, setIsTooltipHovered] = useState(false);
  const [isAvatarHovered, setIsAvatarHovered] = useState(false);

  useEffect(() => {
    // Set data ready state when petition is available
    if (petition) {
      // Small delay for smoother animation
      const timer = setTimeout(() => {
        setIsDataReady(true);
      }, 150);

      return () => clearTimeout(timer);
    }
  }, [petition]);

  // Generate share URL with referral code if user has signed
  const getShareUrl = () => {
    const baseUrl = typeof window !== "undefined" ?
      `${window.location.origin}/petitions/${petition.slug}` :
      "";

    // Add referral code if user has signed and has an invite code
    if (petitionSigned && signatureData?.invite_code) {
      return `${baseUrl}?ref=${signatureData.invite_code}`;
    }

    return baseUrl;
  };

  // Function to get ranking icon and styling
  const getRankingStyling = (index: number) => {
    switch (index) {
      case 0:
        return {
          icon: <Crown className="h-4 w-4" />,
          badgeColor: "bg-yellow-500 hover:bg-yellow-600",
          textColor: "text-yellow-700 dark:text-yellow-300",
          label: "1st"
        };
      case 1:
        return {
          icon: <Medal className="h-4 w-4" />,
          badgeColor: "bg-gray-400 hover:bg-gray-500",
          textColor: "text-gray-600 dark:text-gray-300",
          label: "2nd"
        };
      case 2:
        return {
          icon: <Award className="h-4 w-4" />,
          badgeColor: "bg-amber-600 hover:bg-amber-700",
          textColor: "text-amber-700 dark:text-amber-300",
          label: "3rd"
        };
      default:
        return {
          icon: null,
          badgeColor: "bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600",
          textColor: "text-gray-600 dark:text-gray-300",
          label: `${index + 1}${getOrdinalSuffix(index + 1)}`
        };
    }
  };

  // Function to get ordinal suffix (4th, 5th, etc.)
  const getOrdinalSuffix = (num: number) => {
    const remainder = num % 100;
    if (remainder >= 11 && remainder <= 13) {
      return "th";
    }
    switch (num % 10) {
      case 1: return "st";
      case 2: return "nd";
      case 3: return "rd";
      default: return "th";
    }
  };

  // Function to copy unique link to clipboard
  const copyUniqueLink = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      setLinkCopied(true);
      // Reset the copied state after 2 seconds
      setTimeout(() => setLinkCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy link:", err);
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

  return (
    <TooltipProvider>
      <div className={`w-full max-w-sm space-y-6 transition-opacity duration-500 ease-in-out ${isDataReady ? "opacity-100" : "opacity-0"}`}>
        {/* Tweet Preview Box Section */}
        {petitionSigned && tweetPreviewProps && (
          <div>
            <TweetPreviewBox
              tweetText={encodeURIComponent(`I just signed this petition to make this conversation happen! Help bring "${petition.title}" to life\n\n${getShareUrl()}`)}
              onShare={(updatedText) => {
                // Use the updated text if provided, otherwise use the default text
                const tweetText = updatedText || `I just signed this petition to make this conversation happen! Help bring "${petition.title}" to life\n\n${getShareUrl()}`;

                // updatedText is already decoded, so we need to encode it
                window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`, "_blank");
              }}
              imageUrl={tweetPreviewProps.imageUrl}
            />
          </div>
        )}

        {/* Highlight Tweet Section */}
        {highlightTweetUrl && petition.slug == "urge-bryan-johnson-and-paul-saladino-to-discuss-their-beef" && (
          <HighlightTweet tweetUrl={highlightTweetUrl} />
        )}

        {/* Follow dLogos Section */}
        <div className="p-5 rounded-xl border bg-white/50 dark:bg-black/20 backdrop-blur-sm">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-blue-500 flex items-center justify-center flex-shrink-0">
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 text-white"
                fill="currentColor"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.80l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </div>
            <div className="flex-grow">
              <h3 className="font-semibold text-gray-900 dark:text-white mb-2">Stay Connected</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-4 leading-relaxed">
                Follow dLogos for key petition updates, official statements, and powerful insights from conversations that matter.
              </p>
              <Link
                href="https://x.com/intent/user?screen_name=dlogosxyz"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full"
              >
                <Button
                  variant="outline"
                  className="w-full hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors group"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-4 h-4 mr-2 group-hover:text-purple-600 dark:group-hover:text-purple-400"
                    fill="currentColor"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.080l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  Follow dLogos
                  <ExternalLink size={14} className="ml-2 group-hover:text-purple-600 dark:group-hover:text-purple-400" />
                </Button>
              </Link>
            </div>
          </div>
        </div>

        {/* Key Amplifiers Leaderboard */}
        {keyAmplifiers.length > 0 && (
          <div className="rounded-xl border bg-white/50 dark:bg-black/20 backdrop-blur-sm p-6">
            <div className="mb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Key Supporters</h3>
                  <Tooltip delayDuration={200}>
                    <TooltipTrigger asChild>
                      <Info className="h-4 w-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 cursor-help transition-colors" />
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-sm">Sign the petition, then share your unique link to spark momentum<br />and be recognized as a key supporter</p>
                    </TooltipContent>
                  </Tooltip>
                </div>

                {/* Copy unique link button - only show if user has signed */}
                {petitionSigned && signatureData?.invite_code && (
                  <Tooltip delayDuration={200}>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={copyUniqueLink}
                        className="flex items-center gap-2 hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors"
                      >
                        {linkCopied ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span className="text-xs">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span className="text-xs">Copy link</span>
                          </>
                        )}
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-sm">Copy your unique referral link</p>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Awesome people catalyzing this conversation</p>
            </div>

            <div className="space-y-2">
              {keyAmplifiers.slice(0, 3).map((amplifier, index) => {
                const isTop3 = index < 3;

                return (
                  <div
                    key={amplifier.signature_id}
                    className="flex items-center justify-between py-3 px-1 group hover:bg-gray-50/50 dark:hover:bg-gray-800/30 rounded-lg transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      {/* Rank */}
                      <div className="w-6 text-center">
                        {index === 0 && <Crown className="h-4 w-4 text-yellow-500 mx-auto" />}
                        {index === 1 && <Medal className="h-4 w-4 text-gray-400 mx-auto" />}
                        {index === 2 && <Award className="h-4 w-4 text-amber-600 mx-auto" />}
                        {index > 2 && (
                          <span className="text-sm font-medium text-gray-400">
                            {index + 1}
                          </span>
                        )}
                      </div>

                      {/* Avatar */}
                      <div
                        className="relative cursor-pointer"
                        onMouseEnter={() => handleAvatarMouseEnter(amplifier.signature_id)}
                        onMouseLeave={handleAvatarMouseLeave}
                      >
                        <Avatar className="h-8 w-8 transition-transform hover:scale-110">
                          <AvatarImage
                            src={getPublicFileUrl(amplifier.signer_image) || undefined}
                            alt={amplifier.display_name}
                          />
                          <AvatarFallback className="bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-xs">
                            {amplifier.display_name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>
                        <FanTooltip
                          signature={{
                            id: amplifier.signature_id,
                            petition_id: "",
                            signer_id: amplifier.signer_id,
                            display_name: amplifier.display_name,
                            signer_image: amplifier.signer_image,
                            signer_x_handle: amplifier.signer_x_handle,
                            amount: 0,
                            comment: `${amplifier.referral_count} referrals made`,
                            is_public: true,
                            created_at: amplifier.created_at,
                            updated_at: amplifier.created_at
                          } as any}
                          isVisible={hoveredSignature === amplifier.signature_id}
                          onMouseEnter={handleTooltipMouseEnter}
                          onMouseLeave={handleTooltipMouseLeave}
                        />
                      </div>

                      {/* Name */}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-gray-900 dark:text-gray-100 truncate text-sm">
                          {amplifier.display_name}
                        </p>
                        {amplifier.signer_x_handle && (
                          <Link
                            href={`https://x.com/${amplifier.signer_x_handle.replace("@", "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors text-xs"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {amplifier.signer_x_handle}
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Referral Count */}
                    <div className="text-right">
                      <p className="font-semibold text-gray-900 dark:text-gray-100 text-sm">
                        {amplifier.referral_count}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        referred
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Show More Button */}
            <div className="mt-4">
              <Button
                variant="outline"
                onClick={onShowMoreAmplifiers}
                className="w-full hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors"
              >
                View all
              </Button>
            </div>
          </div>
        )}

        {/* Curated By Section */}
        {petition.slug == "the-future-of-books-belongs-to-readers" && curatedBy && (
          <div className="p-5 rounded-xl border bg-white/50 dark:bg-black/20 backdrop-blur-sm">
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-4">Curated By</h3>
            <Link
              href={curatedBy.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 group"
            >
              <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-gray-100 dark:bg-gray-800">
                <Image
                  src={curatedBy.icon}
                  alt={curatedBy.name}
                  width={40}
                  height={40}
                  className="object-cover"
                />
              </div>
              <div className="flex-grow">
                <p className="font-medium group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">
                  {curatedBy.name}
                </p>
              </div>
              <ExternalLink size={14} className="text-gray-400 group-hover:text-purple-600 dark:group-hover:text-purple-400" />
            </Link>
          </div>
        )}

        {/* Additional Context Section */}
        {petition.slug == "the-future-of-books-belongs-to-readers" && contextLinks && contextLinks.length > 0 && (
          <div className="p-5 rounded-xl border bg-white/50 dark:bg-black/20 backdrop-blur-sm">
            <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400 mb-4">Additional Context</h3>
            <div className="space-y-4">
              {contextLinks.map((link, index) => (
                <Link
                  key={index}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block group"
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-grow">
                      <p className="font-medium group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors">
                        {link.title}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                        {link.description}
                      </p>
                    </div>
                    <ExternalLink size={14} className="mt-1 text-gray-400 group-hover:text-purple-600 dark:group-hover:text-purple-400" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
};

// Also export as default for compatibility
export default RightPanel; 
