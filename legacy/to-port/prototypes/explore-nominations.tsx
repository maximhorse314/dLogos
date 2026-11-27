import React, { useState, useEffect, useCallback } from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { mockSpeakers } from "@/data/mockSpeakers";
import Icon from "@/components/ui/atoms/icons/Icon";
import { NominationCard } from "@/components/nomination/NominationCard";
import { 
  trendingTopics, 
  formatCount,
  type TrendingTopic 
} from "@/data/trendingTopics";
import { TrendingUp, ArrowRight, MessageSquare, Users, Mic, Search, ChevronDown } from "lucide-react";
import Link from "next/link";
import { Input } from "@/components/ui/input";

// Mock data for overall stats
const overallStats = [
  { label: "Total Nominations", value: "1,247", icon: "user", trend: "+12%" },
  { label: "Active Podcasts", value: "342", icon: "message", trend: "+8%" },
  { label: "Total Votes", value: "45.2K", icon: "heart", trend: "+23%" },
  { label: "Pledged Amount", value: "$892K", icon: "dollar", trend: "+15%" },
];

// Mock nomination data - in real app this would come from API
const generateMockNominations = () => {
  const topicSets = [
    ["Technology", "AI", "Innovation"],
    ["Politics", "Policy", "Democracy"],
    ["Business", "Entrepreneurship", "Economics"],
    ["Science", "Research", "Climate"],
    ["Comedy", "Entertainment", "Culture"],
    ["Health", "Wellness", "Medicine"],
    ["Education", "Learning", "Philosophy"],
  ];

  return mockSpeakers.map((speaker, index) => ({
    nominationId: `nom-${index}`,
    name: speaker.speakerName,
    imageUrl: speaker.speakerImageSrc,
    xHandle: speaker.speakerImageAlt ? `@${speaker.speakerImageAlt.toLowerCase().replace(/\s+/g, "")}` : undefined,
    podcast: ["The Joe Rogan Experience", "Lex Fridman Podcast", "Smartless", "The Daily", "All-In Podcast"][index % 5],
    podcastImage: ["/podcasts/the_joe_rogan_experience.webp", "/podcasts/lex_fridman_podcast.webp", "/podcasts/smartless.webp", "/podcasts/the_daily.webp", "/podcasts/all_in_podcast.webp"][index % 5],
    status: ["trending", "new", "near-goal", "confirmed"][index % 4] as "trending" | "new" | "near-goal" | "confirmed",
    category: ["Technology", "Politics", "Business", "Science", "Comedy"][index % 5],
    zeitgeist: (index % 5) + 1,
    topics: topicSets[index % topicSets.length],
    voteCount: Math.floor(Math.random() * 5000) + 100,
    pledgeAmount: Math.floor(Math.random() * 50000) + 500,
    commentCount: Math.floor(Math.random() * 200) + 5,
    hasVoted: Math.random() > 0.7, // 30% chance user has voted
  }));
};

const categories = ["All", "Technology", "Politics", "Business", "Science", "Comedy", "Health", "Economics"];
const podcastSizes = ["All Sizes", "Small", "Mid", "Major"];
const statuses = ["All Status", "New", "Trending", "Near Goal", "Confirmed"];
const zeitgeistLevels = ["All Heat", "🔥", "🔥🔥", "🔥🔥🔥", "🔥🔥🔥🔥", "🔥🔥🔥🔥🔥"];

// Calculate hot score (Reddit-style algorithm)
const getHotScore = (topic: TrendingTopic) => {
  const now = new Date().getTime();
  const createdTime = topic.createdAt instanceof Date 
    ? topic.createdAt.getTime() 
    : new Date(topic.createdAt).getTime();
  const ageInHours = (now - createdTime) / (1000 * 60 * 60);
  const votes = topic.votedCount;
  
  // Hot score = votes / (age + 2)^1.5
  // The +2 prevents division by very small numbers and gives new posts a boost
  return votes / Math.pow(ageInHours + 2, 1.5);
};

// Get hot topics sorted by hot score
const getHotTopics = (limit: number = 10): TrendingTopic[] => {
  return [...trendingTopics]
    .sort((a, b) => getHotScore(b) - getHotScore(a))
    .slice(0, limit);
};

const ExploreNominations = () => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedSize, setSelectedSize] = useState("All Sizes");
  const [selectedStatus, setSelectedStatus] = useState("All Status");
  const [selectedZeitgeist, setSelectedZeitgeist] = useState("All Heat");
  const [sortBy, setSortBy] = useState("Most Voted");
  const [nominations, setNominations] = useState(generateMockNominations());
  const [displayedNominations, setDisplayedNominations] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const itemsPerPage = 12;
  const [currentTopicIndex, setCurrentTopicIndex] = useState(0);
  
  // Get top 5 hottest topics
  const hotTopics = getHotTopics(5);
  
  // Auto-rotate topics every 4 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTopicIndex((prev) => (prev + 1) % hotTopics.length);
    }, 4000);
    
    return () => clearInterval(interval);
  }, [hotTopics.length]);

  // Filter nominations based on current filters
  const getFilteredNominations = useCallback(() => {
    let filtered = [...nominations];

    if (searchQuery) {
      filtered = filtered.filter(
        (nom) =>
          nom.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          nom.podcast.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (selectedCategory !== "All") {
      filtered = filtered.filter((nom) => nom.category === selectedCategory);
    }

    if (selectedStatus !== "All Status") {
      filtered = filtered.filter((nom) => nom.status.toLowerCase() === selectedStatus.toLowerCase());
    }

    if (selectedZeitgeist !== "All Heat") {
      const level = selectedZeitgeist.split("🔥").length - 1;
      filtered = filtered.filter((nom) => nom.zeitgeist === level);
    }

    return filtered;
  }, [nominations, searchQuery, selectedCategory, selectedStatus, selectedZeitgeist]);

  // Load more nominations (pagination)
  const loadMoreNominations = useCallback(() => {
    const filtered = getFilteredNominations();
    const startIndex = 0;
    const endIndex = page * itemsPerPage;
    const newDisplayed = filtered.slice(startIndex, endIndex);
    
    setDisplayedNominations(newDisplayed);
    setHasMore(endIndex < filtered.length);
  }, [page, getFilteredNominations, itemsPerPage]);

  // Initial load and filter changes
  useEffect(() => {
    setPage(1);
    const filtered = getFilteredNominations();
    setDisplayedNominations(filtered.slice(0, itemsPerPage));
    setHasMore(itemsPerPage < filtered.length);
  }, [searchQuery, selectedCategory, selectedStatus, selectedZeitgeist]);

  // Load more on page change
  useEffect(() => {
    if (page > 1) {
      loadMoreNominations();
    }
  }, [page, loadMoreNominations]);

  // Infinite scroll handler
  useEffect(() => {
    const handleScroll = () => {
      if (
        window.innerHeight + document.documentElement.scrollTop
        >= document.documentElement.offsetHeight - 500 &&
        hasMore &&
        !isLoading
      ) {
        setIsLoading(true);
        setTimeout(() => {
          setPage((prev) => prev + 1);
          setIsLoading(false);
        }, 500);
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [hasMore, isLoading]);

  // Reset all filters
  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedCategory("All");
    setSelectedSize("All Sizes");
    setSelectedStatus("All Status");
    setSelectedZeitgeist("All Heat");
  };

  return (
    <div className="min-h-screen">
      <Grid width="contained" className="py-8 gap-6">
        {/* Header Section */}
        <header className="col-span-12 text-center space-y-6 py-16 px-4">
          <Text variant="h2" className="text-gray-900 dark:text-white max-w-lg mx-auto">
            Explore the dialogues fans are bringing to life
          </Text>
          <Text variant="bodyL" className="text-gray-600 dark:text-[#a89dba] max-w-2xl mx-auto">
            Vote, pledge, or follow — your influence shapes the next episodes.
          </Text>
        </header>

        {/* Stats Section */}
        <section className="col-span-12 grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            {overallStats.map((stat, index) => (
              <Card
                key={index}
                className="hover:border-purple-300 dark:hover:border-purple-600 transition-all"
              >
                <CardContent className="p-6 text-center">
                  <Text variant="h4" className="text-gray-900 dark:text-white mb-1">
                    {stat.value}
                  </Text>
                  <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                    {stat.label}
                  </Text>
                  {stat.trend && (
                    <Badge className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-0 mt-2">
                      {stat.trend}
                    </Badge>
                  )}
                </CardContent>
              </Card>
            ))}
        </section>

        {/* Hot Topics Carousel */}
        <section className="col-span-12 mb-8">
          <Card className="hover:border-purple-300 dark:hover:border-purple-600 transition-all">
            <CardContent className="p-6">
              {/* Header */}
              <div className="flex items-center justify-between mb-4">
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  Hot Topics for {new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                </Text>
                <Link href="/prototypes/zeitgeist-topics">
                  <button className="text-sm font-medium text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors flex items-center gap-1">
                    View All
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </Link>
              </div>

              {/* Vertical Rotating Carousel */}
              <div className="relative h-28 overflow-hidden">
                {hotTopics.map((topic, index) => {
                  const isActive = index === currentTopicIndex;
                  const isPrev = index === (currentTopicIndex - 1 + hotTopics.length) % hotTopics.length;
                  const isNext = index === (currentTopicIndex + 1) % hotTopics.length;
                  
                  let translateY = "100%";
                  let opacity = 0;
                  
                  if (isActive) {
                    translateY = "0%";
                    opacity = 1;
                  } else if (isPrev) {
                    translateY = "-100%";
                    opacity = 0;
                  } else if (isNext) {
                    translateY = "100%";
                    opacity = 0;
                  }
                  
                  return (
                    <Link 
                      key={topic.id} 
                      href={`/prototypes/zeitgeist-topics/${topic.id}`}
                    >
                      <div
                        className="absolute inset-0 transition-all duration-500 ease-in-out cursor-pointer"
                        style={{
                          transform: `translateY(${translateY})`,
                          opacity: opacity,
                        }}
                      >
                        <div className="flex items-start gap-3 p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#0e0b16] transition-colors">
                          {/* Ranking Badge */}
                          <Badge className="bg-purple-600 dark:bg-purple-400 text-white shrink-0 h-6 px-2">
                            #{index + 1}
                          </Badge>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <Text 
                              variant="bodyL" 
                              className="text-gray-900 dark:text-white font-semibold mb-2 hover:text-purple-600 dark:hover:text-purple-400 transition-colors"
                            >
                              {topic.question}
                            </Text>
                            
                            {/* Tags and Stats Row */}
                            <div className="flex items-center gap-3 flex-wrap">
                              {topic.tags.slice(0, 2).map((tag) => (
                                <Badge 
                                  key={tag} 
                                  variant="secondary" 
                                  className="text-xs"
                                >
                                  {tag}
                                </Badge>
                              ))}
                              
                              <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-[#7e7287] ml-auto">
                                <span className="flex items-center gap-1">
                                  <TrendingUp className="w-3 h-3" />
                                  {formatCount(topic.votedCount)}
                                </span>
                                <span className="flex items-center gap-1">
                                  <MessageSquare className="w-3 h-3" />
                                  {formatCount(topic.commentsCount)}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Users className="w-3 h-3" />
                                  {topic.nominees.length}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Mic className="w-3 h-3" />
                                  {topic.podcasts.length}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Progress Indicators */}
              <div className="flex items-center justify-center gap-2 mt-3">
                {hotTopics.map((_, index) => (
                  <button
                    key={index}
                    onClick={() => setCurrentTopicIndex(index)}
                    className={`h-1 rounded-full transition-all ${
                      index === currentTopicIndex 
                        ? "w-6 bg-purple-600 dark:bg-purple-400" 
                        : "w-1 bg-gray-300 dark:bg-[#251d3a] hover:bg-gray-400 dark:hover:bg-[#3a3152]"
                    }`}
                    aria-label={`Go to topic ${index + 1}`}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Integrated Search and Filter Section */}
        <section className="col-span-12">
          <Card>
            <CardContent className="p-6">
              {/* Search Bar Row */}
              <div className="flex gap-3 mb-6">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                  <Input
                    placeholder="Search speakers, podcasts, topics..."
                    value={searchQuery}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                
                {/* Sort Dropdown */}
                <div className="relative">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="appearance-none pl-4 pr-10 py-2 rounded-lg border border-gray-200 dark:border-[#251d3a] bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-600 dark:focus:ring-purple-400 cursor-pointer"
                  >
                    <option>Most Voted</option>
                    <option>Most Pledged</option>
                    <option>Recently Active</option>
                    <option>Newest</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5 pointer-events-none" />
                </div>
              </div>

              <div className="space-y-3">
                {/* Category Filters */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <Text variant="bodyS" className="text-gray-700 dark:text-[#a89dba] font-semibold">
                      Categories
                    </Text>
                    {(selectedCategory !== "All" || selectedStatus !== "All Status" || selectedZeitgeist !== "All Heat") && (
                      <button
                        onClick={handleResetFilters}
                        className="text-xs text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1.5">
                    {categories.map((category) => (
                      <button
                        key={category}
                        onClick={() => setSelectedCategory(category)}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap ${
                          selectedCategory === category
                            ? "bg-purple-600 hover:bg-purple-700 text-white"
                            : "bg-gray-100 dark:bg-[#251d3a] text-gray-600 dark:text-[#7e7287] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                        }`}
                      >
                        {category}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status & Zeitgeist Filters - Same Row */}
                <div className="grid grid-cols-2 gap-4">
                  {/* Status Filters */}
                  <div>
                    <Text variant="bodyS" className="text-gray-700 dark:text-[#a89dba] font-semibold mb-2">
                      Status
                    </Text>
                    <div className="flex gap-1.5 overflow-x-auto pb-1.5">
                      {statuses.map((status) => (
                        <button
                          key={status}
                          onClick={() => setSelectedStatus(status)}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap ${
                            selectedStatus === status
                              ? "bg-purple-600 hover:bg-purple-700 text-white"
                              : "bg-gray-100 dark:bg-[#251d3a] text-gray-600 dark:text-[#7e7287] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Zeitgeist Heat Filters */}
                  <div>
                    <Text variant="bodyS" className="text-gray-700 dark:text-[#a89dba] font-semibold mb-2">
                      Zeitgeist Heat
                    </Text>
                    <div className="flex gap-1.5 overflow-x-auto pb-1.5">
                      {zeitgeistLevels.map((level) => (
                        <button
                          key={level}
                          onClick={() => setSelectedZeitgeist(level)}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-all whitespace-nowrap ${
                            selectedZeitgeist === level
                              ? "bg-purple-600 hover:bg-purple-700 text-white"
                              : "bg-gray-100 dark:bg-[#251d3a] text-gray-600 dark:text-[#7e7287] hover:bg-gray-200 dark:hover:bg-[#3a3152]"
                          }`}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Results Section */}
        <section className="col-span-12 space-y-4">
          <div className="flex items-center justify-between">
            <Text variant="bodyL" className="text-gray-600 dark:text-[#7e7287]">
              Showing {displayedNominations.length} of 10,420 nominations
            </Text>
          </div>

          {displayedNominations.length === 0 ? (
            <Card className="p-12">
              <CardContent className="text-center space-y-4">
                <div className="text-6xl mb-4">🔍</div>
                <Text variant="h4" className="text-gray-900 dark:text-white">
                  No nominations found
                </Text>
                <Text variant="bodyL" className="text-gray-500 dark:text-[#7e7287]">
                  Try adjusting your filters or search query
                </Text>
                <button
                  onClick={handleResetFilters}
                  className="mt-4 px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors"
                >
                  Reset Filters
                </button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {displayedNominations.map((nomination, index) => (
                <NominationCard
                  key={`${nomination.nominationId}-${index}`}
                  nominationId={nomination.nominationId}
                  speakerName={nomination.name}
                  speakerImage={nomination.imageUrl}
                  speakerHandle={nomination.xHandle}
                  podcastName={nomination.podcast}
                  podcastImage={nomination.podcastImage}
                  topics={nomination.topics}
                  voteCount={nomination.voteCount}
                  pledgeAmount={nomination.pledgeAmount}
                  commentCount={nomination.commentCount}
                  status={nomination.status}
                  hasVoted={nomination.hasVoted}
                  onVote={() => {
                    console.log("Voted on", nomination.name);
                    // In real app, would call API to vote
                  }}
                  onPledge={() => {
                    console.log("Pledged to", nomination.name);
                    // In real app, would open pledge modal
                  }}
                  onClick={() => {
                    console.log("Clicked on", nomination.name);
                    // In real app, would navigate to nomination detail
                  }}
                />
              ))}
            </div>
          )}

          {/* Loading Indicator */}
          {isLoading && (
            <div className="flex justify-center items-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
              <Text variant="bodyL" className="ml-3 text-gray-600 dark:text-[#7e7287]">
                Loading more nominations...
              </Text>
            </div>
          )}

          {/* End of Results */}
          {!hasMore && displayedNominations.length > 0 && (
            <div className="text-center py-8">
              <Text variant="bodyL" className="text-gray-500 dark:text-[#7e7287]">
                You&apos;ve reached the end of the results
              </Text>
              <button
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className="mt-4 px-6 py-2 bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] hover:bg-gray-200 dark:hover:bg-[#3a3152] font-semibold rounded-lg transition-colors"
              >
                Back to Top
              </button>
            </div>
          )}
        </section>
      </Grid>
    </div>
  );
};

export default ExploreNominations;

