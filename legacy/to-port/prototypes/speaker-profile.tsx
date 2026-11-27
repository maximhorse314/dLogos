import React, { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import Text from "@/components/ui/atoms/typography/Text";
import { Link } from "@/components/ui/atoms/typography/Link";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import Icon from "@/components/ui/atoms/icons/Icon";
import {
  ArrowLeft,
  Loader2,
  ThumbsUp,
  DollarSign,
  Share2,
  TrendingUp,
  TrendingDown,
  Check,
  Info,
  Search,
  Clock,
  Award,
  Users,
  BarChart3,
  ExternalLink,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";

// Mock Data
const mockSpeaker = {
  id: "speaker-1",
  name: "Sam Altman",
  role: "CEO of OpenAI",
  bio: "Sam Altman is an entrepreneur and investor, best known as the CEO of OpenAI and former president of Y Combinator. He has been at the forefront of AI development and has extensive experience in building and scaling technology companies. His insights on artificial intelligence, entrepreneurship, and the future of technology have made him one of the most sought-after speakers in the tech industry.",
  imageUrl: "/faces/face-1.jpg",
  topics: ["AI", "Technology", "Leadership", "Innovation", "Future"],
  stats: {
    activeNominations: 12,
    totalVotes: 2847,
    totalPledges: 45600,
    fanCount: 1234
  }
};

const mockActivities = [
  { type: "pledge", user: "Sarah Chen", amount: 100, timeAgo: "2m ago", avatarUrl: "/faces/face-2.jpg" },
  { type: "vote", user: "Michael R.", podcast: "Lex Fridman Podcast", timeAgo: "5m ago", avatarUrl: "/faces/face-3.jpg" },
  { type: "rank_change", podcast: "Joe Rogan Experience", change: "+2", timeAgo: "15m ago" },
  { type: "pledge", user: "Emma W.", amount: 250, timeAgo: "23m ago", avatarUrl: "/faces/face-4.jpg" },
  { type: "vote", user: "James K.", podcast: "All-In Podcast", timeAgo: "35m ago", avatarUrl: "/faces/face-5.jpg" },
  { type: "nomination_update", podcast: "TED Talks", status: "moved to #3", timeAgo: "1h ago" },
  { type: "pledge", user: "Lisa A.", amount: 500, timeAgo: "2h ago", avatarUrl: "/faces/face-6.jpg" },
  { type: "rank_change", podcast: "The Tim Ferriss Show", change: "-1", timeAgo: "3h ago" },
  { type: "vote", user: "Robert P.", podcast: "SmartLess", timeAgo: "4h ago", avatarUrl: "/faces/face-7.jpg" },
  { type: "pledge", user: "Nina S.", amount: 75, timeAgo: "5h ago", avatarUrl: "/faces/face-8.jpg" }
];

const mockNominations = [
  {
    rank: 1,
    podcast: { name: "Joe Rogan Experience", image: "/podcasts/pod-1.jpg" },
    votes: 3247,
    recentVoters: [
      { name: "Alex P.", avatarUrl: "/faces/face-2.jpg" },
      { name: "Sam T.", avatarUrl: "/faces/face-3.jpg" },
      { name: "Jordan M.", avatarUrl: "/faces/face-4.jpg" },
      { name: "Casey N.", avatarUrl: "/faces/face-5.jpg" }
    ],
    status: "active",
    hasVoted: false
  },
  {
    rank: 2,
    podcast: { name: "Lex Fridman Podcast", image: "/podcasts/pod-2.jpg" },
    votes: 2856,
    recentVoters: [
      { name: "Taylor W.", avatarUrl: "/faces/face-6.jpg" },
      { name: "Morgan L.", avatarUrl: "/faces/face-7.jpg" },
      { name: "Riley K.", avatarUrl: "/faces/face-8.jpg" }
    ],
    status: "active",
    hasVoted: true
  },
  {
    rank: 3,
    podcast: { name: "All-In Podcast", image: "/podcasts/pod-3.jpg" },
    votes: 2134,
    recentVoters: [
      { name: "Drew H.", avatarUrl: "/faces/face-2.jpg" },
      { name: "Blake S.", avatarUrl: "/faces/face-3.jpg" }
    ],
    status: "active",
    hasVoted: false
  },
  {
    rank: 4,
    podcast: { name: "The Tim Ferriss Show", image: "/podcasts/pod-4.jpg" },
    votes: 1876,
    recentVoters: [
      { name: "Cameron D.", avatarUrl: "/faces/face-4.jpg" },
      { name: "Skylar R.", avatarUrl: "/faces/face-5.jpg" }
    ],
    status: "active",
    hasVoted: false
  },
  {
    rank: 5,
    podcast: { name: "SmartLess", image: "/podcasts/pod-5.jpg" },
    votes: 1543,
    recentVoters: [
      { name: "Quinn F.", avatarUrl: "/faces/face-6.jpg" }
    ],
    status: "active",
    hasVoted: false
  }
];

const mockTopFans = {
  byPledges: [
    { name: "Michael Chen", amount: 5000, avatarUrl: "/faces/face-3.jpg", tier: "Diamond", rank: 1 },
    { name: "Sarah Johnson", amount: 3500, avatarUrl: "/faces/face-2.jpg", tier: "Platinum", rank: 2 },
    { name: "David Kim", amount: 2800, avatarUrl: "/faces/face-5.jpg", tier: "Gold", rank: 3 },
    { name: "Emma Wilson", amount: 2200, avatarUrl: "/faces/face-4.jpg", tier: "Gold", rank: 4 },
    { name: "James Martinez", amount: 1900, avatarUrl: "/faces/face-7.jpg", tier: "Silver", rank: 5 }
  ],
  byVotes: [
    { name: "Alex Thompson", votes: 147, avatarUrl: "/faces/face-6.jpg", rank: 1 },
    { name: "Jordan Lee", votes: 132, avatarUrl: "/faces/face-8.jpg", rank: 2 },
    { name: "Taylor Brown", votes: 118, avatarUrl: "/faces/face-2.jpg", rank: 3 },
    { name: "Morgan Davis", votes: 95, avatarUrl: "/faces/face-3.jpg", rank: 4 },
    { name: "Casey White", votes: 87, avatarUrl: "/faces/face-5.jpg", rank: 5 }
  ]
};

const mockTopics = [
  { name: "AI & Machine Learning", percentage: 35, engagement: 8500, talks: [
    { title: "The Future of AGI", venue: "TED", date: "2024-03-15", summary: "Discussing pathways to artificial general intelligence" },
    { title: "AI Safety and Alignment", venue: "MIT Symposium", date: "2024-02-20", summary: "Addressing critical challenges in AI development" },
    { title: "ChatGPT and Beyond", venue: "Stanford", date: "2024-01-10", summary: "The evolution of large language models" }
  ]},
  { name: "Technology Leadership", percentage: 25, engagement: 6200, talks: [
    { title: "Building Tech Companies", venue: "Y Combinator", date: "2024-03-01", summary: "Lessons from scaling startups to unicorns" },
    { title: "Leading Through Disruption", venue: "Web Summit", date: "2024-02-15", summary: "Navigating rapid technological change" }
  ]},
  { name: "Innovation & Future", percentage: 20, engagement: 4800, talks: [
    { title: "The Next Decade in Tech", venue: "SXSW", date: "2024-03-20", summary: "Predictions for transformative technologies" }
  ]},
  { name: "Entrepreneurship", percentage: 12, engagement: 2900, talks: [] },
  { name: "Ethics & Society", percentage: 8, engagement: 1900, talks: [] }
];

const mockSimilarSpeakers = [
  { name: "Elon Musk", role: "CEO of Tesla & SpaceX", imageUrl: "/faces/face-9.jpg", topics: ["AI", "Innovation", "Space"], overlap: 85 },
  { name: "Demis Hassabis", role: "CEO of DeepMind", imageUrl: "/faces/face-10.jpg", topics: ["AI", "Research", "Gaming"], overlap: 82 },
  { name: "Satya Nadella", role: "CEO of Microsoft", imageUrl: "/faces/face-11.jpg", topics: ["Technology", "Leadership", "Cloud"], overlap: 78 },
  { name: "Jensen Huang", role: "CEO of NVIDIA", imageUrl: "/faces/face-12.jpg", topics: ["AI", "Hardware", "Graphics"], overlap: 75 }
];

type ActivityFilter = "all" | "votes" | "pledges" | "nominations" | "updates";

export default function SpeakerProfilePrototype() {
  const flagValue = useFeatureFlagEnabled("prototype-features");
  const [isProduction, setIsProduction] = useState(false);
  const [showFullBio, setShowFullBio] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<"rank" | "votes">("rank");
  const [nominations, setNominations] = useState(mockNominations);
  const [topicView, setTopicView] = useState<"time" | "engagement">("time");
  const [selectedTopic, setSelectedTopic] = useState<typeof mockTopics[0] | null>(null);
  const leaderboardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  const prototypeFeaturesEnabled = isProduction ? flagValue : true;

  if (isProduction && flagValue === undefined) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
      </div>
    );
  }

  if (isProduction && flagValue === false) {
    return null;
  }

  const filteredActivities = mockActivities.filter(activity => {
    if (activityFilter === "all") return true;
    if (activityFilter === "votes" && activity.type === "vote") return true;
    if (activityFilter === "pledges" && activity.type === "pledge") return true;
    if (activityFilter === "nominations" && (activity.type === "rank_change" || activity.type === "nomination_update")) return true;
    if (activityFilter === "updates" && activity.type === "nomination_update") return true;
    return false;
  });

  const filteredNominations = nominations.filter(nom =>
    nom.podcast.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const sortedNominations = [...filteredNominations].sort((a, b) => {
    if (sortBy === "rank") return a.rank - b.rank;
    return b.votes - a.votes;
  });

  const handleVote = (nominationId: number) => {
    setNominations(prev =>
      prev.map(nom =>
        nom.rank === nominationId
          ? { ...nom, hasVoted: true, votes: nom.votes + 1 }
          : nom
      )
    );
  };

  const scrollToLeaderboard = () => {
    leaderboardRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case "Diamond": return "bg-blue-500";
      case "Platinum": return "bg-gray-400";
      case "Gold": return "bg-yellow-500";
      case "Silver": return "bg-gray-300";
      default: return "bg-gray-200";
    }
  };

  return (
    <div className="min-h-screen">
      <Grid width="contained" className="py-8 gap-6">
        {/* Header */}
        <div className="col-span-2 lg:col-span-12 flex items-center justify-between mb-4">
          <Link href="/prototypes">
            <Button variant="ghost" className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              <Text variant="bodyM">Back to Prototypes</Text>
            </Button>
          </Link>

          <Badge variant="outline" className="bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-600">
            🧪 Internal Prototype
          </Badge>
        </div>

        {/* Hero Section */}
        <section className="col-span-2 lg:col-span-12 mb-8">
          <Card>
            <CardContent className="p-8">
              <div className="flex flex-col md:flex-row gap-8 items-start">
                {/* Speaker Image */}
                <div className="flex-shrink-0">
                  <Avatar
                    src={mockSpeaker.imageUrl}
                    alt={mockSpeaker.name}
                    size="xl"
                    variant="circle"
                    className="border-4 border-purple-200 dark:border-purple-700 w-32 h-32 md:w-60 md:h-60"
                  />
                </div>

                {/* Speaker Info */}
                <div className="flex-1 min-w-0">
                  <Text variant="h2" className="text-gray-900 dark:text-white mb-2">
                    {mockSpeaker.name}
                  </Text>
                  <Text variant="bodyL" className="text-gray-500 dark:text-[#7e7287] mb-4">
                    {mockSpeaker.role}
                  </Text>

                  <div className="mb-6">
                    <Text variant="bodyM" className="text-gray-700 dark:text-[#a89dba] leading-relaxed">
                      {showFullBio ? mockSpeaker.bio : `${mockSpeaker.bio.slice(0, 180)}...`}
                    </Text>
                    <button
                      onClick={() => setShowFullBio(!showFullBio)}
                      className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 text-sm font-medium mt-2"
                    >
                      {showFullBio ? "Show less" : "Read more"}
                    </button>
                  </div>

                  {/* Primary Actions */}
                  <div className="flex flex-wrap gap-3">
                    <button className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors flex items-center gap-2">
                      <ThumbsUp className="w-4 h-4" />
                      Vote
                    </button>
                    <button className="px-4 py-2 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152] font-semibold rounded-lg transition-colors flex items-center gap-2">
                      <DollarSign className="w-4 h-4" />
                      Pledge
                    </button>
                    <button className="px-4 py-2 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152] font-semibold rounded-lg transition-colors flex items-center gap-2">
                      <Share2 className="w-4 h-4" />
                      Share
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Stats Row */}
        <section className="col-span-2 lg:col-span-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Card
                    className="cursor-pointer hover:border-primary/30 transition-all"
                    onClick={scrollToLeaderboard}
                  >
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between mb-2">
                        <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] uppercase">
                          Active Nominations
                        </Text>
                        <Info className="w-4 h-4 text-gray-400" />
                      </div>
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {mockSpeaker.stats.activeNominations}
                      </Text>
                    </CardContent>
                  </Card>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Podcasts where this speaker is currently nominated</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Card className="hover:border-primary/30 transition-all">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between mb-2">
                        <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] uppercase">
                          Total Votes
                        </Text>
                        <Info className="w-4 h-4 text-gray-400" />
                      </div>
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {mockSpeaker.stats.totalVotes.toLocaleString()}
                      </Text>
                    </CardContent>
                  </Card>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Total community votes across all nominations</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Card className="hover:border-primary/30 transition-all">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between mb-2">
                        <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] uppercase">
                          Pledges Received
                        </Text>
                        <Info className="w-4 h-4 text-gray-400" />
                      </div>
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        ${(mockSpeaker.stats.totalPledges / 1000).toFixed(1)}k
                      </Text>
                    </CardContent>
                  </Card>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Total pledged amount from supporters</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Card className="hover:border-primary/30 transition-all">
                    <CardContent className="p-6">
                      <div className="flex items-center justify-between mb-2">
                        <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] uppercase">
                          Fan Count
                        </Text>
                        <Info className="w-4 h-4 text-gray-400" />
                      </div>
                      <Text variant="h4" className="text-gray-900 dark:text-white">
                        {mockSpeaker.stats.fanCount.toLocaleString()}
                      </Text>
                    </CardContent>
                  </Card>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Unique users who voted or pledged</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </section>

        <div className="col-span-2 lg:col-span-9 space-y-8">
          {/* Recent Activity Feed */}
          <section className="space-y-4">
            <Card>
              <CardContent className="p-6">
                <Text variant="h4" className="text-gray-900 dark:text-white mb-4">
                  Recent Activity
                </Text>

                {/* Activity Filters */}
                <div className="flex flex-wrap gap-2 mb-6">
                  {(["all", "votes", "pledges", "nominations", "updates"] as ActivityFilter[]).map(filter => (
                    <button
                      key={filter}
                      onClick={() => setActivityFilter(filter)}
                      className={`px-4 py-2 rounded-full text-sm font-medium transition-all ${
                        activityFilter === filter
                          ? "bg-purple-600 hover:bg-purple-700 text-white"
                          : "bg-gray-100 dark:bg-[#251d3a] text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba]"
                      }`}
                    >
                      {filter.charAt(0).toUpperCase() + filter.slice(1)}
                    </button>
                  ))}
                </div>

              {/* Activity List */}
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {filteredActivities.length > 0 ? (
                  filteredActivities.map((activity, index) => (
                    <div
                      key={index}
                      className="flex items-start gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                    >
                      {activity.type === "pledge" && (
                        <>
                          <div className="flex-shrink-0">
                            <Avatar
                              src={activity.avatarUrl || "/faces/default.jpg"}
                              alt={activity.user || "User"}
                              size="sm"
                              variant="circle"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <Text variant="bodyS" className="text-gray-900 dark:text-white">
                              <span className="font-medium">{activity.user}</span> pledged{" "}
                              <span className="font-semibold text-green-600 dark:text-green-400">
                                ${activity.amount}
                              </span>
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                              {activity.timeAgo}
                            </Text>
                          </div>
                          <DollarSign className="w-5 h-5 text-green-600 dark:text-green-400" />
                        </>
                      )}
                      {activity.type === "vote" && (
                        <>
                          <div className="flex-shrink-0">
                            <Avatar
                              src={activity.avatarUrl || "/faces/default.jpg"}
                              alt={activity.user || "User"}
                              size="sm"
                              variant="circle"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <Text variant="bodyS" className="text-gray-900 dark:text-white">
                              <span className="font-medium">{activity.user}</span> voted for{" "}
                              <span className="font-semibold">{activity.podcast}</span>
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                              {activity.timeAgo}
                            </Text>
                          </div>
                          <ThumbsUp className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                        </>
                      )}
                      {activity.type === "rank_change" && (
                        <>
                          <div className="flex-1 min-w-0">
                            <Text variant="bodyS" className="text-gray-900 dark:text-white">
                              <span className="font-semibold">{activity.podcast}</span> rank changed{" "}
                              <span className={`font-semibold ${activity.change?.startsWith("+") ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                {activity.change}
                              </span>
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                              {activity.timeAgo}
                            </Text>
                          </div>
                          {activity.change?.startsWith("+") ? (
                            <TrendingUp className="w-5 h-5 text-green-600 dark:text-green-400" />
                          ) : (
                            <TrendingDown className="w-5 h-5 text-red-600 dark:text-red-400" />
                          )}
                        </>
                      )}
                      {activity.type === "nomination_update" && (
                        <>
                          <div className="flex-1 min-w-0">
                            <Text variant="bodyS" className="text-gray-900 dark:text-white">
                              <span className="font-semibold">{activity.podcast}</span> {activity.status}
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                              {activity.timeAgo}
                            </Text>
                          </div>
                          <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                        </>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="text-center py-12">
                    <Text variant="bodyM" className="text-gray-500 dark:text-[#7e7287] mb-4">
                      No activity in this category yet
                    </Text>
                    <button className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors flex items-center gap-2 mx-auto">
                      <ThumbsUp className="w-4 h-4" />
                      Be the first to support!
                    </button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
          </section>
        </div>

        {/* Top Fans */}
        <aside className="hidden lg:block lg:col-span-3 space-y-6">
          <Card>
            <CardContent className="p-6">
              <Text variant="h5" className="text-gray-900 dark:text-white mb-4">
                Top Fans
              </Text>

              <Tabs defaultValue="pledges">
                <TabsList className="w-full mb-4">
                  <TabsTrigger value="pledges" className="flex-1">By Pledges</TabsTrigger>
                  <TabsTrigger value="votes" className="flex-1">By Votes</TabsTrigger>
                </TabsList>

                <TabsContent value="pledges" className="space-y-3">
                  {mockTopFans.byPledges.map((fan) => (
                    <TooltipProvider key={fan.rank}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer">
                            <Avatar
                              src={fan.avatarUrl}
                              alt={fan.name}
                              size="sm"
                              variant="circle"
                            />
                            <div className="flex-1 min-w-0">
                              <Text variant="bodyS" className="text-gray-900 dark:text-white font-medium truncate">
                                {fan.name}
                              </Text>
                              <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                                ${fan.amount.toLocaleString()}
                              </Text>
                            </div>
                            <Badge className={`${getTierColor(fan.tier)} text-white border-none`}>
                              {fan.tier}
                            </Badge>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>#{fan.rank} supporter this month</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ))}
                  <button className="w-full mt-4 px-4 py-2 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152] font-semibold rounded-lg transition-colors">
                    Become a Top Fan
                  </button>
                </TabsContent>

                <TabsContent value="votes" className="space-y-3">
                  {mockTopFans.byVotes.map((fan) => (
                    <TooltipProvider key={fan.rank}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-3 p-3 rounded-lg bg-gray-50 dark:bg-gray-700/50 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer">
                            <Avatar
                              src={fan.avatarUrl}
                              alt={fan.name}
                              size="sm"
                              variant="circle"
                            />
                            <div className="flex-1 min-w-0">
                              <Text variant="bodyS" className="text-gray-900 dark:text-white font-medium truncate">
                                {fan.name}
                              </Text>
                              <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                                {fan.votes} votes
                              </Text>
                            </div>
                            <Award className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent>
                          <p>#{fan.rank} voter this month</p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ))}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </aside>

        {/* Leaderboard Section */}
        <section ref={leaderboardRef} className="col-span-2 lg:col-span-12 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  Nominations Leaderboard
                </Text>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <Input
                      placeholder="Search podcasts..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => setSortBy("rank")}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        sortBy === "rank"
                          ? "bg-purple-600 hover:bg-purple-700 text-white"
                          : "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                      }`}
                    >
                      By Rank
                    </button>
                    <button
                      onClick={() => setSortBy("votes")}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        sortBy === "votes"
                          ? "bg-purple-600 hover:bg-purple-700 text-white"
                          : "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                      }`}
                    >
                      By Votes
                    </button>
                  </div>
                </div>
              </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Rank</TableHead>
                    <TableHead>Podcast</TableHead>
                    <TableHead className="w-24">Votes</TableHead>
                    <TableHead className="hidden md:table-cell">Recent Voters</TableHead>
                    <TableHead className="w-32">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedNominations.map((nomination) => (
                    <TableRow key={nomination.rank}>
                      <TableCell className="font-medium">#{nomination.rank}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar
                            src={nomination.podcast.image}
                            alt={nomination.podcast.name}
                            size="sm"
                            variant="circle"
                          />
                          <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium">
                            {nomination.podcast.name}
                          </Text>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
                          {nomination.votes.toLocaleString()}
                        </Text>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="flex -space-x-2">
                          {nomination.recentVoters.slice(0, 3).map((voter, idx) => (
                            <Avatar
                              key={idx}
                              src={voter.avatarUrl}
                              alt={voter.name}
                              size="xs"
                              variant="circle"
                              className="border-2 border-white dark:border-gray-800"
                            />
                          ))}
                          {nomination.recentVoters.length > 3 && (
                            <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 border-2 border-white dark:border-gray-800 flex items-center justify-center">
                              <Text variant="caption" className="text-gray-600 dark:text-[#7e7287] font-medium">
                                +{nomination.recentVoters.length - 3}
                              </Text>
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {nomination.hasVoted ? (
                          <button disabled className="px-3 py-1.5 bg-gray-100 dark:bg-[#251d3a] text-gray-500 dark:text-[#7e7287] font-medium rounded-lg flex items-center gap-2 text-sm">
                            <Check className="w-4 h-4" />
                            Voted
                          </button>
                        ) : (
                          <button
                            onClick={() => handleVote(nomination.rank)}
                            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg flex items-center gap-2 text-sm transition-colors"
                          >
                            <ThumbsUp className="w-4 h-4" />
                            Vote
                          </button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="mt-4 text-center">
              <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                Showing {sortedNominations.length} of {mockNominations.length} nominations
              </Text>
            </div>
            </CardContent>
          </Card>
        </section>

        {/* Topic Distribution */}
        <section className="col-span-2 lg:col-span-12 mb-8">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-6">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  Topic Distribution
                </Text>
                <div className="flex gap-2">
                  <button
                    onClick={() => setTopicView("time")}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                      topicView === "time"
                        ? "bg-purple-600 hover:bg-purple-700 text-white"
                        : "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                    }`}
                  >
                    % of Time
                  </button>
                  <button
                    onClick={() => setTopicView("engagement")}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                      topicView === "engagement"
                        ? "bg-purple-600 hover:bg-purple-700 text-white"
                        : "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                    }`}
                  >
                    Engagement
                  </button>
                </div>
              </div>

            <div className="space-y-4 mb-6">
              {mockTopics.map((topic, index) => (
                <div key={index}>
                  <div
                    className="flex items-center gap-4 p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors cursor-pointer"
                    onClick={() => setSelectedTopic(selectedTopic?.name === topic.name ? null : topic)}
                  >
                    <Tag label={topic.name} variant="primary" size="md" />
                    <div className="flex-1">
                      <Progress
                        value={topicView === "time" ? topic.percentage : (topic.engagement / 100)}
                        className="h-2"
                      />
                    </div>
                    <Text variant="bodyS" className="text-gray-900 dark:text-white font-semibold min-w-16 text-right">
                      {topicView === "time" ? `${topic.percentage}%` : topic.engagement.toLocaleString()}
                    </Text>
                    {selectedTopic?.name === topic.name ? (
                      <ChevronUp className="w-5 h-5 text-gray-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-gray-400" />
                    )}
                  </div>

                  {/* Drill-down Content */}
                  {selectedTopic?.name === topic.name && topic.talks.length > 0 && (
                    <div className="mt-3 ml-4 pl-4 border-l-2 border-purple-200 dark:border-purple-700 space-y-3">
                      {topic.talks.map((talk, talkIdx) => (
                        <div key={talkIdx} className="p-4 rounded-lg bg-gray-50 dark:bg-gray-700/50">
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">
                              {talk.title}
                            </Text>
                            <ExternalLink className="w-4 h-4 text-gray-400 flex-shrink-0" />
                          </div>
                          <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287] mb-2">
                            {talk.summary}
                          </Text>
                          <div className="flex items-center gap-4">
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287] font-medium">
                              {talk.venue}
                            </Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">•</Text>
                            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                              {talk.date}
                            </Text>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <Text variant="caption" className="text-gray-500 dark:text-[#7e7287] text-center block">
              Based on last 50 talks/episodes
            </Text>
            </CardContent>
          </Card>
        </section>

        {/* Similar Speakers */}
        <section className="col-span-2 lg:col-span-12">
          <Text variant="h4" className="text-gray-900 dark:text-white mb-6">
            Similar Speakers
          </Text>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {mockSimilarSpeakers.map((speaker, index) => (
              <Card key={index} className="hover:border-primary/30 transition-all">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center">
                    <Avatar
                      src={speaker.imageUrl}
                      alt={speaker.name}
                      size="xl"
                      variant="circle"
                      className="mb-4"
                    />

                    <Text variant="h6" className="text-gray-900 dark:text-white mb-1">
                      {speaker.name}
                    </Text>
                    <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] mb-3">
                      {speaker.role}
                    </Text>

                    <div className="flex flex-wrap gap-1 justify-center mb-3">
                      {speaker.topics.map((topic, topicIdx) => (
                        <Tag key={topicIdx} label={topic} variant="default" size="xs" />
                      ))}
                    </div>

                    <Badge variant="outline" className="mb-4">
                      {speaker.overlap}% overlap
                    </Badge>

                    <div className="flex gap-2 w-full">
                      <button className="flex-1 px-3 py-2 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152] font-medium rounded-lg text-sm transition-colors">
                        View
                      </button>
                      <button className="flex-1 px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg text-sm transition-colors">
                        Vote
                      </button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </Grid>
    </div>
  );
}

