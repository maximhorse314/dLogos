import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { 
  TrendingUp, 
  Globe, 
  Users, 
  Mic, 
  FileText, 
  MessageSquare, 
  ThumbsUp, 
  ThumbsDown,
  Clock,
  MapPin,
  Star,
  ArrowLeft,
  ExternalLink,
  Calendar,
  Loader2
} from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import Link from "next/link";

// Mock Data Types
interface Topic {
  id: string;
  title: string;
  summary: string;
  description: string;
  citations: string[];
  created_at: string;
  engagement: {
    views: number;
    upvotes: number;
    downvotes: number;
    comments: number;
  };
  trending_score: number;
  tags: string[];
}

interface Speaker {
  id: string;
  name: string;
  title: string;
  bio: string;
  image_url: string;
  credentials: string[];
  relevance_score: number;
  x_handle?: string;
}

interface Podcast {
  id: string;
  name: string;
  description: string;
  host: string;
  episode_count: number;
  image_url: string;
  relevance_score: number;
  category: string;
}

interface GeographicData {
  country: string;
  city: string;
  discussion_count: number;
  lat: number;
  lng: number;
}

interface Petition {
  id: string;
  title: string;
  summary: string;
  signatures: number;
  created_at: string;
}

// Categories for the top navigation
const categories = [
  "Home", "Politics", "Business", "Technology", "Net Zero", 
  "Gulf", "Africa", "Security", "Media", "CEO Signal"
];

// Mock Data
const mockTopics: Topic[] = [
  {
    id: "ai-safety-dialogue",
    title: "Why we need Yoshua Bengio and Sam Altman in the same room to discuss AI safety",
    summary: "The divergent views between AI pioneers on safety protocols demand urgent dialogue as commercial pressure clashes with existential risk concerns.",
    description: "As AI capabilities accelerate, the gap between commercial AI leaders and academic safety researchers has become a critical conversation bottleneck. Yoshua Bengio's recent warnings about existential risk stand in stark contrast to industry optimism, creating a dialogue deficit that could determine humanity's future with AI.",
    citations: [
      "Bengio's open letter on AI risk - Montreal AI Ethics Institute, January 2024",
      "OpenAI safety roadmap update - OpenAI Safety Team, January 2024",
      "Academic-industry collaboration report - Partnership on AI, December 2023"
    ],
    created_at: "2024-01-15T08:00:00Z",
    engagement: {
      views: 25340,
      upvotes: 1892,
      downvotes: 145,
      comments: 356
    },
    trending_score: 95,
    tags: ["AI Safety", "Dialogue", "Ethics", "Technology"]
  },
  {
    id: "climate-finance-conversation",
    title: "The unfinished conversation: Climate finance ministers avoid the hard questions",
    summary: "COP29's promises remain hollow without frank dialogue between developed and developing nations on loss and damage funding mechanisms.",
    description: "The most crucial conversations about climate finance are happening in corridors, not conference rooms. Developing nations demand transparent dialogue about the $100 billion pledge, while developed countries deflect accountability discussions. This communication gap threatens global climate action.",
    citations: [
      "Climate finance transparency report - Climate Policy Initiative, January 2024",
      "Developing nations coalition statement - Alliance of Small Island States, January 2024",
      "OECD climate finance analysis - OECD Environment Directorate, December 2023"
    ],
    created_at: "2024-01-14T10:30:00Z",
    engagement: {
      views: 18760,
      upvotes: 1234,
      downvotes: 89,
      comments: 267
    },
    trending_score: 88,
    tags: ["Climate", "Dialogue", "Finance", "Global"]
  },
  {
    id: "bipartisan-china-discussion",
    title: "America needs a bipartisan conversation about China strategy that goes beyond soundbites",
    summary: "Congressional hearing rooms echo with rhetoric, but substantive dialogue on long-term China policy remains absent from both parties.",
    description: "While politicians trade barbs about being 'tough on China,' the nuanced conversation about technology competition, economic interdependence, and strategic cooperation gets lost. America needs dialogue that acknowledges complexity rather than partisan positioning.",
    citations: [
      "Bipartisan China strategy analysis - Council on Foreign Relations, January 2024",
      "Congressional China caucus proceedings - House Foreign Affairs Committee, January 2024",
      "US-China Business Council policy paper - USCBC, December 2023"
    ],
    created_at: "2024-01-13T14:15:00Z",
    engagement: {
      views: 12230,
      upvotes: 820,
      downvotes: 67,
      comments: 203
    },
    trending_score: 82,
    tags: ["Dialogue", "China", "Bipartisan", "Strategy"]
  },
  {
    id: "economic-inequality-debate",
    title: "The missing middle: Why economists and workers aren't talking about the same economy",
    summary: "Economic data shows recovery while kitchen table conversations reveal struggle—bridging this communication gap requires new dialogue formats.",
    description: "Policy makers cite inflation data while families discuss choosing between groceries and gas. This disconnect isn't just political—it's a fundamental failure of economic dialogue. We need conversations that bridge the gap between macroeconomic indicators and lived experience.",
    citations: [
      "Economic perception vs. reality study - Brookings Institution, January 2024",
      "Working families economic sentiment survey - Economic Policy Institute, January 2024",
      "Federal Reserve communication effectiveness report - Fed Communications Office, December 2023"
    ],
    created_at: "2024-01-12T16:45:00Z",
    engagement: {
      views: 9840,
      upvotes: 621,
      downvotes: 94,
      comments: 125
    },
    trending_score: 78,
    tags: ["Economy", "Dialogue", "Inequality", "Communication"]
  },
  {
    id: "middle-east-peace-talks",
    title: "Breaking the silence: Why Palestinian and Israeli civil society leaders must return to dialogue",
    summary: "As official diplomacy stalls, grassroots conversations between communities offer the only path forward for sustainable peace.",
    description: "While government officials trade accusations, civil society leaders who once engaged in productive dialogue have been silenced by political pressure. These interrupted conversations—between business leaders, academics, and community organizers—may hold keys to long-term coexistence that official diplomacy cannot unlock.",
    citations: [
      "Civil society dialogue assessment - International Crisis Group, January 2024",
      "Track II diplomacy effectiveness study - Carnegie Endowment, January 2024",
      "Regional peace initiative analysis - Arab Peace Initiative Secretariat, December 2023"
    ],
    created_at: "2024-01-11T11:20:00Z",
    engagement: {
      views: 16650,
      upvotes: 1142,
      downvotes: 219,
      comments: 428
    },
    trending_score: 85,
    tags: ["Peace", "Dialogue", "Middle East", "Civil Society"]
  },
  {
    id: "africa-conservation-dialogue",
    title: "Conservation without conversation: Why local communities are excluded from wildlife protection discussions",
    summary: "International conservation funding decisions happen without meaningful dialogue with African communities who live alongside endangered species.",
    description: "Million-dollar conservation grants are allocated in boardrooms in London and New York, while the people who share their lands with elephants and rhinos are rarely included in meaningful dialogue. This communication gap undermines conservation efforts and perpetuates colonial dynamics in environmental protection.",
    citations: [
      "Community-based conservation effectiveness report - African Wildlife Foundation, January 2024",
      "Indigenous voices in conservation study - Conservation International, January 2024",
      "Participatory conservation governance analysis - Wildlife Conservation Society, December 2023"
    ],
    created_at: "2024-01-10T09:15:00Z",
    engagement: {
      views: 8340,
      upvotes: 567,
      downvotes: 34,
      comments: 89
    },
    trending_score: 71,
    tags: ["Conservation", "Africa", "Community", "Dialogue"]
  },
  {
    id: "latin-america-economic-summit",
    title: "Latin America's economic integration needs voices beyond finance ministers",
    summary: "Regional economic discussions exclude entrepreneurs, workers, and civil society from conversations that shape millions of lives.",
    description: "While finance ministers discuss macro-economic integration, the entrepreneurs building cross-border businesses, workers affected by trade agreements, and communities impacted by infrastructure projects are absent from these crucial conversations. Economic integration requires social dialogue, not just policy agreements.",
    citations: [
      "Latin American economic integration assessment - ECLAC, January 2024",
      "Regional business sentiment survey - Inter-American Development Bank, January 2024",
      "Civil society economic participation study - Oxfam Latin America, December 2023"
    ],
    created_at: "2024-01-09T13:30:00Z",
    engagement: {
      views: 6890,
      upvotes: 445,
      downvotes: 28,
      comments: 67
    },
    trending_score: 68,
    tags: ["Latin America", "Economics", "Integration", "Dialogue"]
  }
];

const mockSpeakers: { [topicId: string]: Speaker[] } = {
  "ai-safety-dialogue": [
    {
      id: "speaker-1",
      name: "Yoshua Bengio",
      title: "Turing Award Winner & Montreal Institute for Learning Algorithms",
      bio: "AI pioneer and vocal advocate for AI safety who has called for urgent dialogue between academia and industry on existential risks.",
      image_url: "/faces/placeholder-speaker-1.jpg",
      credentials: ["Turing Award Winner", "Deep Learning Pioneer", "AI Safety Advocate"],
      relevance_score: 98,
      x_handle: "@yoshuabengio"
    },
    {
      id: "speaker-2",
      name: "Sam Altman",
      title: "CEO of OpenAI",
      bio: "Leading the development of GPT and advanced AI systems while navigating the balance between innovation and safety.",
      image_url: "/faces/placeholder-speaker-2.jpg",
      credentials: ["OpenAI CEO", "Former Y Combinator President", "AI Industry Leader"],
      relevance_score: 97,
      x_handle: "@sama"
    },
    {
      id: "speaker-3",
      name: "Dario Amodei",
      title: "CEO of Anthropic",
      bio: "Co-founder of Anthropic, focused on building AI systems that are safe, beneficial, and understandable through constitutional AI.",
      image_url: "/faces/placeholder-speaker-3.jpg",
      credentials: ["Anthropic CEO", "OpenAI Co-founder", "AI Safety Researcher"],
      relevance_score: 94,
      x_handle: "@dario_amodei"
    }
  ],
  "climate-finance-conversation": [
    {
      id: "speaker-4",
      name: "Mia Mottley",
      title: "Prime Minister of Barbados",
      bio: "Leading voice for small island developing states in climate finance negotiations and advocate for innovative financing mechanisms.",
      image_url: "/faces/placeholder-speaker-4.jpg",
      credentials: ["Prime Minister Barbados", "Climate Finance Advocate", "Bridgetown Initiative Leader"],
      relevance_score: 96,
      x_handle: "@miaamormottley"
    },
    {
      id: "speaker-5",
      name: "Mark Carney",
      title: "UN Special Envoy for Climate Action & Finance",
      bio: "Former Bank of England Governor leading efforts to mobilize private finance for climate action and transition.",
      image_url: "/faces/placeholder-speaker-5.jpg",
      credentials: ["UN Climate Envoy", "Former BoE Governor", "Financial System Expert"],
      relevance_score: 93,
      x_handle: "@markjcarney"
    }
  ]
};

const mockPodcasts: { [topicId: string]: Podcast[] } = {
  "ai-safety-dialogue": [
    {
      id: "podcast-1",
      name: "AI Alignment Podcast",
      description: "Deep conversations between AI safety researchers and industry leaders about bridging the academia-industry divide.",
      host: "Lucas Perry",
      episode_count: 156,
      image_url: "/podcast-covers/ai-alignment.jpg",
      relevance_score: 96,
      category: "Dialogue"
    },
    {
      id: "podcast-2",
      name: "Conversations on AI Safety",
      description: "Facilitating difficult discussions between AI pioneers with different perspectives on existential risk.",
      host: "Robert Miles",
      episode_count: 89,
      image_url: "/podcast-covers/ai-safety.jpg",
      relevance_score: 94,
      category: "Dialogue"
    },
    {
      id: "podcast-3",
      name: "The Future of AI Dialogue",
      description: "Bringing together commercial AI leaders and academic researchers for structured conversations.",
      host: "Dario Gil",
      episode_count: 45,
      image_url: "/podcast-covers/ai-dialogue.jpg",
      relevance_score: 92,
      category: "Technology"
    }
  ],
  "climate-finance-conversation": [
    {
      id: "podcast-4",
      name: "Climate Finance Dialogues",
      description: "Frank conversations between developed and developing nations on climate funding accountability.",
      host: "Rachel Kyte",
      episode_count: 67,
      image_url: "/podcast-covers/climate-finance.jpg",
      relevance_score: 95,
      category: "Climate"
    },
    {
      id: "podcast-5",
      name: "Global South Voices",
      description: "Amplifying perspectives from climate-vulnerable nations in international finance discussions.",
      host: "Saleemul Huq",
      episode_count: 134,
      image_url: "/podcast-covers/global-south.jpg",
      relevance_score: 91,
      category: "Global"
    }
  ]
};

const mockPetitions: { [topicId: string]: Petition[] } = {
  "ai-safety-dialogue": [
    {
      id: "petition-1",
      title: "Bring Yoshua Bengio and Sam Altman together for public AI safety dialogue",
      summary: "Organize a moderated conversation between leading AI academics and industry leaders",
      signatures: 12340,
      created_at: "2024-01-10T12:00:00Z"
    },
    {
      id: "petition-2",
      title: "Create monthly AI Safety Dialogue Forums",
      summary: "Establish regular conversations between AI researchers, developers, and ethicists",
      signatures: 8567,
      created_at: "2024-01-08T09:15:00Z"
    }
  ],
  "climate-finance-conversation": [
    {
      id: "petition-3",
      title: "Open climate finance negotiations to civil society voices",
      summary: "Include community representatives and activists in climate funding discussions",
      signatures: 15780,
      created_at: "2024-01-09T14:20:00Z"
    },
    {
      id: "petition-4",
      title: "Transparent dialogue on loss and damage funding",
      summary: "Demand public conversations about climate compensation mechanisms",
      signatures: 9234,
      created_at: "2024-01-07T11:45:00Z"
    }
  ]
};

const mockGeographicData: GeographicData[] = [
  { country: "United States", city: "San Francisco", discussion_count: 1245, lat: 37.7749, lng: -122.4194 },
  { country: "United Kingdom", city: "London", discussion_count: 892, lat: 51.5074, lng: -0.1278 },
  { country: "Germany", city: "Berlin", discussion_count: 743, lat: 52.5200, lng: 13.4050 },
  { country: "Japan", city: "Tokyo", discussion_count: 654, lat: 35.6762, lng: 139.6503 },
  { country: "Canada", city: "Toronto", discussion_count: 521, lat: 43.651070, lng: -79.347015 },
];

export default function TopicsPrototype() {
  const flagValue = useFeatureFlagEnabled("prototype-features");
  const [isProduction, setIsProduction] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [userInteractions, setUserInteractions] = useState<{[topicId: string]: {voted: string | null, question: string}}>({});

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  const prototypeFeaturesEnabled = isProduction ? flagValue : true;

  // Show loading state while checking feature flag (only in production)
  if (isProduction && flagValue === undefined) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
      </div>
    );
  }

  // If features are disabled in production, show nothing
  if (isProduction && flagValue === false) {
    return null;
  }

  const handleVote = (topicId: string, vote: "up" | "down") => {
    setUserInteractions(prev => ({
      ...prev,
      [topicId]: {
        ...prev[topicId],
        voted: prev[topicId]?.voted === vote ? null : vote
      }
    }));
  };

  const handleQuestionSubmit = (topicId: string, question: string) => {
    setUserInteractions(prev => ({
      ...prev,
      [topicId]: {
        ...prev[topicId],
        question
      }
    }));
  };

  // Topics List View (News Website Layout)
  if (!selectedTopic) {
    return (
      <div className="min-h-screen bg-white dark:bg-gray-900">
        {/* Categories Banner */}
        <div className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800">
          <div className="container mx-auto px-4 py-3">
            <div className="flex items-center justify-between">
              <nav className="flex items-center space-x-8 overflow-x-auto">
                {categories.map((category) => (
                  <button
                    key={category}
                    className="text-sm text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white whitespace-nowrap px-2 py-1 rounded transition-colors"
                  >
                    {category}
                  </button>
                ))}
              </nav>
              <Badge variant="outline" className="bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-600 ml-4">
                🧪 Prototype
              </Badge>
            </div>
          </div>
        </div>

        <div className="container mx-auto px-4 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Left Sidebar - World at a Glance */}
            <div className="lg:col-span-1">
              <div className="bg-gray-50 dark:bg-gray-800 p-6 rounded-lg">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900 rounded-lg flex items-center justify-center">
                    <Globe className="w-8 h-8 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                        The World in Dialogue – At a Glance
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Updated 9:40am PDT
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {mockTopics.slice(2).map((topic, index) => (
                    <div 
                      key={topic.id}
                      className="cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 p-3 rounded-lg transition-colors"
                      onClick={() => setSelectedTopic(topic)}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-6 h-6 bg-red-600 text-white rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 mt-1">
                          {index + 3}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm text-gray-900 dark:text-white font-medium leading-tight line-clamp-3">
                            {topic.title}
                          </p>
                          {topic.title.length > 60 && (
                            <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">
                              {topic.summary}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Center Content - Main Article */}
            <div className="lg:col-span-2">
              <div className="space-y-6">
                {/* Featured Article */}
                <div 
                  className="cursor-pointer group"
                  onClick={() => setSelectedTopic(mockTopics[0])}
                >
                  <div className="text-center mb-4">
                    <Badge className="bg-blue-600 text-white text-xs uppercase tracking-wide">
                      {mockTopics[0].tags[0] || "POLITICS"}
                    </Badge>
                  </div>
                  
                  <h1 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white mb-4 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight">
                    {mockTopics[0].title}
                  </h1>
                  
                  <p className="text-lg text-gray-600 dark:text-gray-300 mb-6 leading-relaxed">
                    {mockTopics[0].summary}
                  </p>

                  {/* Featured Video */}
                  <div className="w-full h-64 md:h-80 bg-black rounded-lg mb-6 overflow-hidden relative">
                    <video 
                      className="w-full h-full object-cover"
                      controls
                      preload="metadata"
                      muted
                      autoPlay
                      playsInline
                      onLoadedData={() => {
                        const loading = document.getElementById("video-loading");
                        if (loading) {
                          loading.style.display = "none";
                        }
                      }}
                      onError={(e) => {
                        console.error("Video loading error:", e);
                        const loading = document.getElementById("video-loading");
                        const fallback = document.getElementById("video-fallback");
                        if (loading) loading.style.display = "none";
                        if (fallback) {
                          fallback.style.display = "flex";
                          fallback.classList.remove("hidden");
                        }
                      }}
                      onCanPlay={() => {
                        console.log("Video can play");
                        const loading = document.getElementById("video-loading");
                        if (loading) {
                          loading.style.display = "none";
                        }
                      }}
                    >
                      <source src="/prototypes/assets/test_video_topic.MP4" type="video/mp4" />
                      Your browser does not support the video tag.
                    </video>
                    {/* Loading indicator */}
                    <div className="absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-gray-700" id="video-loading">
                      <div className="text-center">
                        <Loader2 className="w-8 h-8 text-blue-600 dark:text-blue-400 animate-spin mx-auto mb-2" />
                        <p className="text-gray-600 dark:text-gray-400 text-sm">Loading video...</p>
                      </div>
                    </div>
                    {/* Fallback content if video fails to load */}
                    <div className="absolute inset-0 items-center justify-center bg-gradient-to-r from-gray-200 to-gray-300 dark:from-gray-700 dark:to-gray-600 rounded-lg hidden" id="video-fallback">
                      <div className="text-center">
                        <FileText className="w-16 h-16 text-gray-400 mx-auto mb-2" />
                        <p className="text-gray-500 dark:text-gray-400 text-sm">AI Safety Dialogue Preview</p>
                        <p className="text-gray-400 text-xs mt-1">Yoshua Bengio & Sam Altman Discussion</p>
                        <Button className="mt-3 text-xs" variant="outline">
                          View Full Conversation
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-sm text-gray-500 dark:text-gray-400">
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1">
                        <ThumbsUp className="w-4 h-4" />
                        {mockTopics[0].engagement.upvotes.toLocaleString()}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageSquare className="w-4 h-4" />
                        {mockTopics[0].engagement.comments}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="w-4 h-4" />
                        {mockTopics[0].engagement.views.toLocaleString()} views
                      </span>
                    </div>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      {new Date(mockTopics[0].created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Secondary Article */}
                <div 
                  className="cursor-pointer group border-t border-gray-200 dark:border-gray-700 pt-6"
                  onClick={() => setSelectedTopic(mockTopics[1])}
                >
                  <div className="grid md:grid-cols-2 gap-6">
                    <div>
                      <Badge className="bg-blue-600 text-white text-xs uppercase tracking-wide mb-3">
                        {mockTopics[1].tags[0] || "POLITICS"}
                      </Badge>
                      <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight">
                        {mockTopics[1].title}
                      </h2>
                      <p className="text-gray-600 dark:text-gray-300 mb-4 leading-relaxed">
                        {mockTopics[1].summary}
                      </p>
                      <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                        <span className="flex items-center gap-1">
                          <ThumbsUp className="w-3 h-3" />
                          {mockTopics[1].engagement.upvotes.toLocaleString()}
                        </span>
                        <span className="flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          {mockTopics[1].engagement.comments}
                        </span>
                      </div>
                    </div>
                    {/* Placeholder for secondary image */}
                    <div className="w-full h-48 bg-gradient-to-r from-gray-200 to-gray-300 dark:from-gray-700 dark:to-gray-600 rounded-lg flex items-center justify-center">
                      <div className="text-center">
                        <FileText className="w-12 h-12 text-gray-400 mx-auto mb-2" />
                        <p className="text-gray-500 dark:text-gray-400 text-xs">Image Placeholder</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Sidebar - Secondary Articles */}
            <div className="lg:col-span-1">
              <div className="space-y-6">
                {/* Secondary Articles */}
                {mockTopics.slice(2, 5).map((topic) => (
                  <div 
                    key={topic.id}
                    className="cursor-pointer group border-b border-gray-200 dark:border-gray-700 pb-6 last:border-b-0"
                    onClick={() => setSelectedTopic(topic)}
                  >
                    <div className="space-y-3">
                      <div className="w-full h-32 bg-gradient-to-r from-gray-200 to-gray-300 dark:from-gray-700 dark:to-gray-600 rounded-lg flex items-center justify-center">
                        <FileText className="w-8 h-8 text-gray-400" />
                      </div>
                      
                      <div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors leading-tight line-clamp-3">
                          {topic.title}
                        </h3>
                        <p className="text-xs text-gray-600 dark:text-gray-400 mt-2 line-clamp-2">
                          {topic.summary}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-1">
                            <ThumbsUp className="w-3 h-3" />
                            {topic.engagement.upvotes}
                          </span>
                          <span className="flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            {topic.engagement.comments}
                          </span>
                        </div>
                        <span>{new Date(topic.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Additional Topics */}
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                  <h3 className="font-bold text-gray-900 dark:text-white mb-4 text-sm uppercase tracking-wide">
                    More Topics
                  </h3>
                  <div className="space-y-3">
                    {mockTopics.slice(5).map((topic) => (
                      <div 
                        key={topic.id}
                        className="cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 p-2 rounded transition-colors"
                        onClick={() => setSelectedTopic(topic)}
                      >
                        <h4 className="text-xs font-medium text-gray-900 dark:text-white line-clamp-2 leading-tight">
                          {topic.title}
                        </h4>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="outline" className="text-xs">
                            {topic.tags[0]}
                          </Badge>
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {topic.engagement.upvotes} votes
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Back to Prototypes */}
          <div className="mt-12 text-center">
            <Link href="/prototypes">
              <Button variant="outline" className="gap-2">
                <ArrowLeft className="w-4 h-4" />
                Back to Prototypes
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Individual Topic Page View
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-purple-900">
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header with Back Button */}
        <div className="flex items-center gap-4 mb-8">
          <Button 
            variant="outline" 
            onClick={() => setSelectedTopic(null)}
            className="gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Topics
          </Button>
          
          <Badge variant="outline" className="bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-600">
            🧪 Internal Prototype
          </Badge>
        </div>

        {/* Topic Header */}
        <div className="text-center mb-12">
          <h1 className="text-3xl md:text-5xl font-bold font-author text-gray-900 dark:text-white mb-4">
            {selectedTopic.title}
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-300 max-w-3xl mx-auto mb-6">
            {selectedTopic.summary}
          </p>
          
          {/* Topic Meta */}
          <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-gray-500 dark:text-gray-400 mb-6">
            <span className="flex items-center gap-1">
              <TrendingUp className="w-4 h-4" />
              Trending Score: {selectedTopic.trending_score}
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-4 h-4" />
              {selectedTopic.engagement.views.toLocaleString()} views
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="w-4 h-4" />
              {new Date(selectedTopic.created_at).toLocaleDateString()}
            </span>
          </div>

          {/* Tags */}
          <div className="flex flex-wrap justify-center gap-2 mb-8">
            {selectedTopic.tags.map((tag) => (
              <Badge key={tag} variant="outline" className="bg-white dark:bg-gray-800">
                {tag}
              </Badge>
            ))}
          </div>

          {/* Quick Actions */}
          <div className="flex items-center justify-center gap-4 mb-8">
            <Button
              variant={userInteractions[selectedTopic.id]?.voted === "up" ? "default" : "outline"}
              onClick={() => handleVote(selectedTopic.id, "up")}
              className="gap-2"
            >
              <ThumbsUp className="w-4 h-4" />
              {selectedTopic.engagement.upvotes + (userInteractions[selectedTopic.id]?.voted === "up" ? 1 : 0)}
            </Button>
            <Button
              variant={userInteractions[selectedTopic.id]?.voted === "down" ? "default" : "outline"}
              onClick={() => handleVote(selectedTopic.id, "down")}
              className="gap-2"
            >
              <ThumbsDown className="w-4 h-4" />
              {selectedTopic.engagement.downvotes + (userInteractions[selectedTopic.id]?.voted === "down" ? 1 : 0)}
            </Button>
          </div>
        </div>

        {/* Main Content Accordion */}
        <Accordion type="multiple" defaultValue={["summary", "speakers"]} className="space-y-4">
          
          {/* Summary Section */}
          <AccordionItem value="summary" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold text-lg">Summary & Analysis</span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="prose dark:prose-invert max-w-none">
                <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
                  {selectedTopic.description}
                </p>
                
                <h4 className="font-semibold text-gray-900 dark:text-white mb-3">Key Sources & Citations:</h4>
                <ul className="space-y-2">
                  {selectedTopic.citations.map((citation, index) => (
                    <li key={index} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                      <ExternalLink className="w-3 h-3 mt-1 flex-shrink-0" />
                      <span>{citation}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Suggested Speakers */}
          <AccordionItem value="speakers" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <Users className="w-5 h-5 text-green-600 dark:text-green-400" />
                <span className="font-semibold text-lg">Suggested Speakers</span>
                <Badge variant="secondary" className="ml-2">
                  {mockSpeakers[selectedTopic.id]?.length || 0}
                </Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {mockSpeakers[selectedTopic.id]?.map((speaker) => (
                  <Card key={speaker.id} className="bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3 mb-3">
                        <Avatar className="w-12 h-12">
                          <AvatarImage src={speaker.image_url} alt={speaker.name} />
                          <AvatarFallback>{speaker.name.split(" ").map(n => n[0]).join("")}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <h5 className="font-semibold text-gray-900 dark:text-white text-sm truncate">
                            {speaker.name}
                          </h5>
                          <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                            {speaker.title}
                          </p>
                          <div className="flex items-center gap-1 mt-1">
                            <Star className="w-3 h-3 text-yellow-500" />
                            <span className="text-xs text-gray-500">{speaker.relevance_score}% match</span>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2 mb-2">
                        {speaker.bio}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {speaker.credentials.slice(0, 2).map((cred) => (
                          <Badge key={cred} variant="outline" className="text-xs">
                            {cred}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Recommended Podcasts */}
          <AccordionItem value="podcasts" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <Mic className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                <span className="font-semibold text-lg">Recommended Podcasts</span>
                <Badge variant="secondary" className="ml-2">
                  {mockPodcasts[selectedTopic.id]?.length || 0}
                </Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {mockPodcasts[selectedTopic.id]?.map((podcast) => (
                  <Card key={podcast.id} className="bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600">
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg flex items-center justify-center">
                          <Mic className="w-6 h-6 text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h5 className="font-semibold text-gray-900 dark:text-white text-sm truncate">
                            {podcast.name}
                          </h5>
                          <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
                            by {podcast.host}
                          </p>
                          <div className="flex items-center gap-1 mt-1">
                            <Star className="w-3 h-3 text-yellow-500" />
                            <span className="text-xs text-gray-500">{podcast.relevance_score}% match</span>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2 mb-2">
                        {podcast.description}
                      </p>
                      <div className="flex items-center justify-between">
                        <Badge variant="outline" className="text-xs">
                          {podcast.category}
                        </Badge>
                        <span className="text-xs text-gray-500">
                          {podcast.episode_count} episodes
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Related Petitions */}
          <AccordionItem value="petitions" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                <span className="font-semibold text-lg">Related Petitions</span>
                <Badge variant="secondary" className="ml-2">
                  {mockPetitions[selectedTopic.id]?.length || 0}
                </Badge>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="space-y-4">
                {mockPetitions[selectedTopic.id]?.map((petition) => (
                  <Card key={petition.id} className="bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between mb-2">
                        <h5 className="font-semibold text-gray-900 dark:text-white text-sm">
                          {petition.title}
                        </h5>
                        <Badge variant="outline" className="text-xs">
                          {petition.signatures.toLocaleString()} signatures
                        </Badge>
                      </div>
                      <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                        {petition.summary}
                      </p>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">
                          Created {new Date(petition.created_at).toLocaleDateString()}
                        </span>
                        <Button size="sm" variant="outline" className="text-xs h-7">
                          View Petition
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* Global Discussion Map */}
          <AccordionItem value="map" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold text-lg">Global Discussion Map</span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-8 min-h-[300px] flex items-center justify-center">
                <div className="text-center">
                  <Globe className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                  <h4 className="font-semibold text-gray-700 dark:text-gray-300 mb-2">Interactive World Map</h4>
                  <p className="text-gray-500 dark:text-gray-400 text-sm">
                    Map visualization would show discussion hotspots globally
                  </p>
                  <div className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                    {mockGeographicData.map((location) => (
                      <div key={`${location.country}-${location.city}`} className="flex items-center gap-2 bg-white dark:bg-gray-600 rounded p-2">
                        <MapPin className="w-3 h-3 text-blue-500" />
                        <div>
                          <div className="font-medium text-gray-700 dark:text-gray-300">{location.city}</div>
                          <div className="text-gray-500">{location.discussion_count} discussions</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          {/* User Interactions */}
          <AccordionItem value="interact" className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <AccordionTrigger className="px-6 py-4 hover:no-underline">
              <div className="flex items-center gap-3">
                <MessageSquare className="w-5 h-5 text-green-600 dark:text-green-400" />
                <span className="font-semibold text-lg">Join the Conversation</span>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-6 pb-6">
              <div className="space-y-6">
                {/* Ask a Question */}
                <div>
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-3">Ask a Question</h4>
                  <div className="flex gap-3">
                    <Textarea 
                      placeholder="What would you like to know about this topic?"
                      className="flex-1"
                      value={userInteractions[selectedTopic.id]?.question || ""}
                      onChange={(e) => handleQuestionSubmit(selectedTopic.id, e.target.value)}
                    />
                    <Button className="self-start">Submit</Button>
                  </div>
                </div>

                <Separator />

                {/* Suggest Speaker */}
                <div>
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-3">Suggest a Speaker</h4>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input placeholder="Speaker name" />
                    <Input placeholder="Their expertise/credentials" />
                  </div>
                  <Button className="mt-3" variant="outline">Submit Suggestion</Button>
                </div>

                <Separator />

                {/* Suggest Podcast */}
                <div>
                  <h4 className="font-semibold text-gray-900 dark:text-white mb-3">Suggest a Podcast</h4>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input placeholder="Podcast name" />
                    <Input placeholder="Why it's relevant" />
                  </div>
                  <Button className="mt-3" variant="outline">Submit Suggestion</Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  );
}
