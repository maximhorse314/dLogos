"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { User, Copy, CheckCircle2, ChevronLeft } from "lucide-react";
import { ReloadIcon } from "@radix-ui/react-icons";
import type { Petition } from "@/interfaces/petition";
import { toast } from "@/components/ui/use-toast";
import { useSignatureData } from "@/hooks/useSignatureData";
import { captureEvent } from "@/utils/analytics";
import { useAuthState } from "@/hooks/useAuthState";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { TweetPreviewBox } from "@/components/share/TweetPreviewBox";
import { ProgressSteps } from "@/components/petition/ProgressSteps";
import { DISCORD_INVITE_URL } from "@/constants/community";

export default function SharePetitionPage() {
  const { userInfo, isLoaded: isAuthLoaded } = useAuthState();
  const router = useRouter();
  const params = useParams();
  const petitionSlug = params?.slug as string;
  const [copied, setCopied] = useState(false);
  const [showCongratsBanner, setShowCongratsBanner] = useState(false);

  // Array of possible congratulatory messages
  const congratsMessages = [
    "Let's go! Thanks to you, the chances of this conversation happening just went up!",
    "Boom! You moved this one step closer to making this conversation happen.",
    "Epic! You moved the needle 1%, that's nothing to scoff at! 💪",
    "Well done! Share this petition to increase visibility and impact!"
  ];

  // Randomly select a message when component mounts
  const [selectedMessage] = useState(() => {
    const randomIndex = Math.floor(Math.random() * congratsMessages.length);
    return congratsMessages[randomIndex];
  });

  const { data: response, error, isLoading } = useSWR(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}` : null
  );

  const { hasSigned, isLoading: signatureLoading, signatureData } = useSignatureData(petitionSlug);

  // Generate share URL with referral code if user has signed
  const getShareUrl = () => {
    const baseUrl = typeof window !== "undefined" ?
      `${window.location.origin}/petitions/${petitionSlug}` :
      "";

    // Add referral code if user has signed and has an invite code
    if (hasSigned && signatureData?.invite_code) {
      return `${baseUrl}?ref=${signatureData.invite_code}`;
    }

    return baseUrl;
  };

  // Check for first visit and manage the congrats banner
  useEffect(() => {
    // Only run on client side
    if (typeof window === "undefined" || !petitionSlug) return;

    const storageKey = `visited_share_page_${petitionSlug}`;
    const hasVisitedBefore = localStorage.getItem(storageKey);

    if (!hasVisitedBefore && hasSigned) {
      setShowCongratsBanner(true);

      // Set localStorage to track that user has seen the congrats banner
      localStorage.setItem(storageKey, "true");
    }
  }, [petitionSlug, hasSigned]);

  // Conditionally check signatures and potentially redirect
  useEffect(() => {
    if (!isAuthLoaded || isLoading || signatureLoading) return;

    if (!userInfo) {
      router.push(`/petitions/${petitionSlug}`);
      return;
    }

    if (response?.success && !hasSigned) {
      router.push(`/petitions/${petitionSlug}`);
    }
  }, [response, hasSigned, userInfo, router, petitionSlug, isLoading, signatureLoading, isAuthLoaded]);

  // Handle loading state
  if (isLoading || signatureLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <ReloadIcon className="h-10 w-10 animate-spin mb-4" />
        <p className="text-lg">Loading...</p>
      </div>
    );
  }

  // If no response or error, show error
  if (!response || error || !response.success) {
    return (
      <div className="max-w-3xl mx-auto text-center py-16 bg-card rounded-lg border border-border">
        <h2 className="text-2xl font-bold text-red-500 mb-4">
          {response?.message || response?.error || "Failed to load petition"}
        </h2>
        <p className="text-muted-foreground mb-6">
          There was an error loading this petition.
        </p>
        <Button onClick={() => router.push("/petitions")}>
          Return to all petitions
        </Button>
      </div>
    );
  }

  const petition: Petition = response.data;

  const shareUrl = getShareUrl();

  // Function to handle copying the link
  const copyLinkToClipboard = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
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

  // Handle native share functionality
  const handleShareTo = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: petition.title,
          text: `I just signed this petition to make this conversation happen!\n\nHelp bring "${petition.title}" to life by signing here: ${shareUrl}`,
          url: shareUrl,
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

  const getTweetText = () => {
    let tweetText = "";
    const shareUrlWithRef = getShareUrl(); // Use the share URL with referral code

    if (petition.speakers && petition.speakers.length > 0) {
      // Check if ALL speakers have X handles
      const allSpeakersHaveHandles = petition.speakers.every(speaker =>
        speaker.x_handle && typeof speaker.x_handle === "string"
      );
      if (allSpeakersHaveHandles) {
        // If ALL speakers have X handles, include them in the tweet
        const speakerHandles = petition.speakers
          .map(speaker => `@${speaker.x_handle!.replace("@", "")}`)
          .join(" & ");

        tweetText = encodeURIComponent(`I just signed this petition to make this conversation happen!\n\nJoin me in bringing ${speakerHandles} together for "${petition.title}" \n\nSign here: ${shareUrlWithRef}\n\nPowered by: @dlogosxyz`);
      } else {
        // Fall back to generic tweet if any speakers don't have X handles
        tweetText = encodeURIComponent(`I just signed this petition to make this conversation happen!\n\nHelp bring "${petition.title}" to life by signing here: \n\n${shareUrlWithRef} \n\nPowered by: @dlogosxyz`);
      }
    } else {
      // Generic tweet when no speakers exist
      tweetText = encodeURIComponent(`I just signed this petition to make this conversation happen!\n\nHelp bring "${petition.title}" to life by signing here: \n\n${shareUrlWithRef} \n\nPowered by: @dlogosxyz`);
    }
    return tweetText;
  };

  // Handle Twitter sharing with pre-populated message
  const handleTwitterShare = (updatedText?: string) => {
    // Use the updated text from TweetPreviewBox if provided, otherwise fallback to getTweetText()
    // getTweetText() already returns encoded text, but updatedText is not encoded
    const tweetText = updatedText ? encodeURIComponent(updatedText) : getTweetText();

    const twitterUrl = `https://twitter.com/intent/tweet?text=${tweetText}`;

    // Try to open the window and check if it was blocked
    const newWindow = window.open(twitterUrl, "_blank");

    if (!newWindow || newWindow.closed || typeof newWindow.closed == "undefined") {
      toast({
        title: "Popup blocked",
        description: "Please allow popups for this site to share on X (Twitter)",
        variant: "destructive"
      });
    }

    // Track the event with our safe analytics function
    captureEvent("petition_v1:petition_share", {
      petition_slug: petitionSlug,
      platform: "X (Twitter)"
    });
  };

  // Add handlers for other share methods
  const handleFacebookShare = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank");

    // Track the event with our safe analytics function
    captureEvent("petition_v1:petition_share", {
      petition_slug: petitionSlug,
      platform: "Facebook"
    });
  };

  const handleEmailShare = () => {
    window.open(`mailto:?subject=${encodeURIComponent(`Support this petition: ${petition.title}`)}&body=${encodeURIComponent(`Check out this petition: ${petition.title}\n\n${shareUrl}`)}`, "_blank");

    // Track the event with our safe analytics function
    captureEvent("petition_v1:petition_share", {
      petition_slug: petitionSlug,
      platform: "Email"
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-2">
      {/* Congratulatory Banner */}
      {showCongratsBanner && (
        <Alert className="mb-8 bg-gradient-to-r from-purple-50/80 via-purple-100/80 to-blue-50/80 border-purple-100 dark:from-purple-950/50 dark:to-blue-600/50 dark:border-purple-800 shadow-lg relative overflow-hidden rounded-xl backdrop-blur-sm">
          {/* Confetti background effect */}
          <div className="absolute inset-0 opacity-20">
            <div className="absolute top-1 left-2 w-2 h-2 bg-yellow-400 rounded-full animate-pulse"></div>
            <div className="absolute top-3 right-5 w-1.5 h-1.5 bg-blue-500 rounded-full animate-pulse delay-75"></div>
            <div className="absolute bottom-2 left-1/4 w-2 h-2 bg-green-400 rounded-full animate-pulse delay-100"></div>
            <div className="absolute bottom-4 right-1/4 w-1 h-1 bg-pink-500 rounded-full animate-pulse delay-150"></div>
            <div className="absolute top-1/2 left-1/3 w-1.5 h-1.5 bg-purple-400 rounded-full animate-pulse delay-200"></div>
            <div className="absolute top-1/3 right-1/3 w-1 h-1 bg-red-500 rounded-full animate-pulse delay-300"></div>
          </div>

          <div className="flex flex-col items-center justify-center w-full py-4">
            <div className="text-3xl animate-bounce flex justify-center items-center mb-3 gap-1">
              <span>🔥</span><span>🎉</span><span>🔥</span>
            </div>
            <AlertTitle className="text-purple-700 dark:text-purple-400 font-medium text-2xl text-center">
              {selectedMessage}
            </AlertTitle>
          </div>
        </Alert>
      )}

      {/* Progress Steps with Back Button */}
      <div className="relative mb-8">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/petitions/${petitionSlug}/comment`)}
          className="absolute -left-4 top-1/2 -translate-y-1/2 flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors z-10"
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Back</span>
        </Button>
        <ProgressSteps currentStep={3} />
      </div>

      {/* Main heading for the sharing page */}
      <div className="mb-10 mt-2 text-center">
        <h1 className="text-5xl font-bold mb-4">Help bring others into the dialogue!</h1>
        <p className="text-xl md:text-lg md:whitespace-nowrap mb-6 max-w-2xl mx-auto">Share on X (Twitter) to exponentially increase the chances this conversation happens.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left Column - Share Options */}
        <div>
          {/* X Tweet Preview Box */}
          <TweetPreviewBox
            tweetText={getTweetText()}
            onShare={handleTwitterShare}
            imageUrl={petition.image_url}
          />
        </div>

        {/* Right Column - Petition Info */}
        <div className="space-y-6">
          {/* Petition Context Card */}
          <Card className="min-h-[238px] flex flex-col hover:shadow-md transition-all duration-300 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-950 border-gray-200/80 dark:border-gray-800/80">
            <CardContent className="p-6 flex-1 flex flex-col">
              <h2 className="text-xl font-bold">{petition.title}</h2>
              {petition.speakers && petition.speakers.length > 0 && (
                <div className="flex-1 flex items-center justify-center">
                  <div className="flex flex-wrap justify-center gap-4">
                    {petition.speakers.map((speaker, index) => (
                      <div key={index} className="flex flex-col items-center transition-all duration-300 hover:scale-105 group">
                        <div className="w-16 h-16 rounded-full overflow-hidden relative mb-2 border-2 border-purple-200 dark:border-purple-700 group-hover:border-purple-400 dark:group-hover:border-purple-500 transition-all duration-300 shadow-sm">
                          {speaker.image_url ? (
                            <Image
                              src={speaker.image_url}
                              alt={speaker.name || ""}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                              <User className="h-8 w-8 text-gray-400" />
                            </div>
                          )}
                        </div>
                        <span className="text-sm font-medium">{speaker.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Copy Link Component */}
          <Card className="mb-6 flex flex-col hover:shadow-md transition-all duration-300 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-950 border-gray-200/80 dark:border-gray-800/80">
            <CardContent className="p-6 flex-1 flex flex-col">
              <h3 className="text-2xl font-bold mb-4">
                Share this petition with at least one person you know!
              </h3>
              <div className="mb-2">
                <p className="text-sm font-medium mb-1">Your unique link</p>
                <div className="flex gap-3 items-stretch">
                  <div className="flex-1 bg-background border border-border rounded-md px-4 py-2 flex items-center truncate">
                    <span className="text-sm text-muted-foreground">{shareUrl}</span>
                  </div>
                  <Button
                    variant="outline"
                    className="flex items-center justify-center gap-2 transition-all duration-300 ease-in-out hover:bg-gray-100 dark:hover:bg-gray-800"
                    onClick={copyLinkToClipboard}
                  >
                    {copied ? <CheckCircle2 className="h-4 w-4 mr-1" /> : <Copy className="h-4 w-4 mr-1" />}
                    Copy link
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Other Sharing Options - Minimized */}
          <details className="mb-6 text-sm">
            <summary className="font-medium cursor-pointer mb-2 text-muted-foreground hover:text-foreground transition-colors duration-200">
              Other sharing options
            </summary>
            <div className="grid grid-cols-3 gap-2 mt-2">
              <Button
                variant="outline"
                size="sm"
                className="flex items-center justify-center gap-1 p-2"
                onClick={handleFacebookShare}
              >
                <div className="w-4 h-4 text-blue-600">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                  </svg>
                </div>
                <span>Facebook</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex items-center justify-center gap-1 p-2"
                onClick={() => {
                  let shareText = `I just signed this petition to make this conversation happen!\n\nHelp bring "${petition.title}" to life by signing here: \n\n${shareUrl} \n\nPowered by: @dlogosxyz`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank");
                  captureEvent("petition_v1:petition_share", { petition_slug: petitionSlug, platform: "WhatsApp" });
                }}
              >
                <div className="w-4 h-4 text-green-500">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </div>
                <span>WhatsApp</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex items-center justify-center gap-1 p-2"
                onClick={() => {
                  let shareText = `I just signed this petition to make this conversation happen!\n\nHelp me bring "${petition.title}" to life! \n\nPowered by: @dLogos`;
                  window.open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`, "_blank");
                  captureEvent("petition_v1:petition_share", { petition_slug: petitionSlug, platform: "Telegram" });
                }}
              >
                <div className="w-4 h-4 text-blue-500">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                    <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
                  </svg>
                </div>
                <span>Telegram</span>
              </Button>
            </div>
          </details>
        </div>
      </div>
      {/* Community link */}
      <div className="mb-6 mt-10 text-center">
        <Button
          variant="ghost"
          className="flex mx-auto items-center gap-2 hover:bg-purple-50 dark:hover:bg-purple-900/20 hover:text-purple-600 dark:hover:text-purple-400 transition-all duration-300"
          onClick={() => window.open(DISCORD_INVITE_URL, "_blank")}
        >
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
          </svg>
          Talk with others who&apos;ve signed this petition
        </Button>
        <p className="text-xs text-muted-foreground mt-1">
          Connect with fellow supporters to discuss this petition
        </p>
      </div>
      {/* Footer navigation */}
      <div className="mt-16 border-t border-gray-200 dark:border-gray-800 pt-8 pb-4">


        {/* Skip for now link */}
        <div className="text-center">
          <Link
            href={`/petitions/${petitionSlug}`}
            className="text-purple-600 hover:text-purple-700 dark:text-purple-500 dark:hover:text-purple-300 text-md font-medium transition-colors duration-200"
          >
            Skip for now
          </Link>
        </div>
      </div>
    </div>
  );
}
