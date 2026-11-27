import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Mic,
  Users,
  User,
  ArrowRight,
  ExternalLink,
  TestTubeDiagonal,
  Code,
  Loader2,
  TrendingUp,
  Brain,
  MessageSquare,
  Command,
  Sparkles,
  Vote,
  Hash,
  Podcast,
  Building2,
  Radio
} from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";

interface Prototype {
  id: string;
  title: string;
  description: string;
  route: string;
  tags: string[];
  status: "active" | "development" | "archived";
  icon: React.ReactNode;
  isExternal?: boolean;
}

const prototypes: Prototype[] = [
  {
    id: "v3-dwarkesh",
    title: "V3 Podcast Page — Dwarkesh",
    description: "Full-page prototype of the redesigned podcast page based on the Data Evaluation Matrix. Features hero with zeitgeist bio, nomination leaderboard, topics & questions, episode DNA with agree/disagree, hot clips, fan dialogues, community leaderboard, and data insight charts.",
    route: "/prototypes/v3/dwarkesh",
    tags: ["podcast-page", "v3", "redesign", "leaderboard", "episode-dna", "charts", "community"],
    status: "active",
    icon: <Mic className="h-6 w-6" />
  },
  {
    id: "signal-page",
    title: "Signal Page",
    description: "Synthesize viral X threads into actionable demand signals for podcast guest nominations. See who fans actually want, vote to amplify signal, and share insights back to X. Features guest leaderboard, real-time activity ticker, milestone progress, community questions, and full share modal.",
    route: "/prototypes/signal",
    tags: ["signal", "x-twitter", "sharing", "voting", "community", "viral-loop", "leaderboard"],
    status: "active",
    icon: <Radio className="h-6 w-6" />
  },
  {
    id: "market-network",
    title: "Market Network Vision",
    description: "Experience the future of dLogos as a comprehensive market network connecting podcasts, speakers, organizations, and topics. Features trending conversations, live nominations with voting, personalized dashboards, activity feeds, and a complete ecosystem for meaningful dialogue.",
    route: "https://dlogos-market-network.vercel.app/",
    tags: ["market-network", "vision", "ecosystem", "multi-entity", "dashboard", "organizations"],
    status: "active",
    icon: <Users className="h-6 w-6" />,
    isExternal: true
  },
  {
    id: "zeitgeist-topics",
    title: "Zeitgeist Topics",
    description: "A clean, minimal interface for topic discovery and engagement. Fans can vote on trending topics, see which podcasts are discussing them, and suggest which shows should cover specific subjects. Shape the future of podcast conversations with community-driven topic curation.",
    route: "/prototypes/zeitgeist-topics",
    tags: ["topics", "voting", "community", "engagement", "clean-ui", "minimal"],
    status: "active",
    icon: <Hash className="h-6 w-6" />
  },
  {
    id: "fan-home-dashboard",
    title: "Fan Home Dashboard",
    description: "A world-class personalized home page for fans featuring activity stats, active nominees, trending nominees with filtering, popular questions, personalized speaker and podcast recommendations, recent activity feed, and favorite categories. Experience the complete fan engagement dashboard.",
    route: "/prototypes/fan-home-dashboard",
    tags: ["dashboard", "personalization", "activity", "recommendations", "stats", "engagement"],
    status: "active",
    icon: <User className="h-6 w-6" />
  },
  {
    id: "topics",
    title: "Topics",
    description: "Daily curated trending topics that shape global conversations. Explore AI-curated summaries, suggested speakers, recommended podcasts, and interactive global discussion maps for timely dialogues.",
    route: "/prototypes/topics",
    tags: ["topics", "zeitgeist", "ai-curation", "global", "discussions"],
    status: "active",
    icon: <TrendingUp className="h-6 w-6" />
  },
  {
    id: "ai-native-episode-pages",
    title: "AI-Native Episode Pages",
    description: "Experience the future of podcast consumption with AI-enhanced episode pages featuring real-time moments, community insights, intelligent summaries, and interactive engagement features.",
    route: "https://cursor-pods.vercel.app/",
    tags: ["ai", "podcasts", "moments", "community", "analytics"],
    status: "active",
    icon: <Brain className="h-6 w-6" />,
    isExternal: true
  },
  {
    id: "dialogue-generator",
    title: "Dialogue Generator",
    description: "Generate meaningful conversations and structured dialogues for various contexts. Create engaging discussion formats, interview questions, and conversation frameworks with AI assistance.",
    route: "https://sprightly-granita-17f7a5.netlify.app/",
    tags: ["dialogue", "conversation", "ai", "generation", "structured"],
    status: "active",
    icon: <MessageSquare className="h-6 w-6" />,
    isExternal: true
  },
  {
    id: "podcast-detail",
    title: "Podcast Detail Page",
    description: "Comprehensive podcast creator dashboard with overview stats, top episodes, nominees leaderboard, audience insights, fan-submitted topics, featured fans carousel, platform integrations, and collaboration tracking. Experience the full podcast management interface.",
    route: "/prototypes/podcast-detail",
    tags: ["podcasts", "dashboard", "analytics", "creator", "fans", "leaderboard", "episodes"],
    status: "active",
    icon: <Podcast className="h-6 w-6" />
  },
  {
    id: "speaker-profile",
    title: "Speaker Profile Page",
    description: "Complete speaker profile experience featuring stats overview, real-time activity feed, top fans leaderboard, podcast nominations ranking, topic distribution analysis, and similar speaker recommendations. Explore how speakers build their presence and engage with their community.",
    route: "/prototypes/speaker-profile",
    tags: ["speakers", "profile", "analytics", "leaderboard", "fans", "nominations", "topics"],
    status: "active",
    icon: <User className="h-6 w-6" />
  },
  {
    id: "dialogue-shaper",
    title: "Dialogue Shaper",
    description: "Experience the complete journey of shaping a dialogue: vote for your dream guest-podcast pairing, ask compelling questions, pledge support, and champion the conversation. A 4-step interactive flow demonstrating the future of crowdsourced podcast episodes.",
    route: "/prototypes/dialogue-shaper",
    tags: ["voting", "pledging", "questions", "sharing", "multi-step", "interactive"],
    status: "active",
    icon: <MessageSquare className="h-6 w-6" />
  },
  {
    id: "organizations",
    title: "Organizations",
    description: "Discover and support organizations making a difference. Browse by category, explore active campaigns, track impact metrics, and follow causes you care about. Experience a clean, minimal interface for organizational discovery and engagement.",
    route: "/prototypes/organizations",
    tags: ["organizations", "impact", "campaigns", "discovery", "minimal", "clean-ui"],
    status: "active",
    icon: <Building2 className="h-6 w-6" />
  }
];

const statusColors = {
  active: "bg-green-100 text-green-800 border-green-200",
  development: "bg-yellow-100 text-yellow-800 border-yellow-200",
  archived: "bg-gray-100 text-gray-800 border-gray-200"
};

export default function PrototypesIndex() {
  const flagValue = useFeatureFlagEnabled("prototype-features");

  // Only apply feature flag in production
  const [isProduction, setIsProduction] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);
  const prototypesFeaturesEnabled = isProduction ? flagValue : true;

  // Show loading state while checking feature flag (only in production)
  if (isProduction && flagValue === undefined) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
      </div>
    );
  }

  // If features are disabled in production, show nothing (redirect will happen)
  if (isProduction && flagValue === false) {
    return null;
  }

  return (
    <>
      {/* Banner - full width of viewport accounting for sidebar */}
      <div className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 pt-10 pb-4 mb-6 w-full">
        <div className="px-8 max-w-6xl mx-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center">
                <TestTubeDiagonal className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-900 dark:text-white">
                  dLogos Prototypes
                </h1>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  Experimental features and upcoming functionality
                </p>
              </div>
            </div>
            <Badge variant="outline" className="bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-600">
              🧪 Prototype
            </Badge>
          </div>
        </div>
      </div>

      <div className="px-8 max-w-6xl mx-auto pb-8">
        {/* Prototypes Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {prototypes.map((prototype) => (
            <Card
              key={prototype.id}
              className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:shadow-lg transition-shadow duration-200"
            >
              <CardHeader className="pb-4">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0 text-white">
                    {prototype.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <CardTitle className="text-lg font-semibold text-gray-900 dark:text-white">
                        {prototype.title}
                      </CardTitle>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-xs ${statusColors[prototype.status]}`}
                    >
                      {prototype.status}
                    </Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-0">
                <CardDescription className="text-gray-600 dark:text-gray-300 mb-4 leading-relaxed text-sm">
                  {prototype.description}
                </CardDescription>

                {/* Tags */}
                <div className="flex flex-wrap gap-2 mb-4">
                  {prototype.tags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="outline"
                      className="text-xs"
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>

                {/* Action Buttons */}
                <div className="flex gap-3">
                  {prototype.isExternal ? (
                    <a
                      href={prototype.route}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1"
                    >
                      <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white" size="sm">
                        <span>Try Prototype</span>
                        <ExternalLink className="h-4 w-4 ml-2" />
                      </Button>
                    </a>
                  ) : (
                    <Link href={prototype.route} className="flex-1">
                      <Button className="w-full bg-blue-600 hover:bg-blue-700 text-white" size="sm">
                        <span>Try Prototype</span>
                        <ArrowRight className="h-4 w-4 ml-2" />
                      </Button>
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Empty State for Future Prototypes */}
        {prototypes.length === 0 && (
          <Card className="border-2 border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 mt-6">
            <CardContent className="p-12 text-center">
              <TestTubeDiagonal className="h-12 w-12 text-gray-400 dark:text-gray-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                More Prototypes Coming Soon
              </h3>
              <p className="text-gray-600 dark:text-gray-400 max-w-md mx-auto">
                We&apos;re constantly working on new experimental features.
                Check back regularly to see what&apos;s in development.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Footer Note */}
        <div className="mt-12">
          <Card className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
            <CardContent className="p-6">
              <div className="flex items-center justify-center gap-2 mb-2">
                <TestTubeDiagonal className="h-5 w-5 text-amber-600 dark:text-amber-500" />
                <span className="font-semibold text-amber-800 dark:text-amber-300">Experimental Features</span>
              </div>
              <p className="text-amber-700 dark:text-amber-400 text-sm max-w-2xl mx-auto text-center">
                These prototypes are experimental and may contain bugs or incomplete features.
                Your feedback helps us improve before full release. Please report any issues
                or suggestions through our feedback channels.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
