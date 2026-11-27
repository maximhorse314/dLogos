"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { User, Copy, CheckCircle2, ChevronLeft, Share2, X } from "lucide-react";
import { ReloadIcon } from "@radix-ui/react-icons";
import type { Petition, PetitionBacker } from "@/interfaces/petition";
import { toast } from "@/components/ui/use-toast";
import { captureEvent } from "@/utils/analytics";
import { useAuthState } from "@/hooks/useAuthState";
import { usePetitionBackers } from "@/hooks/usePetitionBackers";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function SharePledgePage() {
  const { userInfo, isLoaded: isAuthLoaded } = useAuthState();
  const router = useRouter();
  const params = useParams();
  const petitionSlug = params?.slug as string;
  const [copied, setCopied] = useState(false);
  const [showCongratsBanner, setShowCongratsBanner] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  // Fetch petition data
  const { data: response, error, isLoading } = useSWR(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}` : null
  );

  // Fetch backers data
  const { data: backersData, error: backersError, isLoading: backersLoading } = usePetitionBackers(petitionSlug);

  // Check for first visit and manage the congrats banner
  useEffect(() => {
    if (typeof window === "undefined" || !petitionSlug) return;

    const storageKey = `visited_share_pledge_page_${petitionSlug}`;
    const hasVisitedBefore = localStorage.getItem(storageKey);

    if (!hasVisitedBefore) {
      setShowCongratsBanner(true);
      localStorage.setItem(storageKey, "true");
    }
  }, [petitionSlug]);

  // Handle loading state
  if (isLoading || backersLoading) {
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

  // Show error if backers data failed to load
  if (backersError) {
    return (
      <div className="max-w-3xl mx-auto text-center py-16 bg-card rounded-lg border border-border">
        <h2 className="text-2xl font-bold text-red-500 mb-4">
          Failed to load backers data
        </h2>
        <p className="text-muted-foreground mb-6">
          There was an error loading the backers information.
        </p>
        <Button onClick={() => router.push("/petitions")}>
          Return to all petitions
        </Button>
      </div>
    );
  }

  const petition: Petition = response?.data;
  const goalAmount = petition?.goal_amount || 0;
  const totalRaised = petition?.current_amount || 0;
  const totalPledgers = backersData?.data?.totalBackersCount || 0;
  const progressPercentage = goalAmount > 0 ? (totalRaised / goalAmount) * 100 : 0;
  
  // Get user's pledge amount from backers data
  const pledgeAmount = backersData?.data?.backers?.find(
    (backer: PetitionBacker) => backer.backer?.email === userInfo?.email
  )?.total_amount || 25; // Default to $25 if not found

  // Check if petition data is available
  if (!petition) {
    return (
      <div className="max-w-3xl mx-auto text-center py-16 bg-card rounded-lg border border-border">
        <h2 className="text-2xl font-bold text-red-500 mb-4">
          Petition not found
        </h2>
        <p className="text-muted-foreground mb-6">
          The petition data could not be loaded.
        </p>
        <Button onClick={() => router.push("/petitions")}>
          Return to all petitions
        </Button>
      </div>
    );
  }

  // Generate share URL for the petition
  const getShareUrl = () => {
    const baseUrl = typeof window !== "undefined" ?
      `${window.location.origin}/petitions/${petitionSlug}` :
      "";
    return baseUrl;
  };

  const shareUrl = getShareUrl();

  // Function to handle copying the link
  const copyLinkToClipboard = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setLinkCopied(true);
      toast({
        title: "Link copied!",
        description: "Petition link copied to clipboard",
      });

      captureEvent("petition_v1:petition_share_after_pledge", {
        petition_slug: petitionSlug,
        platform: "Clipboard"
      });

      setTimeout(() => {
        setCopied(false);
        setLinkCopied(false);
      }, 2000);
    }
  };

  const getTweetText = () => {
    const shareUrlWithRef = getShareUrl();
    if (petition.speakers && petition.speakers.length > 0) {
      const allSpeakersHaveHandles = petition.speakers.every(speaker =>
        speaker.x_handle && typeof speaker.x_handle === "string"
      );
      if (allSpeakersHaveHandles) {
        const speakerHandles = petition.speakers
          .map(speaker => `@${speaker.x_handle!.replace("@", "")}`)
          .join(" & ");
        return `I just pledged to support this conversation! 💪\n\nJoin me in supporting ${speakerHandles} to make "${petition.title}" happen.\n\nEvery pledge brings us closer to meaningful dialogue.\n\n${shareUrlWithRef}\n\nPowered by: @dlogosxyz`;
      }
    }
    return `I just pledged $${pledgeAmount} to support this conversation! 🚀\n\nJoin me in supporting "${petition.title}" - making dialogue that can change everything happen.\n\n${shareUrlWithRef}\n\nPowered by: @dlogosxyz`;
  };

  const handleShare = (platform: string, action: () => void) => {
    action();
    captureEvent("petition_v1:petition_share_after_pledge", {
      petition_slug: petitionSlug,
      platform
    });
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 bg-background min-h-screen">
      {/* Back Button */}
      <div className="mb-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/petitions/${petitionSlug}/pledge`)}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back</span>
        </Button>
      </div>

      {/* Impact Section */}
      <Card className="mb-8 bg-gradient-to-br from-purple-50 to-indigo-50 dark:from-purple-950/20 dark:to-indigo-950/20 border-purple-200 dark:border-purple-800">
        <CardContent className="text-center py-8">
          {/* Petition Image */}
          <Avatar className="h-20 w-20 mx-auto mb-4 border-2 border-border">
            <AvatarImage
              src={petition.image_url || ""}
              alt={petition.title}
              className="object-cover"
            />
            <AvatarFallback className="bg-muted text-muted-foreground">
              <User className="h-8 w-8" />
            </AvatarFallback>
          </Avatar>

          {/* Impact Message */}
          <h1 className="text-3xl md:text-4xl font-bold mb-4 text-foreground">
            You&apos;re joining {totalPledgers.toLocaleString()} supporters making an impact
          </h1>

          {/* Pledge Confirmation */}
          <div className="flex items-center justify-center gap-2 text-green-600 dark:text-green-400">
            <CheckCircle2 className="h-5 w-5" />
            <span className="font-medium">You pledged ${pledgeAmount}</span>
          </div>
        </CardContent>
      </Card>

      {/* Main Sharing Card */}
      <Card className="bg-gradient-to-br from-slate-50 to-gray-50 dark:from-slate-950/50 dark:to-gray-950/50 border-slate-200 dark:border-slate-800">
        <CardContent className="p-6 space-y-6">
          {/* Sharing Header */}
          <div className="text-center">
            <h2 className="text-xl font-bold mb-2">Reach more supporters by sharing</h2>
            <p className="text-muted-foreground text-sm">
              We&apos;ve crafted a tailored message based on this campaign for you to share
            </p>
          </div>

          {/* Progress Section */}
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Progress</span>
              <span className="text-sm text-muted-foreground">
                {Math.round(progressPercentage)}% of ${goalAmount.toLocaleString()} goal
              </span>
            </div>
            <div className="relative mb-2">
              <Progress value={progressPercentage} className="h-2" />
              {/* Golden pop effect at progress position */}
              <div
                className="absolute top-0 w-3 h-3 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full shadow-lg transform -translate-y-0.5 -translate-x-1.5 animate-pulse"
                style={{ left: `${progressPercentage}%` }}
              >
                <div className="absolute inset-0 bg-gradient-to-r from-yellow-300 to-amber-400 rounded-full animate-ping opacity-75"></div>
                <div className="absolute inset-0.5 bg-gradient-to-r from-yellow-200 to-amber-300 rounded-full"></div>
              </div>
            </div>
            <div className="text-2xl font-bold text-foreground">
              ${totalRaised.toLocaleString()} pledged
            </div>
          </div>

          {/* Share URL Section */}
          <div className="bg-white dark:bg-gray-900 rounded-lg p-4 border border-slate-200 dark:border-slate-800">
            <div className="mb-3">
              <label className="text-sm font-medium text-muted-foreground">
                Your unique link
              </label>
            </div>
            <div className="flex gap-2">
              <div className="flex-1 bg-muted rounded-md px-3 py-2 text-sm font-mono text-muted-foreground truncate">
                {shareUrl}
              </div>
              <Button
                variant="outline"
                onClick={copyLinkToClipboard}
                className="flex items-center gap-2"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy link
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Social Sharing Buttons */}
          <div className="space-y-3">
            {/* First row - 3 buttons */}
            <div className="grid grid-cols-3 gap-3">
              {/* Facebook */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                onClick={() => handleShare("Facebook", () =>
                  window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, "_blank")
                )}
              >
                <div className="w-6 h-6 text-blue-600 flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
                  </svg>
                </div>
                <span className="text-xs text-center">Facebook</span>
              </Button>

              {/* WhatsApp */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-green-50 dark:hover:bg-green-950/20"
                onClick={() => handleShare("WhatsApp", () =>
                  window.open(`https://wa.me/?text=${encodeURIComponent(getTweetText())}`, "_blank")
                )}
              >
                <div className="w-6 h-6 text-green-600 flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </div>
                <span className="text-xs text-center">WhatsApp</span>
              </Button>

              {/* X (Twitter) */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                onClick={() => handleShare("X (Twitter)", () =>
                  window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(getTweetText())}`, "_blank")
                )}
              >
                <div className="w-6 h-6 text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </div>
                <span className="text-xs text-center">X (Twitter)</span>
              </Button>
            </div>

            {/* Second row - 3 buttons */}
            <div className="grid grid-cols-3 gap-3">
              {/* LinkedIn */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                onClick={() => handleShare("LinkedIn", () =>
                  window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`, "_blank")
                )}
              >
                <div className="w-6 h-6 text-blue-700 flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                </div>
                <span className="text-xs text-center">LinkedIn</span>
              </Button>

              {/* Telegram */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                onClick={() => handleShare("Telegram", () =>
                  window.open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(getTweetText())}`, "_blank")
                )}
              >
                <div className="w-6 h-6 text-blue-500 flex items-center justify-center">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
                  </svg>
                </div>
                <span className="text-xs text-center">Telegram</span>
              </Button>

              {/* More */}
              <Button
                variant="outline"
                className="flex flex-col items-center justify-center gap-2 h-auto py-4 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                onClick={() => {
                  if (navigator.share) {
                    navigator.share({
                      title: petition.title,
                      text: getTweetText(),
                      url: shareUrl,
                    });
                  } else {
                    toast({
                      title: "Sharing not supported",
                      description: "Your browser doesn't support native sharing.",
                      variant: "destructive"
                    });
                  }
                }}
              >
                <div className="w-6 h-6 flex items-center justify-center">
                  <Share2 className="w-6 h-6 text-gray-600 hover:text-blue-600 dark:hover:text-blue-400 transition-colors" />
                </div>
                <span className="text-xs text-center">More</span>
              </Button>
            </div>
          </div>



          {/* Footer */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-center gap-2">
              <p className="text-sm text-muted-foreground">
                Finished sharing?
              </p>
              <Dialog open={showShareModal} onOpenChange={setShowShareModal}>
                <DialogTrigger asChild>
                  <Button
                    variant="link"
                    className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium p-0"
                  >
                    Continue
                  </Button>
                </DialogTrigger>
                <DialogContent className="w-[calc(100vw-2rem)] max-w-lg mx-auto bg-white dark:bg-gray-900 border-0 shadow-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
                  {/* Floating Social Icons - Hidden on mobile */}
                  <div className="absolute inset-0 overflow-hidden pointer-events-none hidden sm:block">
                    {/* LinkedIn */}
                    <div className="absolute top-8 left-8 w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center shadow-lg animate-bounce" style={{ animationDelay: "0s" }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
                        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                      </svg>
                    </div>

                    {/* Reddit */}
                    <div className="absolute top-4 right-16 w-8 h-8 bg-orange-600 rounded-full flex items-center justify-center shadow-lg animate-bounce" style={{ animationDelay: "0.5s" }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
                        <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
                      </svg>
                    </div>

                    {/* TikTok */}
                    <div className="absolute top-16 right-4 w-9 h-9 bg-black rounded-full flex items-center justify-center shadow-lg animate-bounce" style={{ animationDelay: "1s" }}>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="white">
                        <path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
                      </svg>
                    </div>

                    {/* Snapchat */}
                    <div className="absolute top-32 right-8 w-7 h-7 bg-yellow-400 rounded-full flex items-center justify-center shadow-lg animate-bounce" style={{ animationDelay: "1.5s" }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                        <path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.174-.105-.949-.199-2.403.041-3.439.219-.937 1.404-5.957 1.404-5.957s-.359-.719-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.097.118.112.221.085.342-.09.377-.293 1.199-.334 1.363-.053.225-.172.271-.402.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.357-.629-2.746-1.378l-.747 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.624 0 11.99-5.367 11.99-11.987C24.007 5.367 18.641.001 12.017.001z" />
                      </svg>
                    </div>

                    {/* WhatsApp */}
                    <div className="absolute bottom-32 left-4 w-8 h-8 bg-green-500 rounded-full flex items-center justify-center shadow-lg animate-bounce" style={{ animationDelay: "2s" }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
                        <path fillRule="evenodd" clipRule="evenodd" d="M17.415 14.382c-.298-.149-1.759-.867-2.031-.967-.272-.099-.47-.148-.669.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884" />
                      </svg>
                    </div>

                    {/* Profile avatar */}
                    <div className="absolute bottom-16 left-16 w-12 h-12 rounded-full overflow-hidden shadow-lg animate-bounce" style={{ animationDelay: "2.5s" }}>
                      {petition.image_url ? (
                        <Image src={petition.image_url} alt="Profile" width={48} height={48} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full bg-gray-300 flex items-center justify-center">
                          <User className="h-6 w-6 text-gray-600" />
                        </div>
                      )}
                    </div>

                    {/* Additional floating icons */}
                    <div className="absolute bottom-8 right-24 w-6 h-6 bg-gray-400 rounded-full shadow-lg animate-bounce" style={{ animationDelay: "3s" }}></div>
                    <div className="absolute top-24 left-24 w-5 h-5 bg-blue-400 rounded-full shadow-lg animate-bounce" style={{ animationDelay: "3.5s" }}></div>
                  </div>

                  <div className="relative z-10 text-center py-4 px-4 sm:py-8 sm:px-6 w-full box-border">
                    <DialogHeader className="mb-4 sm:mb-6">
                      <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mb-2 sm:mb-4">
                        Let people know about this petition
                      </DialogTitle>
                      <p className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed max-w-sm mx-auto px-2 sm:px-0">
                        Spread the word to friends and family who may be interested in this conversation. Supporting dialogue is better together.
                      </p>
                    </DialogHeader>

                    <div className="space-y-4 px-0">
                      <div className="flex flex-col gap-3 w-full">
                        <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-lg px-3 py-3 text-left overflow-hidden">
                          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">Your unique link</div>
                          <div className="text-sm text-gray-700 dark:text-gray-300 font-mono truncate w-full" title={shareUrl}>
                            {shareUrl.length > 25 ? `${shareUrl.substring(0, 25)}...` : shareUrl}
                          </div>
                        </div>
                        <Button
                          onClick={copyLinkToClipboard}
                          className="bg-black hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 dark:text-black text-white px-4 py-3 rounded-lg font-medium w-full min-h-[48px]"
                        >
                          {linkCopied ? "Link Copied" : "Share link"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Back to Petition Button */}
      <div className="mt-8 text-center">
        <Button
          onClick={() => router.push(`/petitions/${petitionSlug}`)}
          variant="outline"
          className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 px-8 py-3 font-medium"
        >
          Back to Petition
        </Button>
      </div>
    </div>
  );
} 
