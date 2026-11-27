import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { DollarSign } from "lucide-react";
import { PetitionSpeaker } from "@/interfaces/petition";

interface SharePetitionBannerProps {
  petitionSigned: boolean;
  petitionTitle: string;
  speakers?: PetitionSpeaker[];
  shareUrl: string;
  slug?: string;
  userHasComment?: boolean;
  onSubmitResource?: () => void;
  status?: string;
}

// Define the 3 banner variants
const bannerVariants = [
  {
    title: "🌱 You just helped spark a conversation",
    mobileTitle: "🌱 Conversation sparked!",
    subtitle: "Want to see it grow? Share your link to invite others — and earn a spot as a Key Supporter.",
    theme: "momentum"
  },
  {
    title: "🙌 You're in — now invite others to join the dialogue",
    mobileTitle: "🙌 You're in!",
    subtitle: "This conversation grows voice by voice. Share it, drop a comment, or send a clip that adds context.",
    theme: "community"
  },
  {
    title: "🚀 Every share brings this convo closer to reality",
    mobileTitle: "🚀 Help make it happen!",
    subtitle: "Use your unique link to grow support. Top supporters get credited. Add a comment or clip if you've got one!",
    theme: "outcome"
  }
];

export function SharePetitionBanner({ 
  petitionSigned, 
  petitionTitle, 
  speakers, 
  shareUrl,
  slug,
  userHasComment,
  onSubmitResource,
  status
}: SharePetitionBannerProps) {
  const [shareUrlCopied, setShareUrlCopied] = useState(false);
  const [currentVariant, setCurrentVariant] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);

  // Randomly select a variant on component mount
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * bannerVariants.length);
    setCurrentVariant(randomIndex);
  }, []);

  // Helper function to get the improved share text for all platforms
  const getImprovedShareText = () => {
    if (speakers && speakers.length > 0) {
      // Check if ALL speakers have X handles
      const allSpeakersHaveHandles = speakers.every(speaker => 
        speaker.x_handle && typeof speaker.x_handle === "string"
      );
      
      if (allSpeakersHaveHandles) {
        // If ALL speakers have X handles, include them in the text
        const speakerHandles = speakers
          .map(speaker => `@${speaker.x_handle!.replace("@", "")}`)
          .join(" & ");
        
        return `I just signed this petition to make this conversation happen! Join me in bringing ${speakerHandles} together for "${petitionTitle}." \n\nSign here: ${shareUrl}\n\nPowered by: @dlogosxyz`;
      }
    }
    
    // Generic text for when there are no speakers or not all have handles
    return `I just signed this petition to make this conversation happen! Help bring "${petitionTitle}" to life by signing here: \n\n${shareUrl} \n\nPowered by: @dlogosxyz`;
  };

  // Helper function to handle share actions
  const handleShare = (platform: string) => {
    // Track analytics event
    captureEvent("petition_v1:content_share", { 
      platform, 
      title: petitionTitle, 
      url: shareUrl 
    });
  };

  // Function to handle copying share URL
  const copyShareUrl = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
      setShareUrlCopied(true);
      toast({
        title: "Link copied!",
        description: "Your unique referral link has been copied to clipboard",
      });

      // Reset copied state after 3 seconds
      setTimeout(() => {
        setShareUrlCopied(false);
      }, 3000);
    }
  };

  // Handle secondary actions
  const handleCommentClick = () => {
    captureEvent("petition_v1:banner_action", { action: "comment", petition_title: petitionTitle });
  };

  const handleSubmitResource = () => {
    if (onSubmitResource) {
      onSubmitResource();
    }
    captureEvent("petition_v1:banner_action", { action: "submit_resource", petition_title: petitionTitle });
  };

  if (!petitionSigned) {
    return null;
  }

  const variant = bannerVariants[currentVariant];

  return (
    <div className="mb-6 max-w-screen-xl mx-auto px-2 md:px-0">
      <div className="bg-gradient-to-r from-green-100 to-emerald-100 dark:from-green-950/30 dark:to-emerald-950/30 border border-green-300 dark:border-green-800 rounded-lg">
        {/* Main banner row - always visible */}
        <div className="p-4">
          {/* Desktop layout */}
          <div className="hidden sm:flex items-center justify-between">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              {/* Success icon */}
              <div className="flex-shrink-0 w-6 h-6 bg-green-200 dark:bg-green-900 rounded-full flex items-center justify-center">
                <svg className="w-4 h-4 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              
              {/* Text content */}
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-green-800 dark:text-green-200 mb-1 truncate">
                  {variant.title}
                </h3>
                <p className="text-xs text-green-700 dark:text-green-300 line-clamp-1">
                  {variant.subtitle}
                </p>
              </div>
            </div>

            {/* Right side buttons */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Copy unique link button */}
              <Button 
                variant="outline" 
                size="sm"
                className="bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                onClick={copyShareUrl}
              >
                {shareUrlCopied ? (
                  <>
                    <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <span>Copy my unique link</span>
                  </>
                )}
              </Button>

              {/* Expand/collapse toggle */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsExpanded(!isExpanded)}
                className="p-2 text-green-700 dark:text-green-300 hover:bg-green-200/50 dark:hover:bg-green-800/50"
              >
                <svg 
                  className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} 
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </Button>
            </div>
          </div>

          {/* Mobile layout */}
          <div className="sm:hidden">
            {/* Top row with icon, title, and toggle button */}
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {/* Success icon */}
                <div className="flex-shrink-0 w-6 h-6 bg-green-200 dark:bg-green-900 rounded-full flex items-center justify-center">
                  <svg className="w-4 h-4 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                
                {/* Mobile title */}
                <h3 className="text-sm font-semibold text-green-800 dark:text-green-200 truncate">
                  {variant.mobileTitle}
                </h3>
              </div>

              {/* Toggle button only */}
              <div className="flex-shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="p-2 text-green-700 dark:text-green-300 hover:bg-green-200/50 dark:hover:bg-green-800/50"
                >
                  <svg 
                    className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} 
                    fill="none" 
                    stroke="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </Button>
              </div>
            </div>

            {/* Middle row with subtitle */}
            <div className="ml-9 mb-3">
              <p className="text-xs text-green-700 dark:text-green-300">
                {variant.subtitle}
              </p>
            </div>

            {/* Bottom row with copy button */}
            <div className="ml-9">
              <Button 
                variant="outline" 
                size="sm"
                className="bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                onClick={copyShareUrl}
              >
                {shareUrlCopied ? (
                  <>
                    <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <span>Copy</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Expandable content */}
        {isExpanded && (
          <div className="border-t border-green-300/50 dark:border-green-700/50 p-4">
            {/* Social sharing buttons */}
            <div className="mb-4">
              <h4 className="text-sm font-medium text-green-800 dark:text-green-200 mb-3">Share on social media</h4>
              <div className="flex flex-wrap gap-2">
                {/* X (Twitter) */}
                <Button 
                  variant="outline" 
                  size="sm"
                  className="flex items-center gap-2 bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                  onClick={() => {
                    const tweetText = encodeURIComponent(getImprovedShareText());
                    window.open(`https://twitter.com/intent/tweet?text=${tweetText}`, "_blank");
                    handleShare("twitter");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                  X
                </Button>
                
                {/* Facebook */}
                <Button 
                  variant="outline" 
                  size="sm"
                  className="flex items-center gap-2 bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                  onClick={() => {
                    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");
                    handleShare("facebook");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-blue-600">
                    <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                  </svg>
                  Facebook
                </Button>
                
                {/* WhatsApp */}
                <Button 
                  variant="outline" 
                  size="sm"
                  className="flex items-center gap-2 bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                  onClick={() => {
                    window.open(`https://wa.me/?text=${encodeURIComponent(getImprovedShareText())}`, "_blank");
                    handleShare("whatsapp");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-green-500">
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                  WhatsApp
                </Button>
                
                {/* Telegram */}
                <Button 
                  variant="outline" 
                  size="sm"
                  className="flex items-center gap-2 bg-white/80 dark:bg-gray-800/50 hover:bg-white dark:hover:bg-gray-800"
                  onClick={() => {
                    window.open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(getImprovedShareText())}`, "_blank");
                    handleShare("telegram");
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="text-blue-500">
                    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                  </svg>
                  Telegram
                </Button>
              </div>
            </div>

            {/* Additional actions */}
            <div>
              <h4 className="text-sm font-medium text-green-800 dark:text-green-200 mb-3">More actions</h4>
              <div className={`flex gap-2 ${status === "crowdfunding" ? "flex-wrap" : "flex-nowrap"}`}>
                <Link href={`/petitions/${slug}/comment`}>
                  <Button 
                    variant="ghost" 
                    size="sm"
                    className="text-green-700 dark:text-green-300 hover:bg-green-200/50 dark:hover:bg-green-800/50"
                    onClick={handleCommentClick}
                  >
                    <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                    {userHasComment ? "Edit Comment" : "Leave a Comment"}
                  </Button>
                </Link>

                {status === "crowdfunding" && (
                  <Link href={`/petitions/${slug}/pledge`}>
                    <Button 
                      variant="ghost" 
                      size="sm"
                      className="text-green-700 dark:text-green-300 hover:bg-green-200/50 dark:hover:bg-green-800/50"
                      onClick={() => captureEvent("petition_v1:banner_action", { action: "pledge", petition_title: petitionTitle })}
                    >
                       <DollarSign className="w-10 h-10 mr-2" strokeWidth={2.5} />
                       Pledge Now
                    </Button>
                  </Link>
                )}
                
                <Button 
                  variant="ghost" 
                  size="sm"
                  className="text-green-700 dark:text-green-300 hover:bg-green-200/50 dark:hover:bg-green-800/50"
                  onClick={handleSubmitResource}
                >
                  <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                  </svg>
                  Submit Resource
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
} 
