import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { Link as LinkIcon } from "lucide-react";
import type { PetitionSpeaker } from "@/interfaces/petition";
interface SharePetitionButtonsProps {
  petitionSlug: string;
  petitionTitle: string;
  className?: string;
  gridCols?: string;
  buttonVariant?: "default" | "outline";
  buttonPadding?: string;
  showCopyLink?: boolean;
  speakers?: PetitionSpeaker[];
  shareUrl?: string;
}

export default function SharePetitionButtons({
  petitionSlug,
  petitionTitle,
  className = "",
  gridCols = "grid-cols-2 md:grid-cols-5",
  buttonVariant = "outline",
  buttonPadding = "p-4",
  showCopyLink = true,
  speakers = [],
  shareUrl
}: SharePetitionButtonsProps) {
  const [copied, setCopied] = useState(false);
  
  // Define a custom class for the copy button with the enhanced hover effect
  const copyButtonClass = `flex items-center justify-center gap-2 ${buttonPadding} transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-md`;

  // Use provided shareUrl or generate default one
  const finalShareUrl = shareUrl || (typeof window !== "undefined" ? 
    `${window.location.origin}/petitions/${petitionSlug}` : 
    "");
  
  // Function to handle copying the link
  const copyLinkToClipboard = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(finalShareUrl);
      setCopied(true);
      toast({
        title: "Link copied!",
        description: "Petition link copied to clipboard",
      });
      
      // Track the event with our safe analytics function
      captureEvent("petition_v1:petition_share", { 
        petition_slug: petitionSlug,
        platform: "Clipboard"
      });
      
      // Reset copied state after 2 seconds
      setTimeout(() => {
        setCopied(false);
      }, 2000);
    }
  };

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
        
        return `I just signed this petition to make this conversation happen! Join me in bringing ${speakerHandles} together for "${petitionTitle}." \n\nSign here: ${finalShareUrl}\n\nPowered by: @dlogosxyz`;
      }
    }
    
    // Generic text for when there are no speakers or not all have handles
    return `I just signed this petition to make this conversation happen! Help bring "${petitionTitle}" to life by signing here: \n\n${finalShareUrl} \n\nPowered by: @dlogosxyz`;
  };

  // Helper function to generate Twitter text with same logic as share page
  const getTwitterShareText = () => {
    return encodeURIComponent(getImprovedShareText());
  };
  
  // Handle native share functionality
  const handleShareTo = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: petitionTitle,
          text: `Help this petition grow! ${petitionTitle}`,
          url: finalShareUrl,
        });
        
        // Track the event with our safe analytics function
        captureEvent("petition_v1:petition_share", { 
          petition_slug: petitionSlug,
          platform: "Native Share"
        });
      } catch (err) {
        console.error("Error sharing:", err);
      }
    } else {
      // Fallback for browsers that don't support Web Share API
      toast({
        title: "Sharing not supported",
        description: "Your browser doesn't support native sharing. Please copy the link and share manually.",
        variant: "destructive"
      });
    }
  };

  // Handle Twitter sharing with pre-populated message
  const handleTwitterShare = () => {
    const tweetText =  getTwitterShareText();
    window.open(`https://twitter.com/intent/tweet?text=${tweetText}`, "_blank");
    
    // Track the event with our safe analytics function
    captureEvent("petition_v1:petition_share", { 
      petition_slug: petitionSlug,
      platform: "X (Twitter)"
    });
  };
  
  // Add handlers for other share methods
  const handleFacebookShare = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(finalShareUrl)}`, "_blank");
    
    // Track the event with our safe analytics function
    captureEvent("petition_v1:petition_share", { 
      petition_slug: petitionSlug,
      platform: "Facebook"
    });
  };

  return (
    <div className={`grid ${gridCols} gap-3 ${className} md:max-w-[85%] lg:max-w-[75%] xl:max-w-[66%]`}>
      {showCopyLink && (
        <Button 
          variant={buttonVariant}
          className={copyButtonClass}
          onClick={copyLinkToClipboard}
        >
          <LinkIcon className="h-5 w-5 mr-1" />
          <span className="block text-sm font-medium">{copied ? "Copied!" : "Copy link"}</span>
        </Button>
      )}
      
      <Button 
        variant={buttonVariant} 
        className={`flex items-center justify-center gap-2 ${buttonPadding}`}
        onClick={handleShareTo}
      >
        <div className="w-6 h-6 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 8C19.6569 8 21 6.65685 21 5C21 3.34315 19.6569 2 18 2C16.3431 2 15 3.34315 15 5C15 5.12548 15.0077 5.24917 15.0227 5.37061L8.08261 9.18838C7.54305 8.46953 6.78892 8 5.93269 8C4.31909 8 3 9.34315 3 11C3 12.6569 4.31909 14 5.93269 14C6.78892 14 7.54305 13.5305 8.08261 12.8116L15.0227 16.6294C15.0077 16.7508 15 16.8745 15 17C15 18.6569 16.3431 20 18 20C19.6569 20 21 18.6569 21 17C21 15.3431 19.6569 14 18 14C17.0747 14 16.2429 14.4022 15.6901 15.042L9.05456 11.3896C9.11731 11.2663 9.16175 11.136 9.19381 11H9.20596C9.19799 10.8344 9.19397 10.6702 9.19397 10.5C9.19397 10.33 9.19798 10.1616 9.20596 10H9.19381C9.16168 9.86469 9.11725 9.73334 9.05456 9.61035L15.6901 5.95797C16.2429 6.59782 17.0747 7 18 7V8Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <span className="block text-sm font-medium">Share to...</span>
      </Button>
      
      <Button 
        variant={buttonVariant} 
        className={`flex items-center justify-center gap-2 ${buttonPadding}`}
        onClick={handleTwitterShare}
      >
        <div className="w-6 h-6 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </div>
        <span className="block text-sm font-medium">X (Twitter)</span>
      </Button>
      
      <Button 
        variant={buttonVariant} 
        className={`flex items-center justify-center gap-2 ${buttonPadding}`}
        onClick={handleFacebookShare}
      >
        <div className="w-6 h-6 flex items-center justify-center text-blue-600">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
          </svg>
        </div>
        <span className="block text-sm font-medium">Facebook</span>
      </Button>
      
      <Button 
        variant={buttonVariant} 
        className={`flex items-center justify-center gap-2 ${buttonPadding}`}
        onClick={() => {
          window.open(`https://wa.me/?text=${encodeURIComponent(`Help this petition grow! ${petitionTitle} ${finalShareUrl}`)}`, "_blank");
          
          // Track the event with our safe analytics function
          captureEvent("petition_v1:petition_share", { 
            petition_slug: petitionSlug,
            platform: "WhatsApp"
          });
        }}
      >
        <div className="w-6 h-6 flex items-center justify-center text-green-500">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
        </div>
        <span className="block text-sm font-medium">WhatsApp</span>
      </Button>
      
      <Button 
        variant={buttonVariant} 
        className={`flex items-center justify-center gap-2 ${buttonPadding}`}
        onClick={() => {
          window.open(`https://t.me/share/url?url=${encodeURIComponent(finalShareUrl)}&text=${encodeURIComponent(`Help this petition grow! ${petitionTitle}`)}`, "_blank");
          
          // Track the event with our safe analytics function
          captureEvent("petition_v1:petition_share", { 
            petition_slug: petitionSlug,
            platform: "Telegram"
          });
        }}
      >
        <div className="w-6 h-6 flex items-center justify-center text-blue-500">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
          </svg>
        </div>
        <span className="block text-sm font-medium">Telegram</span>
      </Button>
    </div>
  );
} 
