import { useState, useSyncExternalStore, memo } from "react";
import type { MouseEvent, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import useSWR from "swr";
import { Button } from "@/components/ui/atoms/button/Button";
import Text from "@/components/ui/atoms/typography/Text";
import {
  TrendingUp,
  Plus,
  Loader2,
} from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { PodcastNomination, PodcastNominationVote } from "@/interfaces/podcast";
import {
  cn,
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
  generateProfileUrl,
  generatePodGuestUrl,
} from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { RecentVotesSkeleton } from "@/components/RecentVotesSkeleton";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { usePodcastNominationVotes } from "@/hooks/usePodcastNominationVotes";
import { useAuthState } from "@/hooks/useAuthState";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { AUTH_DIALOG_CONTENT_FOR_PODCAST } from "@/constants";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselDots,
} from "@/components/ui/carousel";

// Fetcher for SWR
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  return response.json();
};

const normalizeXHandle = (xHandle?: string | null) =>
  xHandle?.toLowerCase().replace(/^@/, "") || "";

// Nothing to subscribe to: the value only differs between the server (and hydration) and the client.
const subscribeNever = () => () => {};

const getVoteStatusKey = (podcastId?: string, xHandle?: string | null) => {
  if (!podcastId || !xHandle) return null;
  return `${podcastId}:${normalizeXHandle(xHandle)}`;
};

// Proxied, right-sized replacement for the Radix Avatar/AvatarImage pair
// (which renders a raw <img> with no proxying or resizing). `sizePx` should
// match the largest rendered size for this instance — a small over-request in
// the "compact" variant is fine given how tiny these avatars already are.
function ProxiedRoundAvatar({
  imageUrl,
  alt,
  sizePx,
  fallback,
  fallbackClassName,
}: {
  imageUrl?: string | null;
  alt: string;
  sizePx: number;
  fallback: ReactNode;
  fallbackClassName?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const proxied = imageUrl ? imageUrlOr(imageUrl, "") : null;
  const showImage = !!proxied && failedSrc !== proxied;
  return (
    <div className="relative w-full h-full rounded-full overflow-hidden">
      {showImage && proxied ? (
        <Image
          src={proxied}
          alt={alt}
          fill
          sizes={`${sizePx}px`}
          loading="lazy"
          className="object-cover"
          onError={() => setFailedSrc(proxied)}
        />
      ) : (
        <div className={cn("w-full h-full flex items-center justify-center", fallbackClassName)}>
          {fallback}
        </div>
      )}
    </div>
  );
}

export function RecentVotes({
  isHeaderHidden = false,
  variant = "default",
}: {
  isHeaderHidden?: boolean;
  variant?: "default" | "compact";
}) {
  const isCompact = variant === "compact";
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();

  // Fetch nominations with total vote counts and most recent voter
  const { data: votesData, isLoading: isLoadingNominations } = useSWR(
    "/api/v2/podcast-nomination-votes/nominations?limit_nominations=20&include_podcast=true&include_nominee=true&include_votes=true&include_votes_voter=true&limit_votes=1&group_by_voter=false&sort_by=votes",
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000, // 60 seconds
    }
  );

  const recentVotes: PodcastNomination[] = votesData?.data?.nominations || [];

  const voteStatusPayload = (() => {
    if (!userInfo?.email || recentVotes.length === 0) return null;

    const nominationMap = new Map<string, { podcastId: string; xHandle: string }>();
    for (const nomination of recentVotes) {
      const voteStatusKey = getVoteStatusKey(
        nomination.podcast_id,
        nomination.nominee?.x_handle || nomination.x_handle
      );
      if (!voteStatusKey) continue;

      const normalizedHandle = normalizeXHandle(nomination.nominee?.x_handle || nomination.x_handle);
      nominationMap.set(voteStatusKey, {
        podcastId: nomination.podcast_id,
        xHandle: normalizedHandle,
      });
    }

    if (nominationMap.size === 0) return null;

    return {
      nominations: Array.from(nominationMap.values()),
      email: userInfo.email,
    };
  })();

  const { data: voteStatusData, isLoading: isLoadingVoteStatus, mutate: mutateBatchStatus } = useSWR(
    voteStatusPayload
      ? ["/api/v2/podcasts/batch-vote-status", voteStatusPayload]
      : null,
    async ([url, payload]: [string, { nominations: { podcastId: string; xHandle: string }[]; email: string }]) => {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("Failed to fetch batch vote status");
      }
      return response.json();
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  const voteStatusMap = voteStatusData?.data?.statuses || {};

  const [showAuthDialog, setShowAuthDialog] = useState(false);
  // False on the server and during hydration (no mismatch: the carousel reads window.innerWidth).
  const isMounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const authContent = AUTH_DIALOG_CONTENT_FOR_PODCAST.vote;
  const handleRequireAuth = () => setShowAuthDialog(true);

  const handleNominationVoted = (nomination?: PodcastNomination) => {
    // Redirect to nomination page after voting so user can see next steps
    if (!nomination) return;
    const nominationUrl = `/podcasts/${nomination.podcast?.slug}/guests/${nomination.slug ?? nomination.x_handle?.replace("@", "")}`;
    router.push(nominationUrl);
  };

  const renderVoteCard = (nomination: PodcastNomination) => {
    const nomineeName = generateDisplayName(nomination.nominee);
    const nominationUrl = generatePodGuestUrl(nomination.podcast?.slug, nomination.x_handle) || "";
    const voteStatusKey = getVoteStatusKey(
      nomination.podcast_id,
      nomination.nominee?.x_handle || nomination.x_handle
    );
    const hasVoted = voteStatusKey ? Boolean(voteStatusMap[voteStatusKey]) : false;
    const firstName = nomination.nominee?.first_name || nomineeName.split(" ")[0];
    const podcastName = nomination.podcast?.name || "Podcast";
    const votesCount = nomination.votes_count ?? 0;

    // Most recent voter (first vote in the array since votes are sorted desc)
    const recentVoter = nomination.votes?.[0]?.voter;
    const recentVoterName = recentVoter ? generateDisplayName(recentVoter) : null;
    const recentVoteAt = nomination.votes?.[0]?.created_at;

    const cardPadding = isCompact ? "p-3" : "px-5 pt-6 pb-5";
    const avatarSize = isCompact ? "w-12 h-12" : "w-14 h-14 sm:w-[72px] sm:h-[72px]";

    return (
      <Link
        href={nominationUrl}
        className="block h-full"
        prefetch={false}
        onMouseEnter={() => router.prefetch(nominationUrl)}
      >
        <div className="relative border border-gray-200/80 dark:border-dld-white/[0.07] dark:backdrop-blur-sm bg-white dark:bg-dld-white/[0.03] rounded-2xl overflow-hidden cursor-pointer transition-all duration-300 hover:border-dld-violet/25 dark:hover:border-dld-violet/20 hover:-translate-y-1 hover:shadow-xl hover:shadow-dld-violet/[0.08] shadow-sm dark:shadow-none h-full flex flex-col group">
          <div className={cardPadding + " flex flex-col flex-1"}>
            {/* Images centered */}
            <div className="flex items-center justify-center gap-4 mb-4">
              {/* Nominee — gold ring */}
              <div className={`${avatarSize} rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-md shadow-black/5 dark:shadow-dld-gold2/10 group-hover:shadow-dld-gold2/25 transition-shadow duration-300 flex-shrink-0`}>
                <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
                  <ProxiedRoundAvatar
                    imageUrl={getAvatarImageUrl(nomination.nominee?.image_url)}
                    alt={nomineeName}
                    sizePx={72}
                    fallback={nomineeName?.split(" ").map((n: string) => n[0]).join("") || "UN"}
                    fallbackClassName="text-sm font-bold bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk"
                  />
                </div>
              </div>

              <BlinkerArrow size="sm" duration={4000} />

              {/* Podcast — purple border */}
              <div
                className={`${avatarSize} rounded-xl p-[2px] shadow-md shadow-black/5 dark:shadow-dld-violet/10 group-hover:shadow-dld-violet/25 transition-shadow duration-300 flex-shrink-0`}
                style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              >
                <div className="w-full h-full rounded-[10px] p-[2px] bg-white dark:bg-[#0e0b16]">
                  <PodcastImage
                    src={nomination.podcast?.image_url || ""}
                    alt={podcastName}
                    width={72}
                    height={72}
                    className="w-full h-full rounded-lg object-cover"
                    fallbackSrc="/images/fallback.png"
                  />
                </div>
              </div>
            </div>

            {/* Speaker name */}
            <h3 className="text-center text-[15px] font-semibold text-gray-900 dark:text-white leading-tight truncate">
              {nomineeName}
            </h3>

            {/* Podcast name with purple gradient */}
            <p className="text-center text-[11px] text-gray-400 dark:text-gray-500 mt-1 truncate">
              on{" "}
              <span
                className="font-semibold bg-clip-text text-transparent"
                style={{ backgroundImage: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              >
                {podcastName}
              </span>
            </p>

            {/* Vote count — big and prominent */}
            <div className="flex items-baseline justify-center gap-1.5 mt-4 mb-4">
              <span className="text-2xl font-bold text-gray-900 dark:text-white tabular-nums tracking-tight">
                {votesCount.toLocaleString()}
              </span>
              <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide">
                {votesCount === 1 ? "vote" : "votes"}
              </span>
            </div>

            {/* Recent voter info */}
            {recentVoterName && recentVoteAt && (
              <div className="flex items-center justify-center gap-1.5 mb-3">
                <div className="w-4 h-4 flex-shrink-0">
                  <ProxiedRoundAvatar
                    imageUrl={getAvatarImageUrl(recentVoter?.image_url)}
                    alt={recentVoterName}
                    sizePx={16}
                    fallback={getInitials(recentVoterName)}
                    fallbackClassName="text-[8px] font-medium bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-white/70"
                  />
                </div>
                <span className="text-[10px] text-gray-400 dark:text-gray-500 truncate">
                  <Link
                    href={generateProfileUrl(recentVoter) || "#"}
                    className="hover:text-gray-700 dark:hover:text-gray-300 transition-colors font-medium"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {recentVoterName}
                  </Link>
                  {" voted "}
                  <TimeAgoDisplay timestamp={recentVoteAt} className="flex-shrink-0" />
                </span>
              </div>
            )}

            {/* CTA button */}
            <Button
              type="button"
              variant="primary"
              size={isCompact ? "sm" : "sm"}
              className={`mt-auto font-semibold w-full ${isCompact ? "text-xs py-1.5" : ""}`}
            >
              Vote for {firstName}
            </Button>
          </div>
        </div>
      </Link>
    );
  };

  return (
    <div className="w-full">
      {!isHeaderHidden && (
        <div className="px-4 sm:px-6 md:px-8 mb-4 sm:mb-6">
          <div className="pb-3 sm:pb-4">
            <Text variant="h3" className="mb-3">
              Trending Nominees
            </Text>
            {/* Filter badges - commented out for now
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                className="rounded-full"
              >
                All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full bg-muted hover:bg-muted/80"
              >
                Recommended
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full bg-muted hover:bg-muted/80"
              >
                Most Votes
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full bg-muted hover:bg-muted/80"
              >
                Most Comments
              </Button>
            </div>
            */}
          </div>
        </div>
      )}

      {!isMounted || isLoadingNominations ? (
        <RecentVotesSkeleton />
      ) : recentVotes.length > 0 ? (
        <div className="relative py-4">
          <Carousel
            opts={{
              loop: true,
              align: "start",
            }}
            autoPlay={true}
            autoPlayInterval={5000}
            stopOnInteraction={false}
            stopOnMouseEnter={true}
            slidesToShow={1}
            slidesToScroll={1}
            responsive={{
              sm: { slidesToShow: 2, slidesToScroll: 1 },
              lg: { slidesToShow: 3, slidesToScroll: 1 },
              xl: { slidesToShow: 3, slidesToScroll: 1 },
            }}
            className="w-full"
          >
            <CarouselContent className="-ml-6">
              {recentVotes.map((nomination: PodcastNomination, idx: number) => (
                <CarouselItem key={`${nomination.podcast_id}-${nomination.x_handle}-${idx}`} className="pl-6">
                  <div className={isCompact ? "h-[240px]" : "h-[320px]"}>
                    {renderVoteCard(nomination)}
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>

            {/* Dots Indicator */}
            {recentVotes.length > 1 && (
              <CarouselDots
                className="flex justify-center mt-4 sm:mt-6 space-x-1 sm:space-x-2"
                activeClassName="bg-purple-500 scale-125"
                inactiveClassName="bg-gray-300 hover:bg-gray-400 dark:bg-white/30 dark:hover:bg-white/50 w-2 h-2"
                maxDots={6}
              />
            )}
          </Carousel>
        </div>
      ) : (
        <div className="text-center py-8 sm:py-12 px-4 sm:px-8">
          <div className="relative mb-4">
            <div className="w-12 h-12 sm:w-16 sm:h-16 bg-muted rounded-xl flex items-center justify-center mx-auto shadow-lg">
              <TrendingUp className="w-6 h-6 sm:w-8 sm:h-8 text-muted-foreground" />
            </div>
            <div className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 bg-purple-500 rounded-full flex items-center justify-center shadow-lg">
              <Plus className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-white" />
            </div>
          </div>
          <Text variant="h6" className="text-foreground mb-1">
            No votes yet
          </Text>
          <Text variant="bodyS" className="text-muted-foreground max-w-sm sm:max-w-md mx-auto leading-relaxed">
            Be the first to nominate a guest and start shaping conversations.
          </Text>
        </div>
      )}

      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        allowEditEmail
        title={authContent.title}
        description={authContent.description}
        onComplete={(result) => {
          setShowAuthDialog(false);
          if (result) {
            toast({
              title: "Welcome! 🎉",
              description: authContent.successMessage,
            });
          }
        }}
      />

      {/* Modals removed - now using page-based flow (comment.tsx and share.tsx) */}
    </div>
  );
}

interface NominationVoteButtonProps {
  vote: PodcastNominationVote;
  hasVoted: boolean;
  isStatusLoading: boolean;
  userSignedIn: boolean;
  userInfo: any;
  onRequireAuth: () => void;
  onVoted: (vote?: PodcastNominationVote) => void;
  size?: "xs" | "sm";
  batchVoteStatus?: boolean;
  onVoteStatusChanged?: () => void;
}

const NominationVoteButton = memo(function NominationVoteButton({
  vote,
  hasVoted,
  isStatusLoading,
  userSignedIn,
  userInfo,
  onRequireAuth,
  onVoted,
  size = "sm",
  batchVoteStatus,
  onVoteStatusChanged,
}: NominationVoteButtonProps) {
  const [hasVotedLocally, setHasVotedLocally] = useState(hasVoted);
  const [syncedHasVoted, setSyncedHasVoted] = useState(hasVoted);
  if (syncedHasVoted !== hasVoted) {
    setSyncedHasVoted(hasVoted);
    setHasVotedLocally(hasVoted);
  }

  const { isLoading, createVote } = usePodcastNominationVotes({
    podcastId: vote.podcast_id,
    xHandle: vote.nominee?.x_handle || vote.x_handle,
    readEnabled: false,
  });

  const hasVotedFromBatch = batchVoteStatus ?? false;
  const [isMutating, setIsMutating] = useState(false);

  const handleVoteClick = async (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (!userSignedIn || !userInfo) {
      onRequireAuth();
      return;
    }

    if (hasVotedLocally || isStatusLoading) {
      return;
    }

    const voted = await createVote();
    if (voted) {
      setHasVotedLocally(true);
      onVoted(vote);
    }
  };

  const buttonLabel = isLoading || isStatusLoading ? (
    <Loader2 className="w-4 h-4 animate-spin" />
  ) : hasVotedLocally ? (
    "VOTED"
  ) : (
    "VOTE NOW"
  );

  // Map "xs" size to Button's valid sizes with custom className
  const buttonSize = size === "xs" ? "sm" : size;
  const buttonClassName = size === "xs" 
    ? `font-semibold w-full text-xs py-1.5 ${hasVotedLocally ? "opacity-50 cursor-default" : ""}` 
    : `font-semibold w-full ${hasVotedLocally ? "opacity-50 cursor-default" : ""}`;

  return (
    <Button
      type="button"
      onClick={handleVoteClick}
      disabled={isLoading || isStatusLoading || hasVotedLocally}
      variant="primary"
      size={buttonSize}
      className={buttonClassName}
    >
      {buttonLabel}
    </Button>
  );
});
