import { useState, useCallback, memo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { Button } from "@/components/ui/button";
import { Button as DLDButton } from "@/components/ui/atoms/button/Button";
import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Users, Flame, Star, Loader2 } from "lucide-react";
import { UniversalShare } from "@/components/podcast/v3/universal-share";
import { toast } from "@/components/ui/use-toast";
import { Podcast, PodcastNomination } from "@/interfaces/podcast";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastFavorite } from "@/hooks/usePodcastFavorite";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import {
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
  generatePodGuestUrl,
  cn,
} from "@/utils/utils";
import { AUTH_DIALOG_CONTENT_FOR_PODCAST } from "@/constants";
import { captureEvent } from "@/utils/analytics";
import { FavoriteButton } from "@/components/FavoriteButton";
import { PodcastImage } from "@/components/ui/PodcastImage";

// Auth protected action types
type AuthAction = "favorite" | "vote";

interface PodcastCardProps {
  podcast: Podcast;
  width?: string; // Custom width classes for the card
  hideNominateButton?: boolean; // Hide the nominate guest button
}

// VoteCount component - displays dynamic vote count with revalidation
const VoteCount = memo(({
  podcastId,
  xHandle,
  fallbackVotesCount = 0,
  onMutateRef
}: {
  podcastId: string;
  xHandle?: string;
  fallbackVotesCount?: number;
  onMutateRef?: React.MutableRefObject<(() => void) | null>;
}) => {
  const { count, mutate } = usePodcastNominationVotesCount({
    podcast_id: podcastId,
    x_handle: xHandle,
    distinct_podcast: false,
    distinct_x_handle: false,
    fallbackVotesCount, // Pass fallback to the hook
  });

  // Expose mutate function to parent component via ref
  if (onMutateRef) {
    onMutateRef.current = mutate;
  }

  return (
    <span className="text-xs font-medium text-dld-violet bg-dld-violet/10 px-2 py-0.5 rounded-full">
      {count}
    </span>
  );
});

VoteCount.displayName = "VoteCount";

// NomineeRow component - displays a single nominee with vote count
const NomineeRow = memo(({
  nominee,
  podcastId,
  podcastSlug,
  userSignedIn,
  userInfo,
  onAuthRequired,
  onVoteSuccess,
  onSaveScrollPosition
}: {
  nominee: PodcastNomination;
  podcastId: string;
  podcastSlug: string;
  userSignedIn: boolean;
  userInfo: any;
  onAuthRequired: () => void;
  onVoteSuccess: (nominee: PodcastNomination) => void;
  onSaveScrollPosition: () => void;
}) => {
  const mutateRef = useRef<(() => void) | null>(null);
  const nomineeName = generateDisplayName(nominee.nominee);
  const nomineeImage = getAvatarImageUrl(nominee.nominee?.image_url);
  const guestUrl = generatePodGuestUrl(podcastSlug, nominee.nominee?.x_handle) || "#";

  const handleRowClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onSaveScrollPosition();
  }, [onSaveScrollPosition]);

  const rowContent = (
    <div
      className="flex items-center gap-3 py-1 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] rounded-md px-2 -mx-2 transition-colors cursor-pointer"
      onClick={handleRowClick}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <Avatar className="w-7 h-7 flex-shrink-0 mt-0.5">
            <AvatarImage src={nomineeImage || ""} alt={nomineeName} />
            <AvatarFallback className="text-xs">
              {getInitials(nomineeName)}
            </AvatarFallback>
          </Avatar>
          <span className="font-medium text-sm break-words hyphens-auto line-clamp-2">
            {nomineeName}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <VoteCount
          podcastId={podcastId}
          xHandle={nominee.x_handle}
          fallbackVotesCount={nominee.votes_count || 0}
          onMutateRef={mutateRef}
        />
      </div>
    </div>
  );

  return (
    <Link
      href={guestUrl}
      className="block"
      onClick={handleRowClick}
    >
      {rowContent}
    </Link>
  );
});

NomineeRow.displayName = "NomineeRow";

// MyFavoriteButton component - memoized to prevent unnecessary rerenders
const MyFavoriteButton = memo(({ podcastId, podcastName, userSignedIn, userInfo, onAuthRequired }: {
  podcastId: string;
  podcastName?: string;
  userSignedIn: boolean;
  userInfo: any;
  onAuthRequired: () => void;
}) => {
  const { isFavorited, isLoading, toggleFavorite } = usePodcastFavorite(podcastId);

  const handleFavoriteClick = useCallback(async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Check if user is authenticated
    if (!userSignedIn || !userInfo) {
      onAuthRequired();
      return;
    }

    // User is authenticated, proceed with favorite toggle
    try {
      await toggleFavorite(podcastName);
    } catch (error) {
      console.error("Error toggling podcast favorite:", error);
    }
  }, [userSignedIn, userInfo, toggleFavorite, onAuthRequired, podcastName]);

  return (
    <FavoriteButton
      handleClick={handleFavoriteClick}
      isLoading={isLoading}
      isFavorited={isFavorited}
    />
  );
});

MyFavoriteButton.displayName = "FavoriteButton";

export function PodcastCard({
  podcast,
  width,
  hideNominateButton = false
}: PodcastCardProps) {
  const { userSignedIn, userInfo } = useAuthState();
  const router = useRouter();
  const engage = useNominateFlow();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authAction, setAuthAction] = useState<AuthAction>("favorite");
  const [showUniversalShare, setShowUniversalShare] = useState(false);

  // Fetch top 3 nominations for this podcast
  const { nominations, isLoading: isLoadingNominations } = usePodcastNominations({
    podcastId: podcast.id,
    limitNominations: 3,
    groupByVoter: false,
    includePodcast: false,
    includeVotes: false,
  });

  // Internal function to save current scroll position
  const saveScrollPosition = () => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("podcastGridScrollPosition", window.pageYOffset.toString());
    }
  };

  const topNominees: PodcastNomination[] = nominations as PodcastNomination[];

  // Get auth dialog content based on action
  const getAuthContent = (action: AuthAction) => {
    return AUTH_DIALOG_CONTENT_FOR_PODCAST[action] || {
      title: "Sign in to continue",
      description: "Create an account or sign in to participate in the community.",
      successMessage: "Welcome! You can now participate in the community."
    };
  };

  const showAuthDialogForAction = useCallback((action: AuthAction) => {
    setAuthAction(action);
    setShowAuthDialog(true);
  }, []);


  const handleAlreadyVoted = useCallback((nominee: PodcastNomination) => {
    // Redirect to share page if already voted
    const shareUrl = `/podcasts/${podcast.slug}/guests/${nominee.x_handle?.replace("@", "")}/share`;
    router.push(shareUrl);
  }, [podcast.slug, router]);

  // Modal handlers removed - now using page-based flow

  const authContent = getAuthContent(authAction);

  const handlePodcastClick = () => {
    // Store current scroll position before navigating
    saveScrollPosition();

    captureEvent("podcast_v1:card_click", {
      podcast_id: podcast.id,
      podcast_name: podcast.name,
      podcast_slug: podcast.slug,
      source: "podcast_card",
      total_episodes: podcast.total_episodes_count,
      followers_count: podcast.followers_count
    });
  };

  return (
    <>
      <Link href={`/podcasts/${podcast.slug}`} className="block" onClick={handlePodcastClick}>
        <Card
          className={`h-full border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none dark:backdrop-blur-sm transition-all duration-300 cursor-pointer group ${width || "w-full"}`}
        >
          <CardContent className="p-4 h-full flex flex-col">
            {/* Header with podcast image, name and stats */}
            <div className="space-y-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg overflow-hidden flex-shrink-0 p-[2px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                  <PodcastImage
                    src={podcast.image_url || ""}
                    alt={podcast.name || "Podcast"}
                    width={48}
                    height={48}
                    className="w-full h-full object-cover rounded-[5px]"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-base transition-colors line-clamp-3">
                    <span className="line-clamp-3 group-hover:text-dld-violet">{podcast.name || "Unnamed Podcast"}</span>
                  </h3>
                </div>

                <MyFavoriteButton
                  podcastId={podcast.id}
                  podcastName={podcast.name}
                  userSignedIn={userSignedIn}
                  userInfo={userInfo}
                  onAuthRequired={() => showAuthDialogForAction("favorite")}
                />
              </div>

              <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-400">
                {/* <span className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {formatFollowerCount(podcast.followers_count || 0)} {(podcast.followers_count || 0) === 1 ? "follower" : "followers"}
              </span> */}
                {/* <span className="flex items-center gap-1">
                <Flame className="w-4 h-4 text-orange-500" />
                {newNominationsThisWeek} recent {newNominationsThisWeek === 1 ? "nominee" : "nominees"}
              </span> */}
              </div>
            </div>

            {/* Top Nominations - Fixed height area */}
            <div className="flex-1 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-medium text-sm text-gray-500 dark:text-gray-400">Top Nominees:</h4>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    // Store current scroll position before navigating
                    saveScrollPosition();
                    // Navigate to podcast page and scroll to the nominations section
                    window.location.href = `/podcasts/${podcast.slug}?scrollTo=nominations`;
                  }}
                  className="text-[0.625rem] text-dld-violet/70 hover:text-dld-violet hover:bg-transparent p-0 h-auto"
                >
                  View all
                </Button>
              </div>

              {/* Fixed height container for consistent card heights */}
              <div className="flex-1 flex flex-col justify-start overflow-hidden">
                {isLoadingNominations ? (
                  // Loading skeleton for nominations
                  <div className="space-y-1">
                    {[...Array(3)].map((_, index) => (
                      <div key={index} className="flex items-center gap-3 py-1 px-2">
                        <div className="w-7 h-7 rounded-full bg-gray-200 dark:bg-gray-700 animate-pulse" />
                        <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                        <div className="w-8 h-4 bg-gray-200 dark:bg-gray-700 rounded-full animate-pulse" />
                        <div className="w-14 h-6 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
                      </div>
                    ))}
                  </div>
                ) : topNominees.length > 0 ? (
                  <div className="space-y-1">
                    {topNominees.map((nominee: PodcastNomination) => (
                      <NomineeRow
                        key={`${nominee.podcast_id}-${nominee.x_handle}`}
                        nominee={nominee}
                        podcastId={podcast.id}
                        podcastSlug={podcast.slug}
                        userSignedIn={userSignedIn}
                        userInfo={userInfo}
                        onAuthRequired={() => showAuthDialogForAction("vote")}
                        onVoteSuccess={() => {}}
                        onSaveScrollPosition={saveScrollPosition}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-gray-500 italic py-2">
                    No nominations yet
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons - Consistent for all cards */}
            <div className="flex gap-2 pt-2 border-t mt-auto">
              <span
                className="flex-1"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <DLDButton
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    engage.open({
                      intent: ENGAGE_INTENTS.START_CAMPAIGN,
                      deferAuthUntilSubmit: true,
                      initialPodcast: podcast,
                    });
                  }}
                >
                  Vote for a guest
                </DLDButton>
              </span>

              <span
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="px-3"
                      onClick={() => {
                        captureEvent("podcast_v1:share_button_click", {
                          podcast_id: podcast.id,
                          podcast_name: podcast.name,
                          podcast_slug: podcast.slug,
                          user_id: userInfo?.id || undefined,
                          user_email: userInfo?.email || undefined,
                          user_signed_in: userSignedIn,
                          source: "podcast_card",
                          card_location: "podcast_listing",
                        });
                        setShowUniversalShare(true);
                      }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                        <polyline points="16 6 12 2 8 6" />
                        <line x1="12" y1="2" x2="12" y2="15" />
                      </svg>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={5}>
                    <p>Share</p>
                  </TooltipContent>
                </Tooltip>
              </span>
            </div>
          </CardContent>
        </Card>
      </Link>

      {/* Authentication Dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={(result) => {
          setShowAuthDialog(false);
          if (result) {
            // After successful authentication, the user can proceed with their intended action
            toast({
              title: "Welcome!",
              description: authContent.successMessage,
            });
          }
        }}
        allowEditEmail={true}
        title={authContent.title}
        description={authContent.description}
      />

      <UniversalShare
        isOpen={showUniversalShare}
        onClose={() => setShowUniversalShare(false)}
        podcast={podcast}
        sharePodcast={true}
      />
      {engage.modal}
    </>
  );
} 
