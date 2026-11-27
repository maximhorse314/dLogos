import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import Image from "next/image";
import Head from "next/head";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { ArrowRight, Heart } from "lucide-react";
import { PodcastFlowHeader } from "@/components/podcast/PodcastFlowHeader";
import { getHighResTwitterAvatar, generatePodGuestUrl, generateDisplayName } from "@/utils/utils";
import { useImageColors } from "@/hooks/useImageColors";
import { Podcast, Topic } from "@/interfaces/podcast";
import { UserIdentity } from "@/interfaces/petition";
import { motion } from "framer-motion";
import { SupportersAvatarStack } from "@/components/ui/molecules/supporters-avatar-stack";
import Confetti from "react-confetti";
import { useTopics } from "@/hooks/useTopics";
import { ContributionSummaryCard } from "@/components/podcast/ContributionSummaryCard";

// Types
interface TopicItem {
  id: string;
  title: string;
  description?: string;
}

interface QuestionItem {
  id: string;
  question: string;
}

// Mock recommended nominations data
const MOCK_TRENDING_CAMPAIGNS = [
  {
    id: "1",
    speaker: {
      name: "Sam Harris",
      image_url: "/faces/sam_harris.jpg",
      x_handle: "@SamHarrisOrg",
    },
    podcast: {
      name: "Making Sense",
      image_url: "/podcasts/making_sense.jpg",
      slug: "making-sense",
    },
    votes: 1234,
    supporters: [
      { name: "Sarah K.", image: "https://randomuser.me/api/portraits/women/44.jpg" },
      { name: "Mike R.", image: "https://randomuser.me/api/portraits/men/32.jpg" },
      { name: "Emma L.", image: "https://randomuser.me/api/portraits/women/68.jpg" },
    ],
  },
  {
    id: "2",
    speaker: {
      name: "Naval Ravikant",
      image_url: "/faces/naval.jpg",
      x_handle: "@naval",
    },
    podcast: {
      name: "Lex Fridman Podcast",
      image_url: "/podcasts/lex_fridman_podcast.webp",
      slug: "lex-fridman-podcast",
    },
    votes: 2847,
    supporters: [
      { name: "Alex T.", image: "https://randomuser.me/api/portraits/men/22.jpg" },
      { name: "Lisa M.", image: "https://randomuser.me/api/portraits/women/33.jpg" },
    ],
  },
  {
    id: "3",
    speaker: {
      name: "Balaji Srinivasan",
      image_url: "/faces/balaji.jpg",
      x_handle: "@balajis",
    },
    podcast: {
      name: "The Knowledge Project",
      image_url: "/podcasts/knowledge_project.jpg",
      slug: "the-knowledge-project",
    },
    votes: 987,
    supporters: [
      { name: "David K.", image: "https://randomuser.me/api/portraits/men/55.jpg" },
      { name: "Chris P.", image: "https://randomuser.me/api/portraits/men/66.jpg" },
      { name: "Anna S.", image: "https://randomuser.me/api/portraits/women/77.jpg" },
    ],
  },
];

// Timeline steps for "What Happens Next"
const TIMELINE_STEPS = [
  {
    title: "Podcast notified",
    subtitle: "We reach out to the podcast team once hit 100 votes",
  },
  {
    title: "Campaign grows",
    subtitle: "We'll notify you as significant milestones are reached",
  },
  {
    title: "Episode goes live",
    subtitle: "We'll notify you when the episode goes live",
  },
];

export default function NextStepsPage() {
  const router = useRouter();

  // Data from previous steps
  const [selectedSpeaker, setSelectedSpeaker] = useState<UserIdentity | null>(null);
  const [selectedPodcast, setSelectedPodcast] = useState<Podcast | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // Fetch topics (statements) from backend - SWR caches this between pages
  const { topics: statementsData } = useTopics({
    podcastId: selectedPodcast?.id,
    speakerXHandle: selectedSpeaker?.x_handle,
    type: "statement",
    sort: "most_upvoted",
    enabled: !!selectedPodcast?.id && !!selectedSpeaker?.x_handle,
  });

  // Fetch questions from backend - SWR caches this between pages
  const { topics: questionsData } = useTopics({
    podcastId: selectedPodcast?.id,
    speakerXHandle: selectedSpeaker?.x_handle,
    type: "question",
    sort: "most_upvoted",
    enabled: !!selectedPodcast?.id && !!selectedSpeaker?.x_handle,
  });

  // Filter to only topics/questions the user has voted on
  const upvotedTopics = useMemo((): TopicItem[] => {
    return statementsData
      .filter((t: Topic) => t.has_voted)
      .map((t: Topic) => ({ id: t.id, title: t.title, description: t.description }));
  }, [statementsData]);

  const upvotedQuestions = useMemo((): QuestionItem[] => {
    return questionsData
      .filter((q: Topic) => q.has_voted)
      .map((q: Topic) => ({ id: q.id, question: q.title }));
  }, [questionsData]);

  // Celebration state
  const [showConfetti, setShowConfetti] = useState(true);
  const [windowDimensions, setWindowDimensions] = useState({ width: 0, height: 0 });

  // Extract colors from images
  const speakerColors = useImageColors(selectedSpeaker?.image_url);
  const podcastColors = useImageColors(selectedPodcast?.image_url);

  // Get window dimensions for confetti
  useEffect(() => {
    const updateDimensions = () => {
      setWindowDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);
    return () => window.removeEventListener("resize", updateDimensions);
  }, []);

  // Stop confetti after a few seconds
  useEffect(() => {
    const timer = setTimeout(() => setShowConfetti(false), 5000);
    return () => clearTimeout(timer);
  }, []);

  // Load data from localStorage
  useEffect(() => {
    if (!router.isReady) return;

    try {
      // Load nomination data from localStorage
      const storedNomination = localStorage.getItem("dlogos_pending_nomination");
      if (storedNomination) {
        const nomination = JSON.parse(storedNomination);
        
        // Only use if recent (within last 24 hours)
        const isRecent = Date.now() - nomination.timestamp < 24 * 60 * 60 * 1000;
        if (isRecent && nomination.speaker && nomination.podcast) {
          setSelectedSpeaker(nomination.speaker);
          setSelectedPodcast({
            id: nomination.podcast.id,
            name: nomination.podcast.name,
            image_url: nomination.podcast.image_url || "",
            slug: nomination.podcast.slug,
            seo_image_url: undefined,
            description: "",
            total_episodes_count: 0,
            itunes_id: undefined,
            created_at: undefined,
            updated_at: undefined,
            website_url: undefined,
            source: "external",
            top_nominees: [],
            followers_count: 0,
            nominations_count: 0,
            votes_count: 0,
          } as Podcast);
        }
      }

    } catch (error) {
      console.error("Failed to load data from localStorage:", error);
    }

    setIsLoaded(true);
  }, [router.isReady]);

  // Generate share URL
  const shareUrl = useMemo(() => {
    if (!selectedPodcast || !selectedSpeaker) return "";
    const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
    const guestUrl = generatePodGuestUrl(selectedPodcast.slug, selectedSpeaker.x_handle || "");
    return `${baseUrl}${guestUrl || ""}`;
  }, [selectedPodcast, selectedSpeaker]);

  // Calculate impact stats
  const impactStats = useMemo(() => {
    return {
      votesCount: 1 + upvotedTopics.length + upvotedQuestions.length,
      topicsVoted: upvotedTopics.length,
      questionsVoted: upvotedQuestions.length,
    };
  }, [upvotedTopics, upvotedQuestions]);

  // Handle navigation to campaign
  const handleViewCampaign = useCallback(() => {
    if (shareUrl) {
      router.push(shareUrl);
    }
  }, [router, shareUrl]);

  // SEO data
  const pageTitle = "You're In! | dLogos";
  const pageDescription = "Thank you for shaping conversations that matter. See what happens next with your nomination.";

  // Loading state
  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-gray-800" />
          <div className="h-4 w-32 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="title" content={pageTitle} />
        <meta name="description" content={pageDescription} />
      </Head>

      <div className="min-h-screen relative overflow-hidden">
        {/* Confetti Effect */}
        {showConfetti && (
          <Confetti
            width={windowDimensions.width}
            height={windowDimensions.height}
            recycle={false}
            numberOfPieces={200}
            gravity={0.15}
            colors={[
              speakerColors.primary,
              speakerColors.secondary,
              podcastColors.primary,
              podcastColors.secondary,
              "#FCD34D",
              "#FBBF24",
              "#F59E0B",
            ]}
            confettiSource={{
              x: 0,
              y: 0,
              w: windowDimensions.width,
              h: 10,
            }}
          />
        )}

        {/* Main Content */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {/* Header with Progress Steps - All Complete */}
          <PodcastFlowHeader
            currentStep="rally"
            title="Thanks for shaping this episode!"
            description="You're now part of something bigger—here's what's next"
            rallyCompleted={true}
          />

          {/* ===== SECTION 1: Your Nomination Card ===== */}
          {selectedSpeaker && selectedPodcast && (
            <motion.section
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="mt-8 relative"
            >
              {/* Context Card: Speaker → Podcast */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.4 }}
                className="py-6"
              >
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-6 sm:gap-4">
                  {/* Speaker with glow */}
                  <div className="flex items-center gap-4 justify-center sm:justify-end">
                    <div className="relative">
                      <div
                        className="absolute -inset-4 rounded-full opacity-50 blur-xl animate-pulse"
                        style={{
                          background: `linear-gradient(to right, ${speakerColors.primary}, ${speakerColors.secondary}, ${speakerColors.tertiary})`,
                        }}
                      />
                      <div
                        className="absolute -inset-3 rounded-full opacity-30 blur-lg"
                        style={{
                          background: `linear-gradient(to right, ${speakerColors.tertiary}, ${speakerColors.secondary}, ${speakerColors.primary})`,
                        }}
                      />
                      <Avatar className="relative w-16 h-16 sm:w-20 sm:h-20 ring-2 ring-white/50 dark:ring-gray-800/50 shadow-xl">
                        <AvatarImage
                          src={getHighResTwitterAvatar(selectedSpeaker.image_url || "") || undefined}
                          alt={generateDisplayName(selectedSpeaker)}
                        />
                        <AvatarFallback className="bg-gradient-to-br from-dld-gold1 to-dld-gold6 text-white font-bold text-xl">
                          {generateDisplayName(selectedSpeaker).slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                    </div>
                    <div className="text-left sm:text-right">
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {generateDisplayName(selectedSpeaker)}
                      </Text>
                      {selectedSpeaker.x_handle && (
                        <Text variant="bodyM" className="text-gray-500 dark:text-gray-400">
                          {selectedSpeaker.x_handle}
                        </Text>
                      )}
                    </div>
                  </div>

                  {/* Blinker Arrow */}
                  <div className="flex justify-center px-4">
                    <BlinkerArrow size="lg" duration={4000} className="sm:hidden rotate-90" />
                    <BlinkerArrow size="lg" duration={4000} className="hidden sm:flex" />
                  </div>

                  {/* Podcast with glow */}
                  <div className="flex items-center gap-4 justify-center sm:justify-start">
                    <div className="relative">
                      <div
                        className="absolute -inset-4 rounded-2xl opacity-50 blur-xl animate-pulse"
                        style={{
                          background: `linear-gradient(to right, ${podcastColors.primary}, ${podcastColors.secondary}, ${podcastColors.tertiary})`,
                        }}
                      />
                      <div
                        className="absolute -inset-3 rounded-2xl opacity-30 blur-lg"
                        style={{
                          background: `linear-gradient(to right, ${podcastColors.tertiary}, ${podcastColors.secondary}, ${podcastColors.primary})`,
                        }}
                      />
                      {selectedPodcast.image_url ? (
                        <Image
                          src={selectedPodcast.image_url}
                          alt={selectedPodcast.name}
                          width={80}
                          height={80}
                          className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover ring-2 ring-white/50 dark:ring-gray-800/50 shadow-xl"
                        />
                      ) : (
                        <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-xl font-bold text-white ring-2 ring-white/50 dark:ring-gray-800/50 shadow-xl">
                          {selectedPodcast.name?.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="text-left">
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {selectedPodcast.name}
                      </Text>
                    </div>
                  </div>
                </div>

              </motion.div>
            </motion.section>
          )}

          {/* ===== SECTION 2: Your Dialogue Impact ===== */}
          <ContributionSummaryCard
            topicsWithVotes={impactStats.topicsVoted}
            questionsWithVotes={impactStats.questionsVoted}
            submittedTopics={[]}
            submittedQuestions={[]}
            upvotedTopics={upvotedTopics}
            upvotedQuestions={upvotedQuestions}
            submittedTopicIds={new Set()}
            submittedQuestionIds={new Set()}
          />

          {/* ===== SECTION 3: What Happens Next ===== */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6, duration: 0.5 }}
            className="mt-8"
          >
            <Text variant="h4" className="text-gray-900 dark:text-white mb-4">
              What Happens Next
            </Text>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {TIMELINE_STEPS.map((step, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.7 + index * 0.1 }}
                  className="relative p-4 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800"
                >
                  <div className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-bold flex items-center justify-center">
                    {index + 1}
                  </div>
                  <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold">
                    {step.title}
                  </Text>
                  <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400 mt-0.5">
                    {step.subtitle}
                  </Text>
                </motion.div>
              ))}
            </div>

            {/* View Campaign Button */}
            {shareUrl && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.9 }}
                className="flex justify-center mt-6"
              >
                <ButtonAtom
                  variant="primary"
                  size="lg"
                  onClick={handleViewCampaign}
                  className="gap-2"
                >
                  View Campaign Page
                  <ArrowRight className="w-5 h-5" />
                </ButtonAtom>
              </motion.div>
            )}
          </motion.section>

          {/* ===== SECTION 4: Explore More Campaigns ===== */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.8, duration: 0.5 }}
            className="mt-12"
          >
            <div className="flex items-center justify-between mb-6">
              <Text variant="h4" className="text-gray-900 dark:text-white">
                Trending Campaigns
              </Text>
              <button
                onClick={() => router.push("/podcasts")}
                className="flex items-center gap-1 text-sm text-dld-goldInk hover:text-dld-gold1 transition-colors font-medium"
              >
                View all
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {MOCK_TRENDING_CAMPAIGNS.map((campaign, index) => (
                <motion.div
                  key={campaign.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.9 + index * 0.1 }}
                  className="group p-5 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-dld-gold2/50 hover:shadow-lg hover:shadow-dld-gold2/5 transition-all cursor-pointer"
                  onClick={() => router.push(`/podcasts/${campaign.podcast.slug}/${campaign.speaker.x_handle?.replace("@", "")}`)}
                >
                  {/* Speaker + Podcast Row */}
                  <div className="flex items-center gap-3 mb-4">
                    {/* Speaker Avatar */}
                    <Avatar className="w-12 h-12 ring-2 ring-white dark:ring-gray-800">
                      <AvatarImage
                        src={campaign.speaker.image_url}
                        alt={campaign.speaker.name}
                      />
                      <AvatarFallback className="bg-gradient-to-br from-dld-gold1 to-dld-gold6 text-white font-bold">
                        {campaign.speaker.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <BlinkerArrow size="sm" duration={3000} />

                    {/* Podcast Image */}
                    <div className="w-12 h-12 rounded-lg overflow-hidden">
                      <Image
                        src={campaign.podcast.image_url}
                        alt={campaign.podcast.name}
                        width={48}
                        height={48}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>

                  {/* Title */}
                  <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold mb-1 group-hover:text-dld-goldInk transition-colors">
                    {campaign.speaker.name} on {campaign.podcast.name}
                  </Text>

                  {/* Social Proof */}
                  <div className="mt-3">
                    <SupportersAvatarStack
                      supporters={campaign.supporters}
                      totalCount={campaign.votes}
                      size="md"
                      maxVisible={3}
                      description={
                        <span className="text-gray-600 dark:text-gray-400">
                          <span className="font-semibold text-gray-900 dark:text-white">{campaign.votes.toLocaleString()}</span> votes
                        </span>
                      }
                    />
                  </div>

                  {/* Vote Button */}
                  <ButtonAtom
                    variant="secondary"
                    size="sm"
                    className="w-full mt-4 group-hover:bg-dld-btn2Hover"
                  >
                    <Heart className="w-4 h-4 mr-2" />
                    Add Your Vote
                  </ButtonAtom>
                </motion.div>
              ))}
            </div>
          </motion.section>

          {/* ===== SECTION 5: Bottom CTA ===== */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1, duration: 0.5 }}
            className="mt-12 mb-8"
          >
            <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-dld-gold1/10 via-dld-gold2/10 to-dld-gold6/10 border border-dld-gold2/20">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-center sm:text-left">
                  <Text variant="h5" className="text-gray-900 dark:text-white mb-1">
                    Ready to shape more conversations?
                  </Text>
                  <Text variant="bodyS" className="text-gray-600 dark:text-gray-400">
                    Your voice matters. Start a new campaign or explore what others are building.
                  </Text>
                </div>
                <div className="flex gap-3">
                  <ButtonAtom
                    variant="secondary"
                    size="lg"
                    onClick={() => router.push("/podcasts")}
                  >
                    Browse Podcasts
                  </ButtonAtom>
                  <ButtonAtom
                    variant="primary"
                    size="lg"
                    onClick={() => router.push("/podcasts/nominate")}
                    className="gap-2"
                  >
                    Nominate Again
                    <ArrowRight className="w-5 h-5" />
                  </ButtonAtom>
                </div>
              </div>
            </div>
          </motion.section>
        </div>
      </div>
    </>
  );
}
