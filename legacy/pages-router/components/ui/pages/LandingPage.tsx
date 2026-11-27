import React, { useState, useEffect } from "react";
import useSWR from "swr";
import NextLink from "next/link";
import Text from "@/components/ui/atoms/typography/Text";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselDots,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel";
import { Link } from "@/components/ui/atoms/typography/Link";
import { mockSpeakers } from "@/data/mockSpeakers";
import AnimatedSpeakerLoop from "@/components/ui/organisms/animated-card-groups/AnimatedCardGroups";
import { fastAnimationConfig } from "@/components/ui/organisms/animated-card-groups/constants/animations";
import { faqData } from "@/data/faqData";
import Icon from "@/components/ui/atoms/icons/Icon";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import {
  VoteBannerContent,
  ShareBannerContent,
  ShapeBannerContent
} from "@/components/ui/organisms/banners/how-it-works";
import {
  voteBannerContent,
  voteBannerText,
  shapeBannerContent,
  shapeBannerText,
  shareBannerContent,
  shareBannerText,
} from "@/data/mockBannerData";
import LandingLayout from "@/components/ui/layouts/LandingLayout";
import Hero from "@/components/ui/organisms/hero/Hero";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { SpeakerCarousel } from "@/components/ui/organisms/carousels/SpeakerCarousel";
import { trendingSpeakers as mockTrendingSpeakers } from "@/data/mockCarouselSpeakers";
import { mapSpeakerDataToCardProps } from "@/utils/cardMappers";
import { NewsletterSubscription } from "@/components/ui/organisms/newsletter";
import { generateDisplayName, getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { usePodcasts } from "@/hooks/usePodcasts";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastSignaturesCount } from "@/hooks/usePodcastSignaturesCount";
import { useNominationFieldCounts } from "@/hooks/useNominationFieldCounts";
import { useTopics } from "@/hooks/useTopics";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { ChevronUp, ArrowRight, MessageCircle, Lightbulb } from "lucide-react";
import Image from "next/image";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import type { SpeakerData } from "@/types/speaker";
import type { CarouselSpeakerData } from "@/data/mockCarouselSpeakers";
import type { Podcast, Topic, PodcastNomination } from "@/interfaces/podcast";
import type { SEOHeadProps } from "@/components/SEOHead";
import { HomeStructuredData } from "@/components/seo/HomeStructuredData";

// Dwarkesh podcast slug for featured section
const DWARKESH_PODCAST_SLUG = "dwarkesh-podcast-9e1ec162";

// Fetcher for SWR
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  return response.json();
};

// Map hottest nomination to SpeakerData format
const mapNominationToSpeakerData = (nomination: any): SpeakerData => {
  const nomineeName = generateDisplayName(nomination.nominee) || nomination.x_handle?.replace("@", "") || "Unknown";
  const podcastName = nomination.podcast?.name || "Podcast";

  return {
    speakerName: nomineeName,
    speakerDescription: `on ${podcastName}`,
    speakerImageSrc: getAvatarImageUrl(nomination.nominee?.image_url) || "/defaultProfile.jpg",
    speakerImageAlt: nomineeName,
    mediaTitle: podcastName,
    mediaLogoSrc: getProxiedImageUrl(nomination.podcast?.image_url, { fallback: "/images/fallback.png" }),
    voteCount: nomination.signatures_count || nomination.votes_count || 0,
    onVoteClick: () => {},
    // Additional fields for linking
    podcastSlug: nomination.podcast?.slug,
    xHandle: nomination.x_handle?.replace("@", ""),
  };
};

// Map to CarouselSpeakerData with trending info
const mapNominationToCarouselSpeakerData = (nomination: any, index: number): CarouselSpeakerData => {
  const baseData = mapNominationToSpeakerData(nomination);
  const progressValue = Math.min(90, Math.max(30, (nomination.signatures_count_period / 10) * 100));

  return {
    ...baseData,
    isTrending: true,
    progressValue: progressValue,
    progressMax: 100,
    communityAvatars: [], // Could be populated from recent voters if available
    communityCount: nomination.signatures_count || 0,
    podcastSlug: nomination.podcast?.slug,
    xHandle: nomination.x_handle?.replace("@", ""),
  };
};

// `openStartCampaign` is defined inside `LandingPage` (it depends on the
// useNominateFlow() hook), so it has to be threaded in as a prop here rather
// than referenced lexically.
type StartCampaignArg = {
  xHandle?: string;
  speakerName?: string;
  speakerImageSrc?: string;
  podcastSlug?: string;
  mediaTitle?: string;
  mediaLogoSrc?: string;
  podcastId?: string;
};

const LandingHeroContent = ({
  trendingSpeakers,
  onStartCampaign,
}: {
  trendingSpeakers: CarouselSpeakerData[];
  onStartCampaign: (speaker?: StartCampaignArg) => void;
}) => {
  return (
    <>
      <Grid width="contained">
        {/* SVG Background with opacity to show purple gradient */}
        <div
          className="absolute inset-0 opacity-40 bg-right-top bg-no-repeat bg-[url('/svgs/merged-ellipses.svg')] bg-[length:80%]"
        />
        <Hero
          title="Shape the episodes that shape the future"
          actions={{
            primary: { label: "VIEW ALL CAMPAIGNS", url: "/explore" },
            secondary: {
              label: "SHAPE AN EPISODE",
              onClick: () => onStartCampaign(),
            },
          }}
          className="col-span-2 md:col-span-12 flex-1 flex pb-[68px] relative z-10 pt-16 lg:pt-0"
        >
          <SpeakerCarousel
            speakers={trendingSpeakers}
            variant="trending"
            autoPlayInterval={3000}
            showDots
            className="max-w-[calc(100vw - 48px)] md:max-w-xs lg:max-w-[463px]"
            cardConfig={{
              showAction: true,
              actionLabel: "VOTE NOW",
              onActionClick: (speaker) => onStartCampaign(speaker),
            }}
          />
        </Hero>
      </Grid>
    </>
  );
};

// Helper to format numbers
const formatNumber = (num: number) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

// Main Landing Page Component
const LandingPage = ({ seo }: { seo?: SEOHeadProps }) => {
  const engage = useNominateFlow();

  // Shared helper: open the engage modal seeded with whatever speaker data
  // the card / hero has. Used as a fallback when the speaker doesn't have a
  // guest page to link to, and as the primary action for the trending hero
  // carousel + secondary hero CTA. Replaces the deprecated
  // /podcasts/nominate links.
  const openStartCampaign = (speaker?: {
    xHandle?: string;
    speakerName?: string;
    speakerImageSrc?: string;
    podcastSlug?: string;
    mediaTitle?: string;
    mediaLogoSrc?: string;
    podcastId?: string;
  }) => {
    engage.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      initialSpeaker: speaker?.xHandle
        ? ({
            x_handle: speaker.xHandle,
            first_name: speaker.speakerName,
            image_url: speaker.speakerImageSrc,
          } as any)
        : null,
      initialPodcast: speaker?.podcastId
        ? ({
            id: speaker.podcastId,
            name: speaker.mediaTitle,
            slug: speaker.podcastSlug,
            image_url: speaker.mediaLogoSrc,
          } as any)
        : null,
    });
  };

  // Fetch real trending nominations
  const { data: nominationsData, isLoading } = useSWR(
    "/api/v2/nominations/hottest?limit=12&days=30&include_nominee=true&include_podcast=true&sort_by=trending",
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  // Fetch Dwarkesh podcast data by search
  const { data: dwarkeshData } = useSWR(
    `/api/v2/podcasts?search=dwarkesh&limit=1`,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  const dwarkeshPodcast: Podcast | null = dwarkeshData?.data?.podcasts?.[0] || null;

  // Get Dwarkesh podcast ID for dependent hooks (empty string disables fetching)
  const dwarkeshPodcastId = dwarkeshPodcast?.id || "";

  // Fetch top nominations for Dwarkesh using proper hook
  const { nominations: dwarkeshNominations, isLoading: isNominationsLoading } = usePodcastNominations({
    podcastId: dwarkeshPodcastId,
    groupByVoter: false,
    limitVotes: 4,
    pageNominations: 1,
    limitNominations: 5,
    includePodcast: false,
    includeNominee: true,
    sortBy: "votes",
  });

  // Fetch signature counts for Dwarkesh
  const { count: dwarkeshTotalVotes } = usePodcastSignaturesCount({
    podcastId: dwarkeshPodcastId,
  });

  // Fetch nomination counts for Dwarkesh
  const { total: dwarkeshTotalNominees } = useNominationFieldCounts({
    podcastId: dwarkeshPodcastId,
  });

  // Fetch topics for Dwarkesh (statements)
  const { topics: dwarkeshTopics, pagination: topicsPagination } = useTopics({
    podcastId: dwarkeshPodcastId,
    type: "statement",
    sort: "most_upvoted",
    limit: 5,
    enabled: !!dwarkeshPodcastId,
  });

  // Fetch questions for Dwarkesh
  const { topics: dwarkeshQuestions, pagination: questionsPagination } = useTopics({
    podcastId: dwarkeshPodcastId,
    type: "question",
    sort: "most_upvoted",
    limit: 5,
    enabled: !!dwarkeshPodcastId,
  });

  // Fetch trending podcasts (30-day window, fallback to all-time)
  const { podcasts: trendingPodcasts, isLoading: isTrendingPodcastsLoading } = usePodcasts({
    sortBy: "votes_count_period",
    limit: 5,
    days: 30,
  });

  // Fallback: all-time top podcasts if no trending data
  const { podcasts: fallbackPodcasts } = usePodcasts({
    sortBy: "votes_count",
    limit: 5,
  });

  const displayTrendingPodcasts = trendingPodcasts.length > 0 ? trendingPodcasts : fallbackPodcasts;

  const nominations = nominationsData?.data?.nominations || [];

  // Convert nominations to speaker data format
  const realSpeakers: SpeakerData[] = nominations.map(mapNominationToSpeakerData);
  const realTrendingSpeakers: CarouselSpeakerData[] = nominations.slice(0, 7).map(mapNominationToCarouselSpeakerData);

  // Use real data if available, otherwise fall back to mock
  const speakers = realSpeakers.length > 0 ? realSpeakers : mockSpeakers;
  const trendingSpeakers = realTrendingSpeakers.length > 0 ? realTrendingSpeakers : mockTrendingSpeakers;

  // Duplicate speakers to ensure enough items for looping
  const topThreeSpeakers = speakers.slice(0, 3);
  const remainingSpeakers = speakers.slice(3);
  const bottomSpeakers = speakers.slice().reverse();

  // Create hero content with real data
  const HeroContent = () => (
    <LandingHeroContent
      trendingSpeakers={trendingSpeakers}
      onStartCampaign={openStartCampaign}
    />
  );

  return (
    <>
    <LandingLayout hero={HeroContent} seo={seo}>
      <HomeStructuredData />
      <div className="lg:space-y-[216px] space-y-[120px] w-full pb-20 pt-32">
        <Grid as="section" width="contained">
          <div className="md:col-span-12 col-span-2 text-center">
            <Text as="h2" variant="h3" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent mb-4">
              Catalyze the next great dialogue
            </Text>
            <Text variant="bodyL" className="text-dld-white/80">
              Vote for guests. Champion the conversation. Bring them to life.
            </Text>
            <Text variant="bodyM" className="text-dld-white/60 mt-4 max-w-3xl mx-auto">
              dLogos turns audience-driven podcasting into a live signal by showing which guests, questions, and
              topics listeners actually want before the next episode is booked.
            </Text>
          </div>
          
          <div className="md:col-span-12 col-span-2 relative py-16">
            {/* Hero Carousel */}
            <Carousel
              opts={{
                align: "start",
                loop: true,
                containScroll: "trimSnaps",
              }}
              slidesToShow={1}
              slidesToScroll={1}
              responsive={{
                xl: { slidesToShow: 3, slidesToScroll: 3 },
                lg: { slidesToShow: 2, slidesToScroll: 1 },
                md: { slidesToShow: 2, slidesToScroll: 2 },
              }}
              className="w-full"
            >
              <CarouselContent className="-ml-2 md:-ml-5">
                {topThreeSpeakers.map((speaker, index) => (
                  <CarouselItem key={`hero-${index}`} className="pl-2 md:pl-5">
                    <SpeakerCard
                      {...mapSpeakerDataToCardProps(
                        speaker,
                        undefined,
                        speaker.podcastSlug && speaker.xHandle
                          ? `/podcasts/${speaker.podcastSlug}/guests/${speaker.xHandle}`
                          : null,
                        speaker.podcastSlug && speaker.xHandle
                          ? undefined
                          : () => openStartCampaign(speaker),
                      )}
                      variant="hero"
                      className="w-full h-[496px]"
                    />
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselDots className="flex justify-center mt-8 space-x-2 xl:hidden" />
            </Carousel>

            {/* Standard Carousel */}
            <Carousel
              opts={{
                align: "start",
                loop: true,
                containScroll: "trimSnaps",
              }}
              className="w-full mt-5"
              slidesToShow={1}
              slidesToScroll={1}
              responsive={{
                xl: { slidesToShow: 4, slidesToScroll: 4 },
                lg: { slidesToShow: 2, slidesToScroll: 2 },
                md: { slidesToShow: 2, slidesToScroll: 2 },
              }}
            >
              <CarouselContent className="-ml-2 md:-ml-5">
                {remainingSpeakers.map((speaker, index) => (
                  <CarouselItem key={`standard-${index}`} className="pl-2 md:pl-5">
                    <SpeakerCard
                      {...mapSpeakerDataToCardProps(
                        speaker,
                        { width: 102, height: 102 },
                        speaker.podcastSlug && speaker.xHandle
                          ? `/podcasts/${speaker.podcastSlug}/guests/${speaker.xHandle}`
                          : null,
                        speaker.podcastSlug && speaker.xHandle
                          ? undefined
                          : () => openStartCampaign(speaker),
                      )}
                      variant="standard"
                      className="w-full h-[400px]"
                    />
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselDots />
            </Carousel>
          </div>
          
          <div className="md:col-span-12 col-span-2 flex justify-center">
            <Link
              href="/podcasts"
              textClassName="relative text-dld-white after:absolute after:h-[1px] after:w-full after:-bottom-2 after:left-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold5 after:to-dld-white"
              variant="linkL"
            >
              EXPLORE MORE NOMINEES
            </Link>
          </div>
        </Grid>
        
        {/* Simple Cards Section - Desktop Only */}
        <Grid as="section" width="contained" className="hidden md:grid">
          <div className="md:col-span-12 col-span-2">
            <AnimatedSpeakerLoop
              speakers={speakers.map((speaker) =>
                mapSpeakerDataToCardProps(
                  speaker,
                  undefined,
                  speaker.podcastSlug && speaker.xHandle
                    ? `/podcasts/${speaker.podcastSlug}/guests/${speaker.xHandle}`
                    : null,
                  speaker.podcastSlug && speaker.xHandle
                    ? undefined
                    : () => openStartCampaign(speaker),
                ),
              )}
              animationConfig={fastAnimationConfig}
            />
          </div>
        </Grid>

        {/* How It Works - Zig-Zag Layout */}
        <Grid as="section" width="contained">
          <div className="md:col-span-10 md:col-start-2 col-span-2 text-center mb-16">
            <Text as="h2" variant="h3" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent mb-4">
              How it works
            </Text>
          </div>

          {/* Step 1: Vote - Text Left, Content Right */}
          <div className="md:col-span-10 md:col-start-2 col-span-2 mb-16 lg:mb-24">
            <div className="flex flex-col lg:flex-row items-center gap-8 lg:gap-16">
              <div className="flex-1 text-center lg:text-left">
                <Text variant="captionS" className="text-dld-goldInk mb-2 uppercase tracking-wider">
                  {voteBannerText.label}
                </Text>
                <Text as="h3" variant="h4" className="text-dld-white mb-4">
                  {voteBannerText.title}
                </Text>
                <Text variant="bodyM" className="text-dld-white/70">
                  {voteBannerText.description}
                </Text>
              </div>
              <div className="flex-1 w-full max-w-[500px] flex justify-center lg:justify-start">
                <VoteBannerContent {...voteBannerContent} />
              </div>
            </div>
          </div>

          {/* Step 2: Shape - Content Left, Text Right */}
          <div className="md:col-span-10 md:col-start-2 col-span-2 mb-16 lg:mb-24">
            <div className="flex flex-col lg:flex-row-reverse items-center gap-8 lg:gap-16">
              <div className="flex-1 text-center lg:text-left">
                <Text variant="captionS" className="text-dld-goldInk mb-2 uppercase tracking-wider">
                  {shapeBannerText.label}
                </Text>
                <Text as="h3" variant="h4" className="text-dld-white mb-4">
                  {shapeBannerText.title}
                </Text>
                <Text variant="bodyM" className="text-dld-white/70">
                  {shapeBannerText.description}
                </Text>
              </div>
              <div className="flex-1 w-full max-w-[500px] flex justify-center lg:justify-end">
                <ShapeBannerContent {...shapeBannerContent} />
              </div>
            </div>
          </div>

          {/* Step 3: Share - Text Left, Content Right */}
          <div className="md:col-span-10 md:col-start-2 col-span-2">
            <div className="flex flex-col lg:flex-row items-center gap-8 lg:gap-16">
              <div className="flex-1 text-center lg:text-left">
                <Text variant="captionS" className="text-dld-goldInk mb-2 uppercase tracking-wider">
                  {shareBannerText.label}
                </Text>
                <Text as="h3" variant="h4" className="text-dld-white mb-4">
                  {shareBannerText.title}
                </Text>
                <Text variant="bodyM" className="text-dld-white/70">
                  {shareBannerText.description}
                </Text>
              </div>
              <div className="flex-1 w-full max-w-[500px] flex justify-center lg:justify-start">
                <ShareBannerContent {...shareBannerContent} />
              </div>
            </div>
          </div>
        </Grid>

        {/* Trusted by Fans - World Class Section */}
        <Grid as="section" width="contained">
          <div className="md:col-span-12 col-span-2 text-center mb-12">
            <Text as="h2" variant="h3" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent mb-4">
              Trusted by Fans of Leading Podcasts
            </Text>
            <Text variant="bodyL" className="text-dld-white/70">
              See how fans are shaping the conversation on the Dwarkesh Podcast
            </Text>
          </div>

          {/* Main Content - 3 Column Layout */}
          <div className="md:col-span-12 col-span-2">
            <div className="bg-dld-darkGrey rounded-2xl p-6 lg:p-8">
              <div className="flex flex-col lg:flex-row gap-8">
                {/* Left - Podcast Info */}
                <div className="flex-shrink-0 flex flex-col items-center lg:items-start">
                  <NextLink href={dwarkeshPodcast ? `/podcasts/${dwarkeshPodcast.slug}` : "/podcasts"} className="group">
                    <div className="relative w-32 h-32 lg:w-40 lg:h-40 group-hover:scale-105 transition-all">
                      {/* Purple Glow Layers */}
                      <div className="absolute -inset-2 rounded-2xl opacity-40 blur-xl bg-dld-violetMid" />
                      <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-dld-violetMid" />
                      {/* Purple Ring */}
                      <div className="absolute inset-0 rounded-2xl bg-dld-violetMid p-[2px]">
                        <div className="w-full h-full rounded-xl bg-dld-darkerGrey p-[2px]">
                          <PodcastImage
                            src={dwarkeshPodcast?.image_url || "/placeholder-podcast.png"}
                            alt={dwarkeshPodcast?.name || "Dwarkesh Podcast"}
                            width={160}
                            height={160}
                            className="w-full h-full object-cover rounded-lg"
                          />
                        </div>
                      </div>
                    </div>
                  </NextLink>
                  <Text variant="h6" className="text-dld-white mt-4 text-center lg:text-left">
                    {dwarkeshPodcast?.name || "Dwarkesh Podcast"}
                  </Text>

                  {/* Stats Row */}
                  <div className="flex items-center gap-4 mt-4">
                    <div className="text-center">
                      <Text variant="h6" className="text-dld-white">{formatNumber(dwarkeshTotalNominees || 0)}</Text>
                      <Text variant="captionS" className="text-dld-white/50">nominees</Text>
                    </div>
                    <div className="w-px h-8 bg-dld-white/20" />
                    <div className="text-center">
                      <Text variant="h6" className="text-dld-white">{formatNumber(dwarkeshTotalVotes || 0)}</Text>
                      <Text variant="captionS" className="text-dld-white/50">votes</Text>
                    </div>
                    <div className="w-px h-8 bg-dld-white/20" />
                    <div className="text-center">
                      <Text variant="h6" className="text-dld-white">{formatNumber((topicsPagination?.total_count || 0) + (questionsPagination?.total_count || 0))}</Text>
                      <Text variant="captionS" className="text-dld-white/50">topics</Text>
                    </div>
                  </div>
                </div>

                {/* Center - Top Nominees Card */}
                <div className="flex-1 min-w-0">
                  <div className="bg-dld-darkerGrey rounded-xl border border-dld-white/10 overflow-hidden h-full">
                    <div className="px-5 py-4 border-b border-dld-white/10">
                      <Text variant="h6" className="text-dld-white">Top Nominees</Text>
                    </div>
                    <div className="divide-y divide-dld-white/10">
                      {isNominationsLoading ? (
                        <div className="flex items-center justify-center py-12">
                          <div className="w-6 h-6 border-2 border-dld-gold2 border-t-transparent rounded-full animate-spin" />
                        </div>
                      ) : dwarkeshNominations.length === 0 ? (
                        <div className="px-5 py-8 text-center">
                          <Text variant="bodyS" className="text-dld-white/50">No suggestions yet. Be the first!</Text>
                        </div>
                      ) : (
                        dwarkeshNominations.slice(0, 3).map((nomination: PodcastNomination) => {
                          const displayName = generateDisplayName(nomination.nominee) || nomination.x_handle || "Anonymous";
                          const avatarUrl = getHighResTwitterAvatar(nomination.nominee?.image_url || nomination.image_url || "");
                          const initials = displayName.slice(0, 2).toUpperCase();
                          return (
                            <NextLink
                              key={nomination.x_handle}
                              href={`/podcasts/${dwarkeshPodcast?.slug || DWARKESH_PODCAST_SLUG}/guests/${nomination.x_handle?.replace("@", "")}`}
                              className="flex items-center gap-3 px-4 py-3 hover:bg-dld-white/5 transition-colors"
                            >
                              {/* Avatar with gold ring */}
                              <Avatar
                                src={avatarUrl || undefined}
                                alt={displayName}
                                fallback={initials}
                                size="md"
                                isSpeaker
                              />
                              {/* Info */}
                              <div className="flex-1 min-w-0">
                                <Text variant="bodyS" className="text-dld-white font-semibold truncate block">{displayName}</Text>
                                <Text variant="captionS" className="text-dld-white/50">@{nomination.x_handle?.replace("@", "")}</Text>
                              </div>
                              {/* Vote count */}
                              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dld-white/10 text-dld-white/70">
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span className="text-sm font-medium">{nomination.votes_count || 0}</span>
                              </div>
                            </NextLink>
                          );
                        })
                      )}
                    </div>
                    {/* View All link */}
                    <NextLink
                      href={`/podcasts/${dwarkeshPodcast?.slug || DWARKESH_PODCAST_SLUG}`}
                      className="flex items-center justify-between w-full px-4 py-3 border-t border-dld-white/10 text-sm text-dld-white/50 hover:text-dld-white hover:bg-dld-white/5 transition-colors"
                    >
                      <span>View All</span>
                      <ArrowRight className="w-4 h-4" />
                    </NextLink>
                  </div>
                </div>

                {/* Right - Topics & Questions Card */}
                <div className="flex-1 min-w-0">
                  <div className="bg-dld-darkerGrey rounded-xl border border-dld-white/10 overflow-hidden h-full">
                    <div className="px-5 py-4 border-b border-dld-white/10">
                      <Text variant="h6" className="text-dld-white">What should Dwarkesh cover?</Text>
                    </div>
                    <div className="divide-y divide-dld-white/10">
                      {[...dwarkeshTopics, ...dwarkeshQuestions].slice(0, 3).map((topic: Topic) => {
                        // Find nominee display name from nominations data
                        const speakerHandle = topic.speaker_x_handle?.replace("@", "").toLowerCase();
                        const matchingNominee = dwarkeshNominations.find(
                          (n: PodcastNomination) => n.x_handle?.toLowerCase() === speakerHandle
                        );
                        const speakerDisplayName = matchingNominee
                          ? generateDisplayName(matchingNominee.nominee) || topic.speaker_x_handle
                          : topic.speaker_x_handle;
                        // Check if it's a question by type OR by content ending with ?
                        const isQuestion = topic.type === "question" || topic.title?.trim().endsWith("?");

                        return (
                          <NextLink
                            key={topic.id}
                            href={`/podcasts/${dwarkeshPodcast?.slug || DWARKESH_PODCAST_SLUG}`}
                            className="flex items-start gap-3 px-4 py-3 hover:bg-dld-white/5 transition-colors"
                          >
                            {/* Vote button */}
                            <div className="flex flex-col items-center gap-0.5 px-2 py-1 rounded bg-dld-white/5 text-dld-white/70">
                              <ChevronUp className="w-4 h-4" />
                              <span className="text-xs font-medium">{topic.votes_count || 0}</span>
                            </div>
                            {/* Content */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start gap-2 mb-1">
                                {isQuestion ? (
                                  <MessageCircle className="w-3.5 h-3.5 text-dld-violetMid flex-shrink-0 mt-0.5" />
                                ) : (
                                  <Lightbulb className="w-3.5 h-3.5 text-dld-goldInk flex-shrink-0 mt-0.5" />
                                )}
                                <Text variant="bodyS" className="text-dld-white font-medium line-clamp-2">{topic.title}</Text>
                              </div>
                              {topic.speaker_x_handle && (
                                <Text variant="captionS" className="text-dld-violetMid">
                                  for {speakerDisplayName}
                                </Text>
                              )}
                              {topic.creator && (
                                <Text variant="captionS" className="text-dld-white/40">
                                  by {topic.creator.first_name || topic.creator.username || "Anonymous"}
                                </Text>
                              )}
                            </div>
                          </NextLink>
                        );
                      })}
                      {[...dwarkeshTopics, ...dwarkeshQuestions].length === 0 && (
                        <div className="px-5 py-8 text-center">
                          <Text variant="bodyS" className="text-dld-white/50">No topics yet. Be the first to suggest!</Text>
                        </div>
                      )}
                    </div>
                    {/* View All link */}
                    <NextLink
                      href={`/podcasts/${dwarkeshPodcast?.slug || DWARKESH_PODCAST_SLUG}`}
                      className="flex items-center justify-between w-full px-4 py-3 border-t border-dld-white/10 text-sm text-dld-white/50 hover:text-dld-white hover:bg-dld-white/5 transition-colors"
                    >
                      <span>View All Topics</span>
                      <ArrowRight className="w-4 h-4" />
                    </NextLink>
                  </div>
                </div>
              </div>

              {/* CTA Button */}
              <div className="flex justify-center mt-8">
                <NextLink
                  href={`/podcasts/${dwarkeshPodcast?.slug || DWARKESH_PODCAST_SLUG}`}
                  className="group relative inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 text-black font-semibold rounded-lg border border-dld-gold3/50 hover:opacity-90 transition-opacity overflow-hidden"
                >
                  {/* Gleam effect */}
                  <span className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-1000 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12" />
                  <span className="relative">Explore Dwarkesh Podcast</span>
                  <ArrowRight className="w-4 h-4 relative" />
                </NextLink>
              </div>
            </div>
          </div>

          {/* Trending Podcasts Carousel */}
          {displayTrendingPodcasts.length > 0 && (
            <div className="md:col-span-12 col-span-2 pt-12 pb-8">
              <Text variant="h6" className="text-dld-white text-center mb-6">More Trending Podcasts</Text>
              <Carousel
                opts={{
                  align: "center",
                  loop: true,
                  containScroll: "trimSnaps",
                }}
                className="w-full"
                slidesToShow={1}
                slidesToScroll={1}
                responsive={{
                  xl: { slidesToShow: 5, slidesToScroll: 5 },
                  lg: { slidesToShow: 4, slidesToScroll: 4 },
                  md: { slidesToShow: 3, slidesToScroll: 3 },
                  sm: { slidesToShow: 1, slidesToScroll: 1 },
                }}
              >
                <CarouselContent className="-ml-2 md:-ml-5">
                  {displayTrendingPodcasts.slice(0, 5).map((podcast: Podcast, index: number) => (
                    <CarouselItem key={podcast.id || `podcast-${index}`} className="pl-2 md:pl-5">
                      <NextLink href={`/podcasts/${podcast.slug}`}>
                        <div className="flex flex-col items-center group cursor-pointer">
                          <div className="relative w-[120px] h-[120px] md:w-[140px] md:h-[140px] rounded-lg overflow-hidden ring-2 ring-transparent group-hover:ring-dld-gold2/50 transition-all">
                            <PodcastImage
                              src={podcast.image_url || "/placeholder-podcast.png"}
                              alt={podcast.name || "Podcast"}
                              width={140}
                              height={140}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </div>
                          <Text variant="bodyS" className="text-dld-white text-center pt-3 pb-1 line-clamp-2 font-medium group-hover:text-dld-goldInk transition-colors">
                            {podcast.name || "Unnamed Podcast"}
                          </Text>
                          <div className="flex items-center gap-2 text-dld-white/50 text-xs">
                            <span>{podcast.nominations_count || 0} nominees</span>
                            <span>•</span>
                            <span>{formatNumber(podcast.votes_count || 0)} votes</span>
                          </div>
                        </div>
                      </NextLink>
                    </CarouselItem>
                  ))}
                </CarouselContent>
                <CarouselPrevious className="!-left-4 !top-1/2 !-translate-y-1/2 z-10 xl:hidden" />
                <CarouselNext className="!-right-4 !top-1/2 !-translate-y-1/2 z-10 xl:hidden" />
                <CarouselDots className="hidden xl:hidden sm:flex justify-center mt-8 space-x-2" />
              </Carousel>
            </div>
          )}

          <div className="md:col-span-12 col-span-2 flex justify-center">
            <Link
              href="/podcasts"
              textClassName="relative text-dld-white after:absolute after:h-[1px] after:w-full after:-bottom-2 after:left-0 after:bg-gradient-to-r after:from-dld-gold1 after:via-dld-gold5 after:to-dld-white"
              variant="linkL"
            >
              Explore More Podcasts
            </Link>
          </div>
        </Grid>
        
        

        <Grid as="section" width="contained">
          <div className="md:col-span-8 md:col-start-3 col-span-2">
            <Text as="h2" variant="h3" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent mb-12 text-center">
              We love great questions
            </Text>
            <div className="space-y-2">
              {faqData.map((faq, index) => (
                <details key={index} className="bg-dld-darkGrey rounded-2xl cursor-pointer group transition-colors open:border-2 open:border-dld-violetMid">
                  <summary className="flex justify-between items-center font-semibold text-lg px-10 py-8">
                    <Text variant="h6" className="text-dld-white">{faq.question}</Text>
                    <span className="text-2xl group-open:rotate-45 transition-transform">
                      <Icon variant="plus" />
                    </span>
                  </summary>
                  <Text variant="bodyM" className="text-dld-white/80 px-10 pb-8">{faq.answer}</Text>
                </details>
              ))}
            </div>
          </div>
        </Grid>

        {/* Newsletter Subscription */}
        <Grid as="section" width="contained">
          <div className="md:col-span-10 md:col-start-2 col-span-2">
            <NewsletterSubscription />
          </div>
        </Grid>

        <Grid as="section" width="contained">
          <div className="md:col-span-12 col-span-2 text-center">
            <Text variant="bodyL" className="text-dld-white/80 mb-4">
              Don&apos;t just listen...
            </Text>
            <Text as="h2" variant="h3" className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
              Shape the episodes that shape the future
            </Text>
          </div>
          
          <div className="md:col-span-12 col-span-2 relative py-16">
            {/* Standard Carousel */}
            <Carousel
              opts={{
                align: "start",
                loop: true,
                containScroll: "trimSnaps",
              }}
              autoPlay={true}
              autoPlayInterval={3000}
              stopOnInteraction={false}
              stopOnMouseEnter={true}
              slidesToShow={1}
              slidesToScroll={1}
              responsive={{
                xl: { slidesToShow: 4, slidesToScroll: 4 },
                lg: { slidesToShow: 2, slidesToScroll: 2 },
                md: { slidesToShow: 2, slidesToScroll: 2 },
              }}
              className="w-full mt-5"
            >
              <CarouselContent className="-ml-2 md:-ml-5">
                {bottomSpeakers.map((speaker, index) => (
                  <CarouselItem key={`standard-${index}`} className="pl-2 md:pl-5 basis-full md:basis-1/2 lg:basis-1/3">
                    <SpeakerCard
                      {...mapSpeakerDataToCardProps(
                        speaker,
                        { width: 102, height: 102 },
                        speaker.podcastSlug && speaker.xHandle
                          ? `/podcasts/${speaker.podcastSlug}/guests/${speaker.xHandle}`
                          : null,
                        speaker.podcastSlug && speaker.xHandle
                          ? undefined
                          : () => openStartCampaign(speaker),
                      )}
                      variant="standard"
                      className="w-full h-[400px]"
                    />
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselDots />
            </Carousel>
          </div>
        </Grid>
      </div>
    </LandingLayout>
    {engage.modal}
    </>
  );
};

export default LandingPage;
