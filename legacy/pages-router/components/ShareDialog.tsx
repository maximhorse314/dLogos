import { useState, useMemo } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle, 
  DialogTrigger 
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { Copy, CheckCircle2 } from "lucide-react";
import { TweetPreviewBox } from "@/components/share/TweetPreviewBox";
import { useSignatureData } from "@/hooks/useSignatureData";
import { useAuthState } from "@/hooks/useAuthState";
import type { PetitionSpeaker } from "@/interfaces/petition";

// ShareDialog's button labels → petition platform label.
const PETITION_PLATFORM_LABEL: Record<string, string> = {
  "copy link": "Clipboard",
  twitter: "X (Twitter)",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
};

interface ShareDialogProps {
  title: string;
  description?: string;
  shareUrl: string;
  shareText?: string;
  speakers?: PetitionSpeaker[];
  children: React.ReactNode;
  onShare?: (platform: string) => void;
  type?: "petition" | "podcast" | "nomination";
  // External control props
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ShareDialog({ 
  title, 
  description = "Share this to increase the chances of it happening!", 
  shareUrl, 
  shareText,
  speakers = [],
  children,
  onShare,
  type = "petition",
  open: externalOpen,
  onOpenChange: externalOnOpenChange
}: ShareDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { userInfo, userSignedIn } = useAuthState();
  
  // Use external control if provided, otherwise use internal state
  const isOpen = externalOpen !== undefined ? externalOpen : internalOpen;
  const setIsOpen = externalOnOpenChange !== undefined ? externalOnOpenChange : setInternalOpen;
  
  const fullShareText = shareText || `Help support this: ${title}`;

  // Extract petition slug from shareUrl for referral link functionality
  const petitionSlug = useMemo(() => {
    if (type !== "petition") return undefined;
    
    try {
      const url = new URL(shareUrl);
      const pathParts = url.pathname.split("/");
      const petitionsIndex = pathParts.indexOf("petitions");
      if (petitionsIndex !== -1 && pathParts[petitionsIndex + 1]) {
        return pathParts[petitionsIndex + 1];
      }
    } catch (error) {
      // If shareUrl is a relative path, try to extract from it directly
      const pathParts = shareUrl.split("/");
      const petitionsIndex = pathParts.indexOf("petitions");
      if (petitionsIndex !== -1 && pathParts[petitionsIndex + 1]) {
        return pathParts[petitionsIndex + 1];
      }
    }
    return undefined;
  }, [shareUrl, type]);

  // Get signature data to check for referral code
  const { hasSigned, signatureData } = useSignatureData(petitionSlug);

  // Generate share URL with referral code if user has signed
  const finalShareUrl = useMemo(() => {
    if (type === "petition" && hasSigned && signatureData?.invite_code) {
      try {
        const url = new URL(shareUrl);
        url.searchParams.set("ref", signatureData.invite_code);
        return url.toString();
      } catch (error) {
        // Handle relative URLs
        const separator = shareUrl.includes("?") ? "&" : "?";
        return `${shareUrl}${separator}ref=${signatureData.invite_code}`;
      }
    }
    return shareUrl;
  }, [shareUrl, type, hasSigned, signatureData]);
  
  const handleShare = (platform: string) => {
    if (onShare) {
      onShare(platform);
    }

    // ShareDialog is only ever mounted for petitions — petitions keep their own
    // petition_v1 namespace (not the share_v1 chokepoint). The non-petition share_v1
    // entities go through `useShare` in their own surfaces.
    captureEvent("petition_v1:petition_share", {
      petition_slug: petitionSlug,
      platform: PETITION_PLATFORM_LABEL[platform] ?? platform,
      has_referral_code: !!signatureData?.invite_code,
      referral_code: signatureData?.invite_code,
      source: "share_dialog",
    });
  };

  // Helper function to get the improved share text for all platforms
  const getImprovedShareText = () => {
    if (type === "podcast") {
      return `Check out ${title} on dLogos! See who people want as guests and nominate your dream guests: \n\n${finalShareUrl} \n\nPowered by: @dlogosxyz`;
    }
    
    if (type === "nomination") {
      // For nominations, use the shareText which should contain why_nominated and x_handle
      return `${fullShareText} \n\nPowered by: @dlogosxyz`;
    }
    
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
        
        return `I just signed this petition to make this conversation happen!\n\nJoin me in bringing ${speakerHandles} together for "${title}." \n\nSign here: ${finalShareUrl}\n\nPowered by: @dlogosxyz`;
      }
    }
    
    // Generic text for when there are no speakers or not all have handles
    return `I just signed this petition to make this conversation happen!\n\nHelp bring "${title}" to life by signing here: \n\n${finalShareUrl} \n\nPowered by: @dlogosxyz`;
  };

  // Helper function to generate Twitter text with same logic as share page
  const getTwitterShareText = () => {
    return encodeURIComponent(getImprovedShareText());
  };

  // Handle copying the link
  const copyLinkToClipboard = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(finalShareUrl);
      setCopied(true);
      toast({
        title: "Link copied!",
        description: "Link copied to clipboard",
      });

      handleShare("copy link");

      // Reset copied state after 2 seconds
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

  // Handle Twitter sharing with pre-populated message
  const handleTwitterShare = (updatedText?: string) => {
    // Use the updated text from TweetPreviewBox if provided, otherwise fallback to getTwitterShareText()
    const tweetText = updatedText ? encodeURIComponent(updatedText) : getTwitterShareText();
    const twitterUrl = `https://twitter.com/intent/tweet?text=${tweetText}`;
    
    window.open(twitterUrl, "_blank");
    handleShare("twitter");
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="sm:max-w-5xl w-full max-h-[95vh] overflow-y-auto p-4 sm:p-6" onClick={(e) => e.stopPropagation()}>
        <DialogHeader className="pb-4 sm:pb-6">
          <DialogTitle className="text-xl sm:text-2xl font-bold leading-tight">
            {type === "nomination" ? "Share this nomination" : `Share "${title}"`}
          </DialogTitle>
          {description && (
            <DialogDescription className="text-sm sm:text-base">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8">
          {/* Left Column - Twitter Sharing */}
          <div className="space-y-4 sm:space-y-6">
            <div>
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Share on X (Twitter)</h3>
              <TweetPreviewBox
                tweetText={getTwitterShareText()}
                onShare={handleTwitterShare}
              />
            </div>
          </div>

          {/* Right Column - Other Options */}
          <div className="space-y-4 sm:space-y-6">
            <div>
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Share with friends</h3>
              {/* Copy Link Section */}
              <Card className="hover:shadow-md transition-all duration-300 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-950 border-gray-200/80 dark:border-gray-800/80 mb-4 sm:mb-6">
                <CardContent className="p-3 sm:p-4">
                  <div className="mb-2">
                    <p className="text-xs sm:text-sm font-medium mb-2">Your link</p>
                    <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                      <div className="flex-1 bg-background border border-border rounded-md px-3 py-2 flex items-center truncate min-h-[44px]">
                        <span className="text-xs sm:text-sm text-muted-foreground truncate">{finalShareUrl}</span>
                      </div>
                      <Button
                        variant="outline"
                        className="flex items-center justify-center gap-2 transition-all duration-300 ease-in-out hover:bg-gray-100 dark:hover:bg-gray-800 min-h-[44px] w-full sm:w-auto"
                        onClick={copyLinkToClipboard}
                      >
                        {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        <span className="text-sm sm:text-base">{copied ? "Copied!" : "Copy"}</span>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Other Sharing Options */}
            <div>
              <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">Other sharing options</h3>
              <div className="grid grid-cols-1 gap-2 sm:gap-3">
                {/* Facebook */}
                <Button 
                  variant="outline" 
                  className="flex items-center justify-start gap-3 p-3 sm:p-4 h-auto min-h-[52px] text-left"
                  onClick={() => {
                    const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(finalShareUrl)}`;
                    window.open(facebookUrl, "_blank");
                    handleShare("facebook");
                  }}
                >
                  <div className="w-5 h-5 text-blue-600 flex-shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                    </svg>
                  </div>
                  <span className="font-medium text-sm sm:text-base">Facebook</span>
                </Button>
                
                {/* WhatsApp */}
                <Button 
                  variant="outline" 
                  className="flex items-center justify-start gap-3 p-3 sm:p-4 h-auto min-h-[52px] text-left"
                  onClick={() => {
                    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(getImprovedShareText())}`;
                    window.open(whatsappUrl, "_blank");
                    handleShare("whatsapp");
                  }}
                >
                  <div className="w-5 h-5 text-green-500 flex-shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                    </svg>
                  </div>
                  <span className="font-medium text-sm sm:text-base">WhatsApp</span>
                </Button>
                
                {/* Telegram */}
                <Button 
                  variant="outline" 
                  className="flex items-center justify-start gap-3 p-3 sm:p-4 h-auto min-h-[52px] text-left"
                  onClick={() => {
                    const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(finalShareUrl)}&text=${encodeURIComponent(getImprovedShareText())}`;
                    window.open(telegramUrl, "_blank");
                    handleShare("telegram");
                  }}
                >
                  <div className="w-5 h-5 text-blue-500 flex-shrink-0">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.306.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                    </svg>
                  </div>
                  <span className="font-medium text-sm sm:text-base">Telegram</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
} 
