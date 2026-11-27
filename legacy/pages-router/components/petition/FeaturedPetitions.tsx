"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef, useMemo } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { CheckIcon, HeartIcon } from "@radix-ui/react-icons";
import { MessageCircle } from "lucide-react";
import { Petition, PetitionSpeaker, PetitionSignature } from "@/interfaces/petition";
import { captureEvent } from "@/utils/analytics";
import { useAuthState } from "@/hooks/useAuthState";
import { SpeakerCardDialog } from "@/components/petition/SpeakerCardDialog";
import { ShareDialog } from "@/components/ShareDialog";
import { useSignatureData } from "@/hooks/useSignatureData";
import { useSignPetition } from "@/hooks/useSignPetition";
import { useRouter } from "next/navigation";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { SignatureMilestone } from "@/components/petition/SignatureMilestone";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, getAvatarImageUrl, formatCurrency } from "utils/utils";
import { FanTooltip } from "@/components/FanTooltip";

// Avatar Stack Component for showing multiple supporters
function AvatarStack({ signatures, maxVisible = 8, size = "md" }: {
  signatures: PetitionSignature[],
  maxVisible?: number,
  size?: "sm" | "md" | "lg"
}) {
  const [hoveredSignature, setHoveredSignature] = useState<string | null>(null);
  const [hoverTimeout, setHoverTimeout] = useState<NodeJS.Timeout | null>(null);
  const [isTooltipHovered, setIsTooltipHovered] = useState(false);
  const [isAvatarHovered, setIsAvatarHovered] = useState(false);

  const sizeClasses = {
    sm: "h-6 w-6 border-1",
    md: "h-8 w-8 border-2",
    lg: "h-10 w-10 border-2"
  };

  const offsetClasses = {
    sm: "-ml-2",
    md: "-ml-3",
    lg: "-ml-4"
  };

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

  if (!signatures || signatures.length === 0) return null;

  return (
    <div className="flex items-center">
      <div className="flex">
        {signatures.slice(0, maxVisible).map((signature, index) => (
          <div
            key={signature.id}
            className="relative cursor-pointer"
            style={{ zIndex: maxVisible - index }}
            onMouseEnter={() => handleAvatarMouseEnter(signature.id)}
            onMouseLeave={handleAvatarMouseLeave}
          >
            <Avatar
              className={cn(
                sizeClasses[size],
                "border-background bg-muted ring-2 ring-background transition-transform hover:scale-110 hover:z-10 relative",
                index > 0 && offsetClasses[size]
              )}
            >
              <AvatarImage
                src={getAvatarImageUrl(signature.signer?.image_url) || ""}
                alt={signature.display_name}
                className="transition-all duration-200"
              />
              <AvatarFallback className="text-xs font-semibold bg-gradient-to-br from-primary/20 to-primary/10">
                {signature.display_name?.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <FanTooltip
              signature={signature}
              isVisible={hoveredSignature === signature.id}
              onMouseEnter={handleTooltipMouseEnter}
              onMouseLeave={handleTooltipMouseLeave}
            />
          </div>
        ))}
      </div>
      {signatures.length > maxVisible && (
        <div className={cn(
          "flex items-center justify-center bg-muted text-muted-foreground font-semibold rounded-full border-2 border-background",
          sizeClasses[size],
          offsetClasses[size]
        )}>
          <span className="text-xs">+{signatures.length - maxVisible}</span>
        </div>
      )}
    </div>
  );
}

// Social Activity Indicator
function SocialActivityIndicator({ petition, signatures, currentIndex }: { petition: Petition, signatures: PetitionSignature[], currentIndex: number }) {
  const recentSignatures = signatures?.slice(0, 3) || [];
  const hasRecentActivity = recentSignatures.length > 0;
  //const showLiveCampaignBadge = currentIndex === 0 && hasRecentActivity;
  const showLiveCampaignBadge = false;
  const hasCurrentAmount = petition.current_amount != null && petition.current_amount !== 0 && Number(petition.current_amount) > 0;

  // Show badges if there's a hot status, live campaign, or current amount
  const shouldShowBadges = petition.status === "hot" || showLiveCampaignBadge || hasCurrentAmount;

  if (!shouldShowBadges) return null;

  return (
    <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
      {/* Hot Badge - shows for any petition with "hot" status, but not when live campaign badge is shown */}
      {petition.status === "hot" && !showLiveCampaignBadge && (
        <div className="bg-red-500/90 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1">
          <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
          <span className="font-semibold">Hot 🔥</span>
        </div>
      )}

      {/* Live Campaign Badge - only shows for first petition */}
      {showLiveCampaignBadge && (
        <TooltipProvider>
          <Tooltip delayDuration={0}>
            <TooltipTrigger asChild>
                                    <a
                        href="https://app.galxe.com/quest/bCNmZBSzJCbo4W8jEntmLz/GCmU7tfzZq"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-green-500/90 hover:bg-green-600/90 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1 transition-colors duration-200 cursor-pointer"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (typeof window !== "undefined") {
                            window.open("https://app.galxe.com/quest/bCNmZBSzJCbo4W8jEntmLz/GCmU7tfzZq", "_blank");
                          }
                        }}
                      >
                <div className="w-2 h-2 bg-white rounded-full animate-ping mr-2" />
                <span className="font-semibold">Live Campaign <span className="text-lg">⚡</span></span>
              </a>
            </TooltipTrigger>
            <TooltipContent side="left">
              <p>Click to visit the campaign page</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}

      {/* $ Badge - shows when current_amount is not zero */}
      {petition.status === "crowdfunding" && hasCurrentAmount && (
        <div className="bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 text-yellow-900 px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1 relative overflow-hidden group transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg cursor-pointer">
          <span className="font-semibold relative z-10">{formatCurrency(petition.current_amount)}</span>
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
        </div>
      )}
    </div>
  );
}

// Dynamic Supporter Comments Carousel
function SupporterCommentsCarousel({ signatures }: { signatures: PetitionSignature[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const commentsWithText = signatures?.filter(s => s.comment && s.comment.trim()) || [];

  useEffect(() => {
    if (commentsWithText.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % commentsWithText.length);
    }, 4000);

    return () => clearInterval(interval);
  }, [commentsWithText.length]);

  if (commentsWithText.length === 0) return null;

  const currentComment = commentsWithText[currentIndex];

  return (
    <div className="relative overflow-hidden h-20">
      <div
        className="flex transition-transform duration-500 ease-in-out"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {commentsWithText.map((signature, index) => (
          <div key={signature.id} className="w-full flex-shrink-0 flex items-start gap-3 p-4 bg-muted/30 rounded-lg">
            <Avatar className="h-8 w-8 flex-shrink-0">
              <AvatarImage src={getAvatarImageUrl(signature.signer?.image_url) || ""} alt={signature.display_name} />
              <AvatarFallback className="text-xs">
                {signature.display_name?.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-muted-foreground line-clamp-1 italic">
                &ldquo;{signature.comment}&rdquo;
              </p>
              <p className="text-xs text-muted-foreground mt-1 font-medium">
                — {signature.display_name}
                {signature.signer?.x_handle && (
                  <span className="text-primary ml-1">
                    {signature.signer?.x_handle}
                  </span>
                )}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Indicator dots */}
      {commentsWithText.length > 1 && (
        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 flex gap-1">
          {commentsWithText.map((_, index) => (
            <button
              key={index}
              className={cn(
                "w-1.5 h-1.5 rounded-full transition-all duration-200",
                index === currentIndex ? "bg-primary" : "bg-muted-foreground/30"
              )}
              onClick={() => setCurrentIndex(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FeaturedPetitionSignButton({ petition, userSignedIn }: { petition: Petition, userSignedIn: boolean }) {
  const router = useRouter();
  const { hasSigned, isLoading } = useSignatureData(petition.slug);
  const { handleSign, isSigning, error: signError } = useSignPetition({
    petitionSlug: petition.slug,
    petitionTitle: petition.title,
  });

  const handleSignButtonClick = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await handleSign(e);
    router.push(`/petitions/${petition.slug}/comment`);
  };

  // Victory badge for specific petition (hardcoded slug check - update this slug as needed)
  if (petition.slug === "victory-petition-slug") {
    return (
      <Button
        size="lg"
        className="flex-1 bg-green-600 hover:bg-green-600 text-white font-medium flex items-center justify-center cursor-default"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 16L3 5L8.5 10L12 4L15.5 10L21 5L19 16H5M19 19C19 19.6 18.6 20 18 20H6C5.4 20 5 19.6 5 19V18H19V19Z" />
        </svg>
        Victory
      </Button>
    );
  }

  if (hasSigned) {
    return (
      <Button
        size="lg"
        className="flex-1 bg-muted text-muted-foreground hover:bg-muted/90 cursor-default"
        disabled
      >
        <CheckIcon className="h-4 w-4 text-green-500" />
        Signed
      </Button>
    );
  }

  if (userSignedIn) {
    return (
      <>
        {signError && <p className="text-destructive text-sm mb-2">{signError}</p>}
        <Button
          size="lg"
          className="flex-1 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 text-white font-semibold transition-all duration-200 transform"
          onClick={handleSignButtonClick}
          disabled={isSigning}
        >
          {isSigning ? "Signing..." : "Sign"}
        </Button>
      </>
    );
  }

  return (
    <Button
      size="lg"
      className="flex-1 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 text-white font-semibold transition-all duration-200 transform"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        captureEvent("petition_v1:sign_button_click", { petition_slug: petition.slug });
        window.location.href = `/petitions/${petition.slug}?sign=focusOnField`;
      }}
    >
      Sign Petition
    </Button>
  );
}

interface FeaturedPetitionsProps {
  title?: string;
  subtitle?: string;
  className?: string;
}

export function FeaturedPetitions({
  title = "Featured Conversations",
  className = ""
}: FeaturedPetitionsProps) {
  const { userSignedIn } = useAuthState();

  // State for speaker dialog
  const [selectedSpeaker, setSelectedSpeaker] = useState<PetitionSpeaker | null>(null);
  const [selectedSpeakerIndex, setSelectedSpeakerIndex] = useState(0);
  const [speakersForDialog, setSpeakersForDialog] = useState<PetitionSpeaker[]>([]);
  const [speakerDialogOpen, setSpeakerDialogOpen] = useState(false);

  // Add state for topic dropdown (similar to ClientPetitionsList)
  const [activeTopicDropdown, setActiveTopicDropdown] = useState<string | null>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch featured petitions from API
  const { data: featuredPetitionsData, isLoading: petitionsLoading, error: petitionsError } = useSWR(
    "/api/v2/petitions?is_featured=true",
    null,
    {
      revalidateOnMount: true,
      dedupingInterval: 10000, // 10 seconds
    }
  );

  const featuredPetitions: Petition[] = featuredPetitionsData?.data || [];

  // Check if user has signed the first petition (for progress bar)
  const firstPetitionSlug = featuredPetitions[0]?.slug;
  const { hasSigned: hasSignedFirst } = useSignatureData(firstPetitionSlug);

  // Fetch signatures data only for the first petition
  const {
    data: firstPetitionSignatures,
    isLoading: firstPetitionSignaturesLoading,
    error: firstPetitionSignaturesError
  } = useSWR(
    firstPetitionSlug ? `/api/v2/petitions/${firstPetitionSlug}/signatures?with_comment=true&limit=12` : null,
    null,
    {
      revalidateOnMount: true,
      dedupingInterval: 30000, // 30 seconds
    }
  );

  const isLoading = petitionsLoading || firstPetitionSignaturesLoading;
  const hasError = petitionsError || firstPetitionSignaturesError;

  const handleSpeakerClick = (speaker: PetitionSpeaker, allSpeakers: PetitionSpeaker[], index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedSpeaker(speaker);
    setSelectedSpeakerIndex(index);
    setSpeakersForDialog(allSpeakers);
    setSpeakerDialogOpen(true);
  };

  // Add topic handling functions (similar to ClientPetitionsList)
  const handleTopicSelectionInPetition = (topic: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

                        // Navigate to petitions page with topic filter
                    if (typeof window !== "undefined") {
                      window.location.href = `/petitions?topics=${encodeURIComponent(topic)}`;
                    }

    // Close dropdown if needed
    setActiveTopicDropdown(null);
  };

  // Helper functions for handling the dropdown (similar to ClientPetitionsList)
  const handleCloseDropdown = () => {
    // Clear any existing timeout
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
    }

    // Set a new timeout to close the dropdown after a delay
    closeTimeoutRef.current = setTimeout(() => {
      setActiveTopicDropdown(null);
      closeTimeoutRef.current = null;
    }, 500); // 500ms delay before closing
  };

  const handleKeepDropdownOpen = () => {
    // Clear the timeout if user moved back to dropdown
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  // Add a function to reorder topics so selected ones appear first (simplified for featured petitions)
  const getOrderedTopics = (topics: string[]) => {
    if (!topics || topics.length === 0) return [];
    return [...topics]; // For featured petitions, we'll keep the original order
  };

  const orderedTopicsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    featuredPetitions.forEach(petition => {
      if (petition.topics && petition.topics.length > 0) {
        map.set(petition.slug, getOrderedTopics(petition.topics));
      }
    });
    return map;
  }, [featuredPetitions]);

  if (!featuredPetitionsData && !petitionsLoading) {
    return null;
  }

  if (isLoading) {
    return (
      <section className={`mb-12 hidden md:block ${className}`}>
        <h2 className="text-2xl font-bold mb-8 text-center">{title}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[1, 2, 3].map((index) => (
            <div key={index} className="animate-pulse">
              <Card className="h-full">
                <div className="relative w-full bg-muted rounded-t-lg" style={{ paddingBottom: "56.25%" }} />
                <CardHeader>
                  <div className="h-6 bg-muted rounded w-3/4" />
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="h-4 bg-muted rounded" />
                    <div className="h-4 bg-muted rounded w-2/3" />
                  </div>
                </CardContent>
                <CardFooter>
                  <div className="h-10 bg-muted rounded w-full" />
                </CardFooter>
              </Card>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (hasError || featuredPetitions.length === 0) {
    console.error("Error loading featured petitions or no petitions found");
    return null;
  }

  return (
    <section className={`mb-12 hidden md:block ${className}`}>
      <h2 className="text-4xl font-bold mb-8 text-left">{title}</h2>

      <div className={`grid gap-8 ${featuredPetitions.length === 1
        ? "grid-cols-1 max-w-4xl mx-auto"
        : featuredPetitions.length === 2
          ? "grid-cols-1 lg:grid-cols-2"
          : "grid-cols-1 lg:grid-cols-3 lg:grid-rows-2"
        }`}>
        {featuredPetitions.map((petition: Petition, index: number) => {
          const isFirstCard = index === 0;
          const signaturesData = isFirstCard ? firstPetitionSignatures?.data : null;
          const signatures = signaturesData?.signatures || [];

          return (
            <div key={petition.slug} className={`block ${isFirstCard && featuredPetitions.length > 1 ? "lg:col-span-2 lg:row-span-2" : ""}`}>
              <Card className={cn(
                "h-full overflow-hidden transition-all duration-300 hover:shadow-2xl hover:border-primary/50 transform group flex flex-col relative",
                isFirstCard ? "border-primary/30 shadow-lg" : "hover:shadow-xl"
              )}>
                <Link href={`/petitions/${petition.slug}`} className="block flex-grow flex flex-col">
                  <div className="relative w-full" style={{ paddingBottom: isFirstCard ? "45%" : "56.25%" }}>
                    <div className="absolute inset-0 bg-muted">
                      <Image
                        src={petition.image_url}
                        blurDataURL={`${petition.image_url}?width=20`}
                        alt={petition.title}
                        width={isFirstCard ? 800 : 600}
                        height={isFirstCard ? 360 : 337}
                        quality={75}
                        priority={true}
                        loading="eager"
                        style={{
                          objectFit: "cover",
                          width: "100%",
                          height: "100%",
                          position: "absolute",
                          top: 0,
                          left: 0
                        }}
                        className="transition-transform duration-300"
                      />
                      {/* Gradient overlay for better text readability */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
                    </div>

                    {/* Social activity indicator */}
                    <SocialActivityIndicator petition={petition} signatures={signatures} currentIndex={index} />

                    {/* Avatar stack overlay on image */}
                    {signatures.length > 0 && (
                      <div className="absolute bottom-4 left-4 flex items-center gap-2">
                        <AvatarStack signatures={signatures} maxVisible={isFirstCard ? 8 : 5} size={isFirstCard ? "lg" : "md"} />
                        <div className="bg-black/20 backdrop-blur-sm text-white px-2 py-1 rounded-full text-xs font-medium">
                          {petition.total_signatures_count} supporters
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Speaker names instead of avatars */}
                  {petition.speakers && petition.speakers.length > 0 && (
                    <div className="px-6 pt-4 pb-0">
                      <p className="text-sm text-muted-foreground">
                        {petition.speakers.slice(0, 3).map((speaker, idx) => (
                          <span key={idx}>
                            <span
                              className="hover:text-primary cursor-pointer transition-colors"
                              onClick={(e) => handleSpeakerClick(speaker, petition.speakers || [], idx, e)}
                            >
                              {speaker.name || `Speaker ${idx + 1}`}
                            </span>
                            {idx < (petition.speakers ? Math.min(petition.speakers.length, 3) - 1 : 0) && <span> x </span>}
                          </span>
                        ))}
                        {petition.speakers.length > 3 && <span> +{petition.speakers.length - 3}</span>}
                      </p>
                    </div>
                  )}

                  {/* Enhanced content */}
                  <div className="flex flex-col flex-grow p-6">
                    <div className="flex-grow">
                      <h3 className={cn(
                        "font-bold transition-colors duration-300 group-hover:text-primary line-clamp-2 mb-3",
                        isFirstCard ? "text-3xl" : "text-2xl"
                      )}>
                        {petition.title}
                      </h3>

                      {/* Description - only show on first card */}
                      {isFirstCard && (
                        <p className="text-muted-foreground leading-relaxed line-clamp-3 mb-6 text-xl">
                          {petition.hook}
                        </p>
                      )}

                      {/* Enhanced supporter comments section for first card */}
                      {isFirstCard && signatures.length > 0 && (
                        <div className="mb-6">
                          <div className="flex items-center gap-2 mb-3">
                            <MessageCircle className="h-4 w-4 text-primary" />
                            <h4 className="text-sm font-semibold text-muted-foreground">Community Pulse</h4>
                          </div>
                          <SupporterCommentsCarousel signatures={signatures} />
                        </div>
                      )}

                      {/* Progress bar - only show on first card */}
                      {isFirstCard && (
                        <div className="">
                          <SignatureMilestone signatureCount={petition.total_signatures_count || 0} hasSigned={hasSignedFirst} />
                        </div>
                      )}

                      {/* Add topics and supporters section for non-first cards */}
                      {!isFirstCard && (
                        <div className="mt-auto">
                          <div className="flex items-center text-sm">
                            {/* Topics section */}
                            {petition.topics && petition.topics.length > 0 && (
                              <div className="flex items-center mr-2">
                                <div className="flex items-center gap-1.5">
                                  {(() => {
                                    const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                    return orderedTopics.length > 0 && (
                                      <span
                                        key={0}
                                        className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                        onClick={(e) => handleTopicSelectionInPetition(orderedTopics[0], e)}
                                      >
                                        {orderedTopics[0]}
                                      </span>
                                    );
                                  })()}

                                  {(() => {
                                    const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                    return orderedTopics.length > 1 && orderedTopics[0].length <= 15 &&
                                      (orderedTopics[0].length + orderedTopics[1].length <= 25) && (
                                        <span
                                          key={1}
                                          className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                          onClick={(e) => handleTopicSelectionInPetition(orderedTopics[1], e)}
                                        >
                                          {orderedTopics[1]}
                                        </span>
                                      );
                                  })()}

                                  {(() => {
                                    const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                    const displayCount = (orderedTopics[0].length <= 15 &&
                                      (orderedTopics[0].length + (orderedTopics[1]?.length || 0) <= 25)) ? 2 : 1;

                                    return orderedTopics.length > displayCount && (
                                      <div className="relative">
                                        <span
                                          className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                          onMouseEnter={() => {
                                            handleKeepDropdownOpen();
                                            setActiveTopicDropdown(petition.slug);
                                          }}
                                          onMouseLeave={handleCloseDropdown}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (activeTopicDropdown === petition.slug) {
                                              setActiveTopicDropdown(null);
                                            } else {
                                              setActiveTopicDropdown(petition.slug);
                                            }
                                          }}
                                        >
                                          +{orderedTopics.length - displayCount}
                                        </span>

                                        {activeTopicDropdown === petition.slug && (
                                          <div
                                            className="absolute bottom-full left-0 mb-1 z-50 bg-card p-2 rounded-md border border-border shadow-lg min-w-[150px]"
                                            onMouseEnter={handleKeepDropdownOpen}
                                            onMouseLeave={handleCloseDropdown}
                                          >
                                            <div className="flex flex-wrap gap-1.5">
                                              {orderedTopics.slice(displayCount).map((topic, index) => (
                                                <span
                                                  key={index}
                                                  className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                                  onClick={(e) => {
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    setActiveTopicDropdown(null);
                                                    handleTopicSelectionInPetition(topic);
                                                  }}
                                                >
                                                  {topic}
                                                </span>
                                              ))}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </div>
                              </div>
                            )}

                            {/* Separator and Supporters count grouped together */}
                            <div className="flex items-center shrink-0">
                              {/* Center dot separator */}
                              {petition.topics && petition.topics.length > 0 && (
                                <div className="mx-2 text-muted-foreground">•</div>
                              )}

                              {/* Supporters count */}
                              <div className="flex items-center">
                                <div className="mr-1">
                                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-1 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                                    <circle cx="9" cy="7" r="4"></circle>
                                    <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                                  </svg>
                                </div>
                                <span className="font-medium">
                                  {petition.total_signatures_count ? petition.total_signatures_count : 0}
                                  <span className="hidden sm:inline">
                                    {petition.total_signatures_count && petition.total_signatures_count === 1 ? " supporter" : " supporters"}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                    </div>
                  </div>
                </Link>

                <CardFooter className="flex flex-row space-x-4 pt-0 pb-6 px-6">
                  <div
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="flex-1"
                  >
                    <ShareDialog
                      title={petition.title}
                      shareUrl={typeof window !== "undefined" ? `${window.location.origin}/petitions/${petition.slug}` : ""}
                      shareText={`Join the conversation! "${petition.title}" - Help make this important dialogue happen`}
                      speakers={petition.speakers}
                      onShare={(platform) => captureEvent("petition_v1:petition_share", { petition_slug: petition.slug, platform })}
                    >
                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full transition-all duration-200 hover:border-primary hover:text-primary"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2">
                          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                          <polyline points="16 6 12 2 8 6" />
                          <line x1="12" y1="2" x2="12" y2="15" />
                        </svg>
                        Share
                      </Button>
                    </ShareDialog>
                  </div>
                  <FeaturedPetitionSignButton petition={petition} userSignedIn={userSignedIn} />
                </CardFooter>
              </Card>
            </div>
          );
        })}
      </div>

      {/* Speaker Dialog */}
      {selectedSpeaker && (
        <SpeakerCardDialog
          speaker={selectedSpeaker}
          allSpeakers={speakersForDialog}
          currentIndex={selectedSpeakerIndex}
          open={speakerDialogOpen}
          onOpenChange={setSpeakerDialogOpen}
        />
      )}
    </section>
  );
} 
