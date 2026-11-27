import React, { useState, useEffect } from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { Grid } from "@/components/ui/atoms/grid/Grid";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { Link } from "@/components/ui/atoms/typography/Link";
import Icon from "@/components/ui/atoms/icons/Icon";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselDots,
} from "@/components/ui/carousel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  ThumbsUp,
  MessageSquare,
  Trophy,
  Award,
  CheckCircle,
  BarChart3,
  Globe,
  Plus,
  ExternalLink,
  Sparkles,
  Music,
  HeadphonesIcon,
  ExternalLinkIcon,
  Rss,
  Twitter,
  Bookmark,
  Youtube,
  Zap
} from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useToast } from "@/components/ui/use-toast";

// ============================================
// TYPE DEFINITIONS
// ============================================

interface PodcastProfile {
  id: string;
  name: string;
  host: string;
  category: string;
  categories: string[];
  imageUrl: string;
  description: string;
  followers: number;
  totalPlays: number;
  totalEpisodes: number;
  engagementRate: number;
  growthRate: number;
  listenerRetention: number;
  avgWatchTime: number;
}

interface Episode {
  id: string;
  title: string;
  coverArt: string;
  playCount: number;
  likes: number;
  engagementRate: number;
  duration: string;
  publishDate: string;
  description: string;
}

interface Nominee {
  id: string;
  rank: number;
  name: string;
  avatar: string;
  votes: number;
  plays: number;
  followers: number;
  engagement: number;
  status: "active" | "appeared" | "accepted";
  bio?: string;
}

interface FeaturedFan {
  id: string;
  name: string;
  avatar: string;
  badge: "Top Commenter" | "Super Listener" | "Top Supporter" | "Most Active";
  engagementScore: number;
  totalVotes: number;
  totalPledges: number;
}

interface Topic {
  id: string;
  question: string;
  nominatedGuest: string;
  nominationUrl: string;
  fanName: string;
  fanAvatar: string;
  votes: number;
  timestamp: string;
  status: "pending" | "responded" | "discussed";
  response?: string;
  episodeTitle?: string;
  episodeId?: string;
}

interface DemographicData {
  gender: { male: number; female: number; other: number };
  age: {
    "18-24": number;
    "25-34": number;
    "35-44": number;
    "45-54": number;
    "55+": number;
  };
  locations: Array<{ country: string; percentage: number; flag: string }>;
}

interface GrowthDataPoint {
  month: string;
  listeners: number;
}

interface Collaborator {
  id: string;
  name: string;
  avatar: string;
  appearances: number;
  nominationUrl: string;
}

interface ConnectedPlatform {
  name: string;
  connected: boolean;
  icon: string;
  followers?: number;
}

interface RelatedPodcast {
  id: string;
  name: string;
  imageUrl: string;
  overlapScore: number;
  category: string;
}

interface EngagementMetric {
  episodeTitle: string;
  retentionRate: number;
  avgWatchTime: string;
  dropOffPoint: string;
  interactions: number;
}

interface TopicBreakdown {
  topic: string;
  frequency: number;
  episodeCount: number;
  color: string;
}

// ============================================
// MOCK DATA
// ============================================

const mockPodcastProfile: PodcastProfile = {
  id: "pod-1",
  name: "The Lex Fridman Podcast",
  host: "Lex Fridman",
  category: "Technology",
  categories: ["Technology", "Business", "Innovation", "AI"],
  imageUrl: "/podcasts/lex_fridman_podcast.webp",
  description: "Exploring the cutting edge of technology, innovation, and the minds shaping our digital future. Weekly deep-dive conversations with industry leaders, innovators, and visionaries.",
  followers: 234567,
  totalPlays: 5420000,
  totalEpisodes: 156,
  engagementRate: 87.5,
  growthRate: 23.4,
  listenerRetention: 92.3,
  avgWatchTime: 78.5
};

const mockEpisodes: Episode[] = [
  {
    id: "ep-1",
    title: "The Future of AI with Sam Altman",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 523000,
    likes: 12400,
    engagementRate: 94.2,
    duration: "2h 15m",
    publishDate: "2024-10-15",
    description: "Deep dive into AI safety, AGI development, and the future of OpenAI"
  },
  {
    id: "ep-2",
    title: "Quantum Computing Breakthrough",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 445000,
    likes: 9800,
    engagementRate: 89.1,
    duration: "1h 45m",
    publishDate: "2024-10-08",
    description: "Understanding quantum supremacy and its implications for technology"
  },
  {
    id: "ep-3",
    title: "Crypto & Web3: Beyond the Hype",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 412000,
    likes: 8900,
    engagementRate: 86.5,
    duration: "2h 05m",
    publishDate: "2024-10-01",
    description: "Real-world applications of blockchain technology and decentralization"
  },
  {
    id: "ep-4",
    title: "SpaceX Mars Mission Update",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 389000,
    likes: 11200,
    engagementRate: 91.3,
    duration: "1h 30m",
    publishDate: "2024-09-24",
    description: "Latest developments in Mars colonization and Starship progress"
  },
  {
    id: "ep-5",
    title: "Biotech Revolution: CRISPR & Gene Editing",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 367000,
    likes: 7600,
    engagementRate: 83.7,
    duration: "1h 55m",
    publishDate: "2024-09-17",
    description: "Exploring gene editing technology and its ethical implications"
  },
  {
    id: "ep-6",
    title: "Climate Tech Solutions",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 334000,
    likes: 6900,
    engagementRate: 81.2,
    duration: "1h 40m",
    publishDate: "2024-09-10",
    description: "Innovative approaches to solving climate change through technology"
  },
  {
    id: "ep-7",
    title: "Neural Interfaces & Brain-Computer Tech",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 298000,
    likes: 8200,
    engagementRate: 87.9,
    duration: "2h 20m",
    publishDate: "2024-09-03",
    description: "Neuralink and the future of human-computer interaction"
  },
  {
    id: "ep-8",
    title: "5G & The Connected World",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 276000,
    likes: 5800,
    engagementRate: 79.5,
    duration: "1h 25m",
    publishDate: "2024-08-27",
    description: "How 5G is transforming connectivity and enabling new technologies"
  },
  {
    id: "ep-9",
    title: "Robotics & Automation",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 312000,
    likes: 7100,
    engagementRate: 84.6,
    duration: "1h 50m",
    publishDate: "2024-08-20",
    description: "The rise of autonomous systems and their impact on industries"
  },
  {
    id: "ep-10",
    title: "Privacy in the Digital Age",
    coverArt: "/podcasts/lex_fridman_podcast.webp",
    playCount: 289000,
    likes: 6500,
    engagementRate: 82.1,
    duration: "1h 35m",
    publishDate: "2024-08-13",
    description: "Data privacy, surveillance, and protecting digital rights"
  }
];

const mockNominees: Nominee[] = [
  {
    id: "nom-1",
    rank: 1,
    name: "Elon Musk",
    avatar: "/faces/face-1.jpg",
    votes: 8947,
    plays: 2340000,
    followers: 156000000,
    engagement: 94.5,
    status: "active",
    bio: "CEO of Tesla, SpaceX, and X"
  },
  {
    id: "nom-2",
    rank: 2,
    name: "Satya Nadella",
    avatar: "/faces/face-2.jpg",
    votes: 7623,
    plays: 1890000,
    followers: 12300000,
    engagement: 91.2,
    status: "active",
    bio: "CEO of Microsoft"
  },
  {
    id: "nom-3",
    rank: 3,
    name: "Jensen Huang",
    avatar: "/faces/face-3.jpg",
    votes: 6834,
    plays: 1560000,
    followers: 890000,
    engagement: 89.7,
    status: "active",
    bio: "CEO of NVIDIA"
  },
  {
    id: "nom-4",
    rank: 4,
    name: "Demis Hassabis",
    avatar: "/faces/face-4.jpg",
    votes: 5912,
    plays: 1230000,
    followers: 567000,
    engagement: 87.3,
    status: "active",
    bio: "CEO of Google DeepMind"
  },
  {
    id: "nom-5",
    rank: 5,
    name: "Yann LeCun",
    avatar: "/faces/face-5.jpg",
    votes: 5234,
    plays: 1090000,
    followers: 432000,
    engagement: 85.8,
    status: "active",
    bio: "Chief AI Scientist at Meta"
  },
  {
    id: "nom-6",
    rank: 6,
    name: "Dario Amodei",
    avatar: "/faces/face-6.jpg",
    votes: 4567,
    plays: 890000,
    followers: 234000,
    engagement: 83.4,
    status: "active",
    bio: "CEO of Anthropic"
  },
  {
    id: "nom-7",
    rank: 7,
    name: "Fei-Fei Li",
    avatar: "/faces/face-7.jpg",
    votes: 3912,
    plays: 756000,
    followers: 198000,
    engagement: 81.9,
    status: "active",
    bio: "Co-Director Stanford HAI"
  },
  {
    id: "nom-8",
    rank: 8,
    name: "Andrew Ng",
    avatar: "/faces/face-8.jpg",
    votes: 3456,
    plays: 678000,
    followers: 2450000,
    engagement: 80.2,
    status: "appeared",
    bio: "Founder of DeepLearning.AI"
  }
];

const mockFeaturedFans: FeaturedFan[] = [
  {
    id: "fan-1",
    name: "Sarah Chen",
    avatar: "/faces/fans_1.png",
    badge: "Top Commenter",
    engagementScore: 98,
    totalVotes: 234,
    totalPledges: 5600
  },
  {
    id: "fan-2",
    name: "Michael Rodriguez",
    avatar: "/faces/fans_2.png",
    badge: "Super Listener",
    engagementScore: 95,
    totalVotes: 189,
    totalPledges: 8900
  },
  {
    id: "fan-3",
    name: "Emma Wilson",
    avatar: "/faces/fans_3.png",
    badge: "Top Supporter",
    engagementScore: 92,
    totalVotes: 156,
    totalPledges: 12400
  },
  {
    id: "fan-4",
    name: "James Kim",
    avatar: "/faces/fans_4.png",
    badge: "Most Active",
    engagementScore: 89,
    totalVotes: 201,
    totalPledges: 4200
  },
  {
    id: "fan-5",
    name: "Lisa Anderson",
    avatar: "/faces/fans_5.png",
    badge: "Top Commenter",
    engagementScore: 87,
    totalVotes: 178,
    totalPledges: 6700
  }
];

const mockTopics: Topic[] = [
  {
    id: "topic-1",
    question: "What are your thoughts on AGI timeline predictions and how should we prepare?",
    nominatedGuest: "Sam Altman",
    nominationUrl: "/nominations/sam-altman",
    fanName: "Alex Thompson",
    fanAvatar: "/faces/fans_1.png",
    votes: 456,
    timestamp: "2024-10-20T10:30:00Z",
    status: "pending"
  },
  {
    id: "topic-2",
    question: "How can smaller companies compete in the AI race against tech giants?",
    nominatedGuest: "Demis Hassabis",
    nominationUrl: "/nominations/demis-hassabis",
    fanName: "Jordan Lee",
    fanAvatar: "/faces/fans_2.png",
    votes: 389,
    timestamp: "2024-10-19T15:45:00Z",
    status: "pending"
  },
  {
    id: "topic-3",
    question: "What's your take on AI regulation and global governance frameworks?",
    nominatedGuest: "Yann LeCun",
    nominationUrl: "/nominations/yann-lecun",
    fanName: "Sam Rivera",
    fanAvatar: "/faces/fans_3.png",
    votes: 312,
    timestamp: "2024-10-18T09:20:00Z",
    status: "responded",
    response: "Great question! I'll cover this in next week's episode."
  },
  {
    id: "topic-4",
    question: "Can you discuss the ethics of AI in healthcare and medical diagnostics?",
    nominatedGuest: "Dr. Fei-Fei Li",
    nominationUrl: "/nominations/fei-fei-li",
    fanName: "Taylor Morgan",
    fanAvatar: "/faces/fans_4.png",
    votes: 278,
    timestamp: "2024-10-17T14:10:00Z",
    status: "pending"
  },
  {
    id: "topic-5",
    question: "How will quantum computing impact current AI models and training?",
    nominatedGuest: "Ilya Sutskever",
    nominationUrl: "/nominations/ilya-sutskever",
    fanName: "Casey Park",
    fanAvatar: "/faces/fans_5.png",
    votes: 245,
    timestamp: "2024-10-16T11:55:00Z",
    status: "discussed",
    episodeTitle: "Quantum Computing Breakthrough",
    episodeId: "ep-2"
  },
  {
    id: "topic-6",
    question: "What are the most underrated AI startups to watch in 2025?",
    nominatedGuest: "Andrew Ng",
    nominationUrl: "/nominations/andrew-ng",
    fanName: "Riley Chen",
    fanAvatar: "/faces/fans_1.png",
    votes: 223,
    timestamp: "2024-10-15T16:30:00Z",
    status: "pending"
  },
  {
    id: "topic-7",
    question: "How should developers balance innovation with AI safety concerns?",
    nominatedGuest: "Dario Amodei",
    nominationUrl: "/nominations/dario-amodei",
    fanName: "Morgan Blake",
    fanAvatar: "/faces/fans_2.png",
    votes: 198,
    timestamp: "2024-10-14T13:25:00Z",
    status: "pending"
  },
  {
    id: "topic-8",
    question: "What's the future of work with AI automation becoming more capable?",
    nominatedGuest: "Jensen Huang",
    nominationUrl: "/nominations/jensen-huang",
    fanName: "Drew Sullivan",
    fanAvatar: "/faces/fans_3.png",
    votes: 176,
    timestamp: "2024-10-13T10:40:00Z",
    status: "responded",
    response: "Planning a full episode on this topic soon!"
  }
];

const mockDemographics: DemographicData = {
  gender: {
    male: 67,
    female: 31,
    other: 2
  },
  age: {
    "18-24": 18,
    "25-34": 42,
    "35-44": 26,
    "45-54": 11,
    "55+": 3
  },
  locations: [
    { country: "United States", percentage: 45, flag: "🇺🇸" },
    { country: "United Kingdom", percentage: 12, flag: "🇬🇧" },
    { country: "Canada", percentage: 8, flag: "🇨🇦" },
    { country: "Germany", percentage: 7, flag: "🇩🇪" },
    { country: "Australia", percentage: 6, flag: "🇦🇺" },
    { country: "India", percentage: 5, flag: "🇮🇳" },
    { country: "Netherlands", percentage: 4, flag: "🇳🇱" },
    { country: "Other", percentage: 13, flag: "🌍" }
  ]
};

const mockGrowthData: GrowthDataPoint[] = [
  { month: "Jan", listeners: 145000 },
  { month: "Feb", listeners: 158000 },
  { month: "Mar", listeners: 172000 },
  { month: "Apr", listeners: 189000 },
  { month: "May", listeners: 203000 },
  { month: "Jun", listeners: 221000 },
  { month: "Jul", listeners: 238000 },
  { month: "Aug", listeners: 256000 },
  { month: "Sep", listeners: 278000 },
  { month: "Oct", listeners: 302000 },
  { month: "Nov", listeners: 329000 },
  { month: "Dec", listeners: 358000 }
];

const mockCollaborators: Collaborator[] = [
  {
    id: "collab-1",
    name: "Dr. Sarah Johnson",
    avatar: "/faces/face-2.jpg",
    appearances: 8,
    nominationUrl: "/nominations/dr-sarah-johnson"
  },
  {
    id: "collab-2",
    name: "Prof. David Chen",
    avatar: "/faces/face-3.jpg",
    appearances: 6,
    nominationUrl: "/nominations/prof-david-chen"
  },
  {
    id: "collab-3",
    name: "Maria Garcia",
    avatar: "/faces/face-4.jpg",
    appearances: 5,
    nominationUrl: "/nominations/maria-garcia"
  },
  {
    id: "collab-4",
    name: "Robert Kim",
    avatar: "/faces/face-5.jpg",
    appearances: 4,
    nominationUrl: "/nominations/robert-kim"
  },
  {
    id: "collab-5",
    name: "Jennifer Lee",
    avatar: "/faces/face-6.jpg",
    appearances: 3,
    nominationUrl: "/nominations/jennifer-lee"
  }
];

const mockConnectedPlatforms: ConnectedPlatform[] = [
  { name: "Spotify", connected: true, icon: "spotify", followers: 145000 },
  { name: "Apple Podcasts", connected: true, icon: "apple", followers: 98000 },
  { name: "YouTube", connected: true, icon: "youtube", followers: 234000 },
  { name: "X (Twitter)", connected: true, icon: "twitter", followers: 67000 },
  { name: "Instagram", connected: false, icon: "instagram" },
  { name: "TikTok", connected: false, icon: "tiktok" }
];

const mockRelatedPodcasts: RelatedPodcast[] = [
  {
    id: "related-1",
    name: "Lex Fridman Podcast",
    imageUrl: "/podcasts/lex_fridman_podcast.webp",
    overlapScore: 78,
    category: "Technology"
  },
  {
    id: "related-2",
    name: "All-In Podcast",
    imageUrl: "/podcasts/pod-3.jpg",
    overlapScore: 72,
    category: "Business"
  },
  {
    id: "related-3",
    name: "Acquired",
    imageUrl: "/podcasts/pod-1.jpg",
    overlapScore: 68,
    category: "Technology"
  },
  {
    id: "related-4",
    name: "The Tim Ferriss Show",
    imageUrl: "/podcasts/pod-2.jpg",
    overlapScore: 65,
    category: "Business"
  }
];

const mockEngagementMetrics: EngagementMetric[] = [
  {
    episodeTitle: "The Future of AI with Sam Altman",
    retentionRate: 94.2,
    avgWatchTime: "2h 07m",
    dropOffPoint: "1h 58m",
    interactions: 3240
  },
  {
    episodeTitle: "Quantum Computing Breakthrough",
    retentionRate: 89.1,
    avgWatchTime: "1h 34m",
    dropOffPoint: "1h 28m",
    interactions: 2156
  },
  {
    episodeTitle: "Crypto & Web3: Beyond the Hype",
    retentionRate: 86.5,
    avgWatchTime: "1h 48m",
    dropOffPoint: "1h 42m",
    interactions: 1987
  },
  {
    episodeTitle: "SpaceX Mars Mission Update",
    retentionRate: 91.3,
    avgWatchTime: "1h 22m",
    dropOffPoint: "1h 18m",
    interactions: 2834
  },
  {
    episodeTitle: "Biotech Revolution: CRISPR",
    retentionRate: 83.7,
    avgWatchTime: "1h 37m",
    dropOffPoint: "1h 31m",
    interactions: 1645
  }
];

const mockTopicBreakdown: TopicBreakdown[] = [
  { topic: "Artificial Intelligence", frequency: 42, episodeCount: 28, color: "bg-purple-600" },
  { topic: "Innovation", frequency: 35, episodeCount: 23, color: "bg-blue-600" },
  { topic: "Technology", frequency: 32, episodeCount: 21, color: "bg-indigo-600" },
  { topic: "Business", frequency: 25, episodeCount: 16, color: "bg-green-600" },
  { topic: "Future Trends", frequency: 20, episodeCount: 13, color: "bg-orange-600" },
  { topic: "Space Exploration", frequency: 15, episodeCount: 10, color: "bg-red-600" },
  { topic: "Biotech", frequency: 12, episodeCount: 8, color: "bg-pink-600" },
  { topic: "Climate Tech", frequency: 10, episodeCount: 7, color: "bg-teal-600" }
];

// ============================================
// COMPONENT
// ============================================

export default function PodcastDetailPrototype() {
  const flagValue = useFeatureFlagEnabled("prototype-features");
  const { toast } = useToast();
  
  // Feature flag handling
  const [isProduction, setIsProduction] = useState(false);
  
  // State management
  const [episodeSortBy, setEpisodeSortBy] = useState<"plays" | "likes" | "engagement">("plays");
  const [topicFilter, setTopicFilter] = useState<"votes" | "recent">("votes");
  const [showFullLeaderboard, setShowFullLeaderboard] = useState(true);
  const [currentFanIndex, setCurrentFanIndex] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [nomineeView, setNomineeView] = useState<"leaderboard" | "grid">("leaderboard");
  const [nomineeSortBy, setNomineeSortBy] = useState<"votes" | "pledges" | "recent">("votes");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  // Auto-rotate featured fans
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentFanIndex((prev) => (prev + 1) % mockFeaturedFans.length);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const prototypeFeaturesEnabled = isProduction ? flagValue : true;

  // Loading state for feature flag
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

  // Sorted episodes
  const sortedEpisodes = [...mockEpisodes].sort((a, b) => {
    if (episodeSortBy === "plays") return b.playCount - a.playCount;
    if (episodeSortBy === "likes") return b.likes - a.likes;
    return b.engagementRate - a.engagementRate;
  });

  // Sorted topics
  const sortedTopics = [...mockTopics].sort((a, b) => {
    if (topicFilter === "votes") return b.votes - a.votes;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  // Sorted nominees - for grid view
  const sortedNominees = [...mockNominees].sort((a, b) => {
    if (nomineeSortBy === "votes") return b.votes - a.votes;
    if (nomineeSortBy === "pledges") {
      // Mock pledges calculation based on engagement
      const aPledges = a.engagement * 100;
      const bPledges = b.engagement * 100;
      return bPledges - aPledges;
    }
    // Sort by rank for "recent" (lower rank = more recent nomination)
    return a.rank - b.rank;
  });

  // Featured fans carousel navigation
  const nextFan = () => {
    setCurrentFanIndex((prev) => (prev + 1) % mockFeaturedFans.length);
  };

  const prevFan = () => {
    setCurrentFanIndex((prev) => (prev - 1 + mockFeaturedFans.length) % mockFeaturedFans.length);
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  const formatTimeAgo = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    return `${days} days ago`;
  };

  return (
    <TooltipProvider>
      <div className="min-h-screen">
        {/* Back Button */}
        <Grid width="contained" className="pt-8">
          <div className="col-span-12">
            <Link href="/prototypes" variant="linkL">
              ← Back to Prototypes
            </Link>
          </div>
        </Grid>

        {/* Claim Page CTA - Top of Page */}
        <Grid width="contained" className="pt-4 pb-4">
          <div className="col-span-12">
            <Card className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white border-none">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                  <div>
                    <Text variant="h5" className="text-white mb-1">
                      Are you the host of this podcast?
                    </Text>
                    <Text variant="bodyM" className="text-purple-100">
                      Claim your page to customize it and engage with your community
                    </Text>
                  </div>
                  <button
                    className="px-6 py-3 bg-white text-purple-600 font-semibold rounded-lg hover:bg-gray-100 transition-colors whitespace-nowrap"
                    onClick={() => {
                      toast({ title: "Claim Page", description: "Claiming feature coming soon!" });
                    }}
                  >
                    Claim This Page
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>
        </Grid>

        {/* Header Section - Epic 1: Podcast Overview */}
        <Grid width="contained" className="pb-6">
          <div className="col-span-12">
            <Card className="border border-gray-200 dark:border-[#251d3a]">
              <CardContent className="p-6">
                <div className="flex flex-col md:flex-row gap-6">
                  {/* Podcast Cover */}
                  <div className="flex-shrink-0">
                    <img
                      src={mockPodcastProfile.imageUrl}
                      alt={mockPodcastProfile.name}
                      className="w-32 h-32 md:w-48 md:h-48 rounded-lg object-cover shadow-lg"
                    />
                    
                    {/* Social & Platform Links */}
                    <div className="mt-4 grid grid-cols-4 gap-2">
                      <TooltipProvider>
                        {[
                          { icon: <Globe className="w-4 h-4" />, label: "Website", action: "Opening Website" },
                          { icon: <Bookmark className="w-4 h-4" />, label: "Save", action: "Bookmarked" },
                          { icon: <Twitter className="w-4 h-4" />, label: "Twitter/X", action: "Opening Twitter" },
                          { icon: <Rss className="w-4 h-4" />, label: "RSS Feed", action: "RSS Feed" },
                          { icon: <Music className="w-4 h-4" />, label: "Apple Podcasts", action: "Opening Apple Podcasts" },
                          { icon: <HeadphonesIcon className="w-4 h-4" />, label: "Spotify", action: "Opening Spotify" },
                          { icon: <Youtube className="w-4 h-4" />, label: "YouTube", action: "Opening YouTube" },
                          { icon: <ExternalLink className="w-4 h-4" />, label: "More Platforms", action: "More Platforms" },
                        ].map((item, idx) => (
                          <Tooltip key={idx}>
                            <TooltipTrigger asChild>
                              <button
                                className="w-10 h-10 flex items-center justify-center border border-gray-300 dark:border-[#251d3a] rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                                onClick={() => {
                                  toast({ title: item.action, description: `${item.action}...` });
                                }}
                              >
                                {item.icon}
                              </button>
                            </TooltipTrigger>
                            <TooltipContent>{item.label}</TooltipContent>
                          </Tooltip>
                        ))}
                      </TooltipProvider>
                    </div>
                  </div>

                  {/* Podcast Info */}
                  <div className="flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                      <div>
                        <Text variant="h3" className="text-gray-900 dark:text-white mb-2">
                          {mockPodcastProfile.name}
                        </Text>
                        <Text variant="bodyL" className="text-gray-600 dark:text-[#a89dba] mb-3">
                          Hosted by{" "}
                          <Link 
                            href={`/profiles/${mockPodcastProfile.host.toLowerCase().replace(/\s+/g, "-")}`}
                            variant="linkL"
                            textClassName="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 font-medium"
                          >
                            {mockPodcastProfile.host}
                          </Link>
                        </Text>
                        <div className="flex flex-wrap gap-2">
                          {mockPodcastProfile.categories.map((cat) => (
                            <Tag key={cat} label={cat} variant="default" size="sm" />
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col gap-3">
                        <button
                          className="px-6 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold rounded-lg transition-colors"
                          onClick={() => {
                            toast({ title: "Vote for a Guest", description: "Opening nomination flow..." });
                          }}
                        >
                          <Plus className="w-5 h-5 mr-2 inline" />
                          Vote for a guest
                        </button>
                        <button
                          className="px-6 py-3 border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                          onClick={() => {
                            toast({ title: "Add Voter", description: "Add voter from tweet feature coming soon!" });
                          }}
                        >
                          <ExternalLinkIcon className="w-4 h-4 mr-2 inline" />
                          Share
                        </button>
                      </div>
                    </div>

                    {/* Description */}
                    <div className="mt-4">
                      <Text variant="bodyL" className="text-gray-600 dark:text-[#7e7287] leading-relaxed mb-4">
                        {mockPodcastProfile.description}
                      </Text>
                    </div>

                    {/* Key Stats */}
                    <div className="grid grid-cols-4 gap-0 mt-8 border border-gray-200 dark:border-[#251d3a] rounded-lg overflow-hidden">
                      {[
                        { label: "Guest Nominations", value: mockNominees.length },
                        { label: "Total Votes", value: formatNumber(mockNominees.reduce((sum, n) => sum + n.votes, 0)) },
                        { label: "Total Pledged", value: `$${formatNumber(mockFeaturedFans.reduce((sum, f) => sum + f.totalPledges, 0))}` },
                        { label: "Questions Covered", value: "127" },
                      ].map((stat, idx) => (
                        <div 
                          key={idx}
                          className={`p-8 bg-gradient-to-br from-white to-gray-50 dark:from-[#171226] dark:to-[#251d3a] ${
                            idx < 3 ? "border-r border-gray-200 dark:border-[#251d3a]" : ""
                          }`}
                        >
                          <Text variant="caption" className="text-gray-500 dark:text-[#7e7287] uppercase tracking-wider mb-3 font-medium">
                            {stat.label}
                          </Text>
                          <Text variant="h2" className="text-gray-900 dark:text-white">
                            {stat.value}
                          </Text>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </Grid>


        {/* Trending Nominees Carousel */}
        <Grid width="contained" className="pb-6">
          <div className="col-span-12 space-y-4">
            <Text variant="h4" className="text-gray-900 dark:text-white">
              Trending Nominees
            </Text>
            
            <Carousel
              opts={{
                align: "start",
                loop: true,
                containScroll: "trimSnaps",
              }}
              className="w-full"
              slidesToShow={1}
              slidesToScroll={1}
              responsive={{
                lg: { slidesToShow: 3, slidesToScroll: 3 },
                md: { slidesToShow: 2, slidesToScroll: 2 },
              }}
            >
              <CarouselContent className="-ml-2 md:-ml-5">
                {[
                  { name: "Sam Altman", role: "CEO of OpenAI", image: "/faces/sam_altman.jpg", rank: 1, votes: "12.4K" },
                  { name: "Jordan Peterson", role: "Clinical Psychologist & Author", image: "/faces/jordan_peterson.jpg", rank: 2, votes: "10.8K" },
                  { name: "Vitalik Buterin", role: "Co-founder of Ethereum", image: "/faces/vitalik.jpg", rank: 3, votes: "8.2K" },
                  { name: "Satya Nadella", role: "CEO of Microsoft", image: "/faces/satya_nadella.jpg", rank: 4, votes: "7.1K" },
                  { name: "Bill Gates", role: "Co-founder of Microsoft", image: "/faces/gates.jpg", rank: 5, votes: "6.3K" },
                  { name: "Kanye West", role: "Artist & Entrepreneur", image: "/faces/kanye_west.jpg", rank: 6, votes: "5.9K" },
                ].map((nominee, index) => (
                  <CarouselItem key={index} className="pl-2 md:pl-5">
                    <Card className="hover:border-primary/30 transition-all cursor-pointer h-full">
                      <CardContent className="p-6">
                        <div className="flex flex-col items-center text-center">
                          <Avatar
                            src={nominee.image}
                            alt={nominee.name}
                            size="xl"
                            variant="circle"
                            className="mb-4"
                          />
                          <Text variant="h6" className="text-gray-900 dark:text-white mb-1">
                            {nominee.name}
                          </Text>
                          <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287] mb-3">
                            {nominee.role}
                          </Text>
                          <Badge className="bg-purple-100 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border-0 mb-4">
                            #{nominee.rank} • {nominee.votes} votes
                          </Badge>
                          <button
                            className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors"
                            onClick={() => toast({ title: "Vote Recorded!", description: `You voted for ${nominee.name}` })}
                          >
                            VOTE
                          </button>
                        </div>
                      </CardContent>
                    </Card>
                  </CarouselItem>
                ))}
              </CarouselContent>
              <CarouselDots className="mt-4" />
            </Carousel>
          </div>
        </Grid>

        {/* Main Content with Tabs and Sidebar */}
        <Grid width="contained" className="pb-8">
          {/* Main Content Area */}
          <div className="col-span-12 lg:col-span-8">
            <Tabs defaultValue="nominees" className="w-full">
              <TabsList className="grid w-full grid-cols-3 lg:grid-cols-5">
                <TabsTrigger value="nominees">Nominees</TabsTrigger>
                <TabsTrigger value="topics">Topics</TabsTrigger>
                <TabsTrigger value="episodes">Episodes</TabsTrigger>
                <TabsTrigger value="insights">Demographics</TabsTrigger>
                <TabsTrigger value="collabs">Past Guests</TabsTrigger>
              </TabsList>

                {/* Epic 2: Top Episodes Tab */}
                <TabsContent value="episodes" className="space-y-4">
                  <div className="flex justify-between items-center">
                    <Text variant="h5" className="text-gray-900 dark:text-white">Episodes</Text>
                    <Select value={episodeSortBy} onValueChange={(val: any) => setEpisodeSortBy(val)}>
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="plays">By Plays</SelectItem>
                        <SelectItem value="likes">By Likes</SelectItem>
                        <SelectItem value="engagement">By Engagement</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {sortedEpisodes.map((episode) => (
                      <Card key={episode.id} className="hover:border-primary/30 transition-all cursor-pointer">
                        <CardContent className="p-4">
                          <img
                            src={episode.coverArt}
                            alt={episode.title}
                            className="w-full h-32 object-cover rounded-lg mb-3"
                          />
                          <Text variant="h6" className="text-gray-900 dark:text-white mb-2 line-clamp-2">
                            {episode.title}
                          </Text>
                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <div>
                              <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                                Plays: <span className="font-semibold text-gray-900 dark:text-white">{formatNumber(episode.playCount)}</span>
                              </Text>
                            </div>
                            <div>
                              <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                                Likes: <span className="font-semibold text-gray-900 dark:text-white">{formatNumber(episode.likes)}</span>
                              </Text>
                            </div>
                            <div>
                              <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                                Engagement: <span className="font-semibold text-gray-900 dark:text-white">{episode.engagementRate}%</span>
                              </Text>
                            </div>
                            <div>
                              <Text variant="bodyS" className="text-gray-500 dark:text-[#7e7287]">
                                Duration: <span className="font-semibold text-gray-900 dark:text-white">{episode.duration}</span>
                              </Text>
                            </div>
                          </div>
                          <Text variant="caption" className="text-gray-400 dark:text-[#635a6e] mb-3 block">
                            Published {new Date(episode.publishDate).toLocaleDateString()}
                          </Text>
                          <button
                            className="w-full px-4 py-2 border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                            onClick={() => {
                              toast({
                                title: "Analytics",
                                description: `Viewing detailed analytics for "${episode.title}"`
                              });
                            }}
                          >
                            <HeadphonesIcon className="w-4 h-4 mr-2 inline" />
                            Listen Now
                          </button>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </TabsContent>

                {/* Nominees Tab - Main Focus */}
                <TabsContent value="nominees" className="space-y-6">
                  {/* View Controls */}
                  <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <Text variant="h5" className="text-gray-900 dark:text-white">
                        Who should appear on this podcast?
                      </Text>
                      <Badge className="bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] border-0">
                        {sortedNominees.length} nominees
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select value={nomineeSortBy} onValueChange={(val: any) => setNomineeSortBy(val)}>
                        <SelectTrigger className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="votes">Most Votes</SelectItem>
                          <SelectItem value="pledges">Most Pledged</SelectItem>
                          <SelectItem value="recent">Most Recent</SelectItem>
                        </SelectContent>
                      </Select>
                      <div className="flex rounded-md border border-gray-300 dark:border-[#251d3a]">
                        <button
                          className={`px-3 py-2 rounded-l-md transition-colors ${
                            nomineeView === "leaderboard"
                              ? "bg-purple-600 text-white"
                              : "bg-transparent text-gray-700 dark:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                          onClick={() => setNomineeView("leaderboard")}
                        >
                          <Trophy className="w-4 h-4" />
                        </button>
                        <button
                          className={`px-3 py-2 rounded-r-md transition-colors ${
                            nomineeView === "grid"
                              ? "bg-purple-600 text-white"
                              : "bg-transparent text-gray-700 dark:text-[#a89dba] hover:bg-gray-100 dark:hover:bg-[#251d3a]"
                          }`}
                          onClick={() => setNomineeView("grid")}
                        >
                          <BarChart3 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Leaderboard View */}
                  {nomineeView === "leaderboard" && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Trophy className="w-5 h-5 text-yellow-500" />
                          <Text variant="h5" className="text-gray-900 dark:text-white">
                            Top 3 Nominees
                          </Text>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                      <div className="flex items-end justify-center gap-4 mb-6">
                        {/* 2nd Place */}
                        <div className="flex flex-col items-center">
                          <Tooltip>
                            <TooltipTrigger>
                              <div className="relative mb-2">
                                <Avatar
                                  src={mockNominees[1].avatar}
                                  alt={mockNominees[1].name}
                                  size="xl"
                                  variant="circle"
                                  className="border-4 border-gray-400"
                                />
                                <div className="absolute -top-2 -right-2 w-8 h-8 bg-gray-400 rounded-full flex items-center justify-center text-white font-bold">
                                  2
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <div className="text-sm">
                                <p className="font-semibold">{mockNominees[1].name}</p>
                                <p>{formatNumber(mockNominees[1].votes)} votes</p>
                                <p>{mockNominees[1].bio}</p>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                          <div className="bg-gradient-to-t from-gray-400 to-gray-300 w-32 h-24 rounded-t-lg flex items-center justify-center">
                            <div className="text-center">
                              <Text variant="bodyM" className="text-white font-bold">{mockNominees[1].name}</Text>
                              <Text variant="bodyS" className="text-white">{formatNumber(mockNominees[1].votes)}</Text>
                            </div>
                          </div>
                        </div>

                        {/* 1st Place */}
                        <div className="flex flex-col items-center">
                          <Tooltip>
                            <TooltipTrigger>
                              <div className="relative mb-2">
                                <Avatar
                                  src={mockNominees[0].avatar}
                                  alt={mockNominees[0].name}
                                  size="xl"
                                  variant="circle"
                                  className="border-4 border-yellow-500 w-24 h-24"
                                />
                                <div className="absolute -top-2 -right-2 w-8 h-8 bg-yellow-500 rounded-full flex items-center justify-center text-white font-bold">
                                  1
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <div className="text-sm">
                                <p className="font-semibold">{mockNominees[0].name}</p>
                                <p>{formatNumber(mockNominees[0].votes)} votes</p>
                                <p>{mockNominees[0].bio}</p>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                          <div className="bg-gradient-to-t from-yellow-500 to-yellow-400 w-32 h-32 rounded-t-lg flex items-center justify-center">
                            <div className="text-center">
                              <Text variant="bodyM" className="text-white font-bold">{mockNominees[0].name}</Text>
                              <Text variant="bodyS" className="text-white">{formatNumber(mockNominees[0].votes)}</Text>
                            </div>
                          </div>
                        </div>

                        {/* 3rd Place */}
                        <div className="flex flex-col items-center">
                          <Tooltip>
                            <TooltipTrigger>
                              <div className="relative mb-2">
                                <Avatar
                                  src={mockNominees[2].avatar}
                                  alt={mockNominees[2].name}
                                  size="xl"
                                  variant="circle"
                                  className="border-4 border-orange-700"
                                />
                                <div className="absolute -top-2 -right-2 w-8 h-8 bg-orange-700 rounded-full flex items-center justify-center text-white font-bold">
                                  3
                                </div>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent>
                              <div className="text-sm">
                                <p className="font-semibold">{mockNominees[2].name}</p>
                                <p>{formatNumber(mockNominees[2].votes)} votes</p>
                                <p>{mockNominees[2].bio}</p>
                              </div>
                            </TooltipContent>
                          </Tooltip>
                          <div className="bg-gradient-to-t from-orange-700 to-orange-600 w-32 h-20 rounded-t-lg flex items-center justify-center">
                            <div className="text-center">
                              <Text variant="bodyM" className="text-white font-bold">{mockNominees[2].name}</Text>
                              <Text variant="bodyS" className="text-white">{formatNumber(mockNominees[2].votes)}</Text>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="text-center">
                        <button
                          className="px-6 py-2 border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                          onClick={() => setShowFullLeaderboard(!showFullLeaderboard)}
                        >
                          {showFullLeaderboard ? "Hide" : "View"} Full Leaderboard
                        </button>
                      </div>
                    </CardContent>
                  </Card>
                  )}

                  {/* Full Leaderboard Table */}
                  {nomineeView === "leaderboard" && showFullLeaderboard && (
                    <Card>
                      <CardContent className="p-4">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Rank</TableHead>
                              <TableHead>Nominee</TableHead>
                              <TableHead>Votes</TableHead>
                              <TableHead>Pledges</TableHead>
                              <TableHead>Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {sortedNominees.slice(3).map((nominee, idx) => (
                              <TableRow key={nominee.id}>
                                <TableCell>#{idx + 4}</TableCell>
                                <TableCell>
                                  <div className="flex items-center gap-2">
                                    <Avatar
                                      src={nominee.avatar}
                                      alt={nominee.name}
                                      size="sm"
                                      variant="circle"
                                    />
                                    <div>
                                      <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">{nominee.name}</Text>
                                      <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">{nominee.bio}</Text>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Text variant="bodyM" className="text-gray-900 dark:text-white">{formatNumber(nominee.votes)}</Text>
                                </TableCell>
                                <TableCell>
                                  <Text variant="bodyM" className="text-gray-900 dark:text-white">${formatNumber(nominee.engagement * 100)}</Text>
                                </TableCell>
                                <TableCell>
                                  <Badge variant={nominee.status === "appeared" ? "default" : "secondary"}>
                                    {nominee.status}
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  )}

                  {/* Grid View */}
                  {nomineeView === "grid" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {sortedNominees.map((nominee) => (
                        <Card key={nominee.id} className="hover:border-primary/30 transition-all cursor-pointer">
                          <CardContent className="p-4">
                            <div className="flex gap-4">
                              <Avatar
                                src={nominee.avatar}
                                alt={nominee.name}
                                size="lg"
                                variant="circle"
                              />
                              <div className="flex-1">
                                <div className="flex items-start justify-between mb-2">
                                  <div>
                                    <Text variant="h6" className="text-gray-900 dark:text-white">{nominee.name}</Text>
                                    <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287]">{nominee.bio}</Text>
                                  </div>
                                  <Badge variant={nominee.status === "appeared" ? "default" : "secondary"}>
                                    {nominee.status}
                                  </Badge>
                                </div>
                                <div className="grid grid-cols-3 gap-2 mb-3">
                                  <div>
                                    <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287]">Votes</Text>
                                    <Text variant="bodyM" className="text-purple-600 font-semibold">{formatNumber(nominee.votes)}</Text>
                                  </div>
                                  <div>
                                    <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287]">Pledged</Text>
                                    <Text variant="bodyM" className="text-green-600 font-semibold">${formatNumber(nominee.engagement * 100)}</Text>
                                  </div>
                                  <div>
                                    <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287]">Rank</Text>
                                    <Text variant="bodyM" className="text-orange-600 font-semibold">#{nominee.rank}</Text>
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  <button
                                    className="flex-1 px-4 py-2 border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors text-sm"
                                    onClick={() => {
                                      toast({ title: "Vote", description: `Voted for ${nominee.name}!` });
                                    }}
                                  >
                                    <ThumbsUp className="w-3 h-3 mr-1 inline" />
                                    Vote
                                  </button>
                                  <button
                                    className="flex-1 px-4 py-2 border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors text-sm"
                                    onClick={() => {
                                      toast({ title: "Pledge", description: `Pledging support for ${nominee.name}` });
                                    }}
                                  >
                                    <Award className="w-3 h-3 mr-1 inline" />
                                    Pledge
                                  </button>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}

                  {/* Call to Action */}
                  <Card className="bg-gray-50 dark:bg-[#251d3a]/50 border-dashed">
                    <CardContent className="p-6 text-center">
                      <Text variant="h6" className="text-gray-900 dark:text-white mb-2">
                        Don&apos;t see who you want?
                      </Text>
                      <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287] mb-4">
                        Nominate a new speaker for this podcast
                      </Text>
                      <button
                        className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors inline-flex items-center"
                        onClick={() => {
                          toast({ title: "Nominate", description: "Nomination feature coming soon!" });
                        }}
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Vote for a guest
                      </button>
                    </CardContent>
                  </Card>
                </TabsContent>

                {/* Epic 4: Audience Insights Tab */}
                <TabsContent value="insights" className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Demographics</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      {/* Gender Distribution */}
                      <div>
                        <h4 className="font-semibold mb-3">Gender Distribution</h4>
                        <div className="space-y-2">
                          <div>
                            <div className="flex justify-between text-sm mb-1">
                              <span>Male</span>
                              <span>{mockDemographics.gender.male}%</span>
                            </div>
                            <Progress value={mockDemographics.gender.male} className="h-2" />
                          </div>
                          <div>
                            <div className="flex justify-between text-sm mb-1">
                              <span>Female</span>
                              <span>{mockDemographics.gender.female}%</span>
                            </div>
                            <Progress value={mockDemographics.gender.female} className="h-2" />
                          </div>
                          <div>
                            <div className="flex justify-between text-sm mb-1">
                              <span>Other</span>
                              <span>{mockDemographics.gender.other}%</span>
                            </div>
                            <Progress value={mockDemographics.gender.other} className="h-2" />
                          </div>
                        </div>
                      </div>

                      {/* Age Groups */}
                      <div>
                        <h4 className="font-semibold mb-3">Age Groups</h4>
                        <div className="space-y-2">
                          {Object.entries(mockDemographics.age).map(([range, percentage]) => (
                            <div key={range}>
                              <div className="flex justify-between text-sm mb-1">
                                <span>{range}</span>
                                <span>{percentage}%</span>
                              </div>
                              <Progress value={percentage} className="h-2" />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Locations */}
                      <div>
                        <h4 className="font-semibold mb-3">Top Locations</h4>
                        <div className="space-y-2">
                          {mockDemographics.locations.map((loc) => (
                            <div key={loc.country} className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-2xl">{loc.flag}</span>
                                <span className="text-sm">{loc.country}</span>
                              </div>
                              <span className="text-sm font-semibold">{loc.percentage}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Growth Chart */}
                  {/* <Card>
                    <CardHeader>
                      <CardTitle>Listener Growth</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="h-64 flex items-end justify-between gap-2">
                        {mockGrowthData.map((data, idx) => {
                          const maxListeners = Math.max(...mockGrowthData.map(d => d.listeners));
                          const height = (data.listeners / maxListeners) * 100;
                          return (
                            <Tooltip key={idx}>
                              <TooltipTrigger className="flex-1">
                                <div className="flex flex-col items-center gap-1 h-full justify-end">
                                  <div
                                    className="w-full bg-purple-600 hover:bg-purple-700 rounded-t transition-all"
                                    style={{ height: `${height}%` }}
                                  />
                                  <span className="text-xs text-gray-600 dark:text-gray-400">
                                    {data.month}
                                  </span>
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{formatNumber(data.listeners)} listeners</p>
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card> */}
                </TabsContent>

                {/* Epic 5: Topics & Questions Tab */}
                <TabsContent value="topics" className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        <Text variant="h5" className="text-gray-900 dark:text-white">
                          Submit a Topic or Question
                        </Text>
                      </CardTitle>
                      <CardDescription>
                        <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287]">
                          Suggest topics you&apos;d like to hear discussed on the podcast
                        </Text>
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-4">
                        <Textarea
                          placeholder="What would you like to hear about?"
                          className="min-h-24"
                        />
                        <button
                          className="w-full px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg transition-colors inline-flex items-center justify-center"
                          onClick={() => {
                            toast({
                              title: "Topic Submitted!",
                              description: "Your question has been added to the community queue"
                            });
                          }}
                        >
                          <MessageSquare className="w-4 h-4 mr-2" />
                          Submit Question
                        </button>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="flex justify-between items-center">
                    <Text variant="h5" className="text-gray-900 dark:text-white">Community Questions</Text>
                    <Select value={topicFilter} onValueChange={(val: any) => setTopicFilter(val)}>
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="votes">Top Voted</SelectItem>
                        <SelectItem value="recent">Most Recent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-4">
                    {sortedTopics.map((topic) => (
                      <Card key={topic.id}>
                        <CardContent className="p-4">
                          <div className="flex gap-4">
                            <Avatar
                              src={topic.fanAvatar}
                              alt={topic.fanName}
                              size="md"
                              variant="circle"
                            />
                            <div className="flex-1">
                              <div className="flex items-start justify-between mb-2">
                                <div>
                                  <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">{topic.fanName}</Text>
                                  <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                                    {formatTimeAgo(topic.timestamp)} • Question for{" "}
                                    <Link href={topic.nominationUrl} variant="linkS" textClassName="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 font-semibold">
                                      {topic.nominatedGuest}
                                    </Link>
                                  </Text>
                                </div>
                                <Badge
                                  variant={
                                    topic.status === "discussed"
                                      ? "default"
                                      : topic.status === "responded"
                                        ? "secondary"
                                        : "outline"
                                  }
                                >
                                  {topic.status}
                                </Badge>
                              </div>
                              <Text variant="bodyL" className="text-gray-700 dark:text-[#a89dba] mb-3">{topic.question}</Text>
                              {topic.response && (
                                <div className="bg-purple-50 dark:bg-purple-900/20 p-3 rounded-lg mb-3">
                                  <Text variant="bodyS" className="text-purple-900 dark:text-purple-200">
                                    <strong>Response:</strong> {topic.response}
                                  </Text>
                                </div>
                              )}
                              {topic.status === "discussed" && topic.episodeTitle && (
                                <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-lg mb-3 flex items-center justify-between">
                                  <div>
                                    <Text variant="bodyM" className="text-green-900 dark:text-green-200 font-semibold mb-1">
                                      ✓ Discussed in Episode #420
                                    </Text>
                                    <Text variant="bodyS" className="text-green-800 dark:text-green-300">
                                      {topic.episodeTitle}
                                    </Text>
                                  </div>
                                  <button
                                    className="px-4 py-2 text-sm border border-green-600 text-green-600 hover:bg-green-600 hover:text-white font-semibold rounded-lg transition-colors"
                                    onClick={() => {
                                      toast({ 
                                        title: "Listen Now", 
                                        description: `Opening "${topic.episodeTitle}"` 
                                      });
                                    }}
                                  >
                                    <HeadphonesIcon className="w-3 h-3 mr-1 inline" />
                                    Listen Now
                                  </button>
                                </div>
                              )}
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  className="px-4 py-2 text-sm border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                                  onClick={() => {
                                    toast({ title: "Voted!", description: "Your vote has been recorded" });
                                  }}
                                >
                                  <ThumbsUp className="w-3 h-3 mr-1 inline" />
                                  {topic.votes}
                                </button>
                                <button
                                  className="px-4 py-2 text-sm bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-600 hover:to-amber-600 text-white border-0 shadow-md font-semibold rounded-lg transition-colors"
                                  onClick={() => {
                                    toast({ 
                                      title: "Question Boosted! 🚀", 
                                      description: "This question will be prioritized for the guest" 
                                    });
                                  }}
                                >
                                  <Zap className="w-3 h-3 mr-1 fill-white inline" />
                                  Boost
                                </button>
                                {topic.status === "pending" && (
                                  <>
                                    <button
                                      className="px-4 py-2 text-sm border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                                      onClick={() => {
                                        toast({
                                          title: "Response Posted",
                                          description: "Your response has been sent to the fan"
                                        });
                                      }}
                                    >
                                      Respond
                                    </button>
                                    <button
                                      className="px-4 py-2 text-sm border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                                      onClick={() => {
                                        toast({
                                          title: "Marked as Discussed",
                                          description: "This topic is now marked as covered"
                                        });
                                      }}
                                    >
                                      <CheckCircle className="w-3 h-3 mr-1 inline" />
                                      Mark as Discussed
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </TabsContent>

                {/* Epic 10: Collaborations Tab */}
                <TabsContent value="collabs" className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        <Text variant="h5" className="text-gray-900 dark:text-white">Frequent Collaborators</Text>
                      </CardTitle>
                      <CardDescription>
                        <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287]">Regular contributors to the podcast</Text>
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Appearances</TableHead>
                            <TableHead>Nomination</TableHead>
                            <TableHead>Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {mockCollaborators.map((collab) => (
                            <TableRow key={collab.id}>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <Avatar
                                    src={collab.avatar}
                                    alt={collab.name}
                                    size="sm"
                                    variant="circle"
                                  />
                                  <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">{collab.name}</Text>
                                </div>
                              </TableCell>
                              <TableCell>
                                <Text variant="bodyM" className="text-gray-900 dark:text-white">{collab.appearances} episodes</Text>
                              </TableCell>
                              <TableCell>
                                <Link href={collab.nominationUrl} variant="linkS" textClassName="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300">
                                  View Nomination
                                </Link>
                              </TableCell>
                              <TableCell>
                                <button
                                  className="px-4 py-2 text-sm border border-gray-300 dark:border-[#251d3a] text-gray-700 dark:text-[#a89dba] font-semibold rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                                  onClick={() => {
                                    toast({ 
                                      title: "Listen Now", 
                                      description: `Opening episodes with ${collab.name}` 
                                    });
                                  }}
                                >
                                  <HeadphonesIcon className="w-3 h-3 mr-1 inline" />
                                  Listen Now
                                </button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>
            </div>

          {/* Sidebar - Top Supporters & Related Podcasts */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Top Supporters */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  <Text variant="h6" className="text-gray-900 dark:text-white">
                    Top Supporters
                  </Text>
                </CardTitle>
                <CardDescription>
                  <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                    Most engaged fans of this podcast
                  </Text>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {mockFeaturedFans.slice(0, 5).map((fan) => (
                  <div key={fan.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-[#251d3a] transition-colors">
                    <Avatar
                      src={fan.avatar}
                      alt={fan.name}
                      size="md"
                      variant="circle"
                    />
                    <div className="flex-1 min-w-0">
                      <Text variant="bodyM" className="text-gray-900 dark:text-white font-semibold">{fan.name}</Text>
                      <Text variant="caption" className="text-gray-600 dark:text-[#7e7287]">
                        {fan.totalVotes} votes • ${formatNumber(fan.totalPledges)}
                      </Text>
                    </div>
                    <Badge className="bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] border-0 text-xs">
                      {fan.badge}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Topic Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>
                  <Text variant="h6" className="text-gray-900 dark:text-white">Topic Breakdown</Text>
                </CardTitle>
                <CardDescription>
                  <Text variant="caption" className="text-gray-500 dark:text-[#7e7287]">
                    What this podcast discusses most frequently
                  </Text>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {mockTopicBreakdown.map((topic) => (
                    <div key={topic.topic}>
                      <div className="flex items-center justify-between mb-2">
                        <Text variant="bodyM" className="text-gray-900 dark:text-white font-medium">{topic.topic}</Text>
                        <Text variant="caption" className="text-gray-600 dark:text-[#7e7287]">
                          {topic.episodeCount} episodes • {topic.frequency}%
                        </Text>
                      </div>
                      <div className="relative h-2 bg-gray-200 dark:bg-[#251d3a] rounded-full overflow-hidden">
                        <div
                          className={`absolute left-0 top-0 h-full ${topic.color} transition-all duration-500`}
                          style={{ width: `${topic.frequency}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </Grid>

        {/* Epic 12: Similar Podcasts - Horizontal Scroller */}
        <Grid width="contained" className="pb-8">
          <div className="col-span-12">
            <Card>
              <CardHeader>
                <CardTitle>
                  <Text variant="h5" className="text-gray-900 dark:text-white">Similar Podcasts</Text>
                </CardTitle>
                <CardDescription>
                  <Text variant="bodyM" className="text-gray-600 dark:text-[#7e7287]">
                    Based on audience overlap
                  </Text>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-gray-600 scrollbar-track-transparent">
                  {mockRelatedPodcasts.map((podcast) => (
                    <div
                      key={podcast.id}
                      className="flex-shrink-0 w-64 p-4 rounded-lg border border-gray-200 dark:border-[#251d3a] hover:border-primary/30 transition-all cursor-pointer"
                    >
                      <img
                        src={podcast.imageUrl}
                        alt={podcast.name}
                        className="w-full h-40 rounded-lg object-cover mb-3"
                      />
                      <Text variant="h6" className="text-gray-900 dark:text-white mb-2 line-clamp-2">
                        {podcast.name}
                      </Text>
                      <Tag label={podcast.category} variant="default" size="sm" className="mb-2" />
                      <Text variant="bodyS" className="text-gray-600 dark:text-[#7e7287]">
                        {podcast.overlapScore}% audience overlap
                      </Text>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </Grid>

      </div>
    </TooltipProvider>
  );
}

