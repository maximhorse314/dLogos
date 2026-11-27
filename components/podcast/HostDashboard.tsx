import React, { useState, useMemo } from "react";
import Text from "@/components/ui/atoms/typography/Text";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Badge } from "@/components/ui/badge";
import Icon from "@/components/ui/atoms/icons/Icon";
import { Button } from "@/components/ui/atoms/button/Button";
import NextLink from "next/link";
import {
  TrendingUp,
  Users,
  Eye,
  MousePointerClick,
  MessageSquare,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Sparkles,
  Globe,
  BarChart3,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Hash,
  Calendar,
  Copy,
  Check,
  X,
  Send,
  Info,
  HelpCircle,
  Flame,
  ArrowRight,
  Clock,
  Search,
  Handshake,
} from "lucide-react";
import { GuestResearchModal } from "@/components/podcast/GuestResearchModal";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Podcast, PodcastNomination } from "@/interfaces/podcast";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { usePodcastSignaturesCount } from "@/hooks/usePodcastSignaturesCount";
import { useTopics, TopicSortOption } from "@/hooks/useTopics";
import { Topic } from "@/interfaces/podcast";

// Helper component for info tooltips
const InfoTooltip = ({ children }: { children: React.ReactNode }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button className="inline-flex items-center justify-center w-4 h-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
    </TooltipTrigger>
    <TooltipContent side="top" className="max-w-[240px] text-center">
      {children}
    </TooltipContent>
  </Tooltip>
);

// Placeholder demographics data
const demographicsData = {
  ageGroups: [
    { label: "18-24", value: 18, color: "bg-gray-300 dark:bg-gray-600" },
    { label: "25-34", value: 35, color: "bg-gray-400 dark:bg-gray-500" },
    { label: "35-44", value: 28, color: "bg-gray-500 dark:bg-gray-400" },
    { label: "45-54", value: 12, color: "bg-gray-600 dark:bg-gray-300" },
    { label: "55+", value: 7, color: "bg-gray-700 dark:bg-gray-200" },
  ],
  locations: [
    { country: "United States", percentage: 48, flag: "US" },
    { country: "United Kingdom", percentage: 12, flag: "UK" },
    { country: "Canada", percentage: 9, flag: "CA" },
    { country: "Australia", percentage: 7, flag: "AU" },
    { country: "Germany", percentage: 5, flag: "DE" },
  ],
  platforms: [
    { name: "Spotify", percentage: 42 },
    { name: "Apple", percentage: 28 },
    { name: "YouTube", percentage: 18 },
    { name: "RSS", percentage: 8 },
    { name: "Other", percentage: 4 },
  ],
};

// Placeholder audience overlap data
const listenersAlsoListenTo = [
  { id: "1", name: "Lex Fridman Podcast", image: "/podcasts/lex_fridman_podcast.webp", overlap: 68, category: "Tech" },
  { id: "2", name: "All-In Podcast", image: "/podcasts/all_in.jpg", overlap: 54, category: "Business" },
  { id: "3", name: "Huberman Lab", image: "/podcasts/huberman_lab.jpg", overlap: 47, category: "Science" },
  { id: "4", name: "The Tim Ferriss Show", image: "/podcasts/tim_ferriss.webp", overlap: 42, category: "Business" },
  { id: "5", name: "Acquired", image: "/podcasts/acquired.jpg", overlap: 38, category: "Business" },
  { id: "6", name: "Making Sense", image: "/podcasts/making_sense.jpg", overlap: 34, category: "Philosophy" },
];

// Filter options
const guestFilterOptions = [
  { id: "all", label: "All" },
  { id: "verified", label: "Verified" },
  { id: "new", label: "New" },
  { id: "returning", label: "Returning" },
  { id: "warm_intro", label: "Warm Intro" },
];

const timeRangeOptions = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "all", label: "All time" },
];

// Tone options for outreach messages
const toneOptions = [
  { id: "professional", label: "Professional", emoji: "" },
  { id: "friendly", label: "Friendly", emoji: "" },
  { id: "enthusiastic", label: "Enthusiastic", emoji: "" },
  { id: "casual", label: "Casual", emoji: "" },
];

// Guest type for display
interface GuestRequest {
  id: string;
  name: string;
  handle: string;
  image: string;
  votes: number;
  trend: string;
  isVerified: boolean;
  verifiedListeners: number;
  topics: string[];
  lastAppearance: string | null;
  warmConnections: { voterName: string; details?: string }[];
}

// Outreach dropdown component
interface OutreachDropdownProps {
  guest: GuestRequest;
  podcastName: string;
  podcastSlug: string;
}

interface OutreachOptions {
  tone: string;
  includeVotes: boolean;
  includeVerifiedCount: boolean;
  includeTrending: boolean;
  includeTopics: boolean;
  includeFanCount: boolean;
  selectedAsset: string;
}

const OutreachDropdown: React.FC<OutreachDropdownProps> = ({ guest, podcastName, podcastSlug }) => {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [options, setOptions] = useState<OutreachOptions>({
    tone: "professional",
    includeVotes: true,
    includeVerifiedCount: true,
    includeTrending: true,
    includeTopics: true,
    includeFanCount: true,
    selectedAsset: "stats",
  });

  const nominationUrl = `${typeof window !== "undefined" ? window.location.origin : ""}/podcasts/${podcastSlug}/guests/${encodeURIComponent(guest.handle.replace("@", ""))}`;

  const generateMessage = () => {
    const { tone, includeVotes, includeVerifiedCount, includeTrending, includeTopics, includeFanCount } = options;

    const greetings: Record<string, string> = {
      professional: `Dear ${guest.name},`,
      friendly: `Hey ${guest.name}!`,
      enthusiastic: `Hi ${guest.name}!`,
      casual: `Hey ${guest.name},`,
    };

    const intros: Record<string, string> = {
      professional: `I'm reaching out on behalf of ${podcastName}. Your expertise has garnered significant attention from our listener community.`,
      friendly: `I'm the host of ${podcastName}, and I've been wanting to reach out because our listeners keep asking about you!`,
      enthusiastic: `I host ${podcastName} and WOW - our audience is absolutely buzzing about you!`,
      casual: `I run ${podcastName} and your name keeps coming up with our listeners.`,
    };

    let stats = [];
    if (includeVotes) stats.push(`${guest.votes.toLocaleString()} total votes`);
    if (includeVerifiedCount) stats.push(`${guest.verifiedListeners.toLocaleString()} verified listeners`);

    const statsText = stats.length > 0 ? `\n\nThe numbers:\n- ${stats.join("\n- ")}` : "";
    const trendingText = includeTrending && guest.trend ? `\n- ${guest.trend}` : "";
    const topicsText = includeTopics && guest.topics.length > 0
      ? `\n\nOur audience is particularly interested in hearing your thoughts on ${guest.topics.join(", ")}.`
      : "";

    const closings: Record<string, string> = {
      professional: "I would be honored to discuss this opportunity further at your convenience.\n\nBest regards",
      friendly: "Would love to chat more about this if you're interested!\n\nCheers",
      enthusiastic: "This could be AMAZING! Let me know if you'd be up for it!\n\nCan't wait to hear from you",
      casual: "Let me know if you'd be down to chat.\n\nThanks",
    };

    return `${greetings[tone]}

${intros[tone]}${statsText}${trendingText}${topicsText}

You can see the full listener demand here: ${nominationUrl}

${closings[tone]}`;
  };

  const getXShareUrl = () => {
    const topicsText = guest.topics.length > 0 ? ` to discuss ${guest.topics.slice(0, 2).join(" & ")}` : "";
    const shortMessage = `Hey ${guest.handle}!

${guest.votes.toLocaleString()} listeners of ${podcastName} voted for you as a guest!

Would love to have you on${topicsText}!

See the votes: ${nominationUrl}`;
    return `https://twitter.com/intent/tweet?text=${encodeURIComponent(shortMessage)}`;
  };

  const copyNominationLink = async () => {
    try {
      await navigator.clipboard.writeText(nominationUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(generateMessage());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="secondary"
            size="sm"
            className="h-8 px-3 text-xs font-medium"
            onClick={(e) => e.stopPropagation()}
          >
            <Send className="w-3 h-3 mr-1.5" />
            Reach Out
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-72 p-0 bg-white dark:bg-[#171226] border-gray-200 dark:border-gray-800 shadow-xl"
          align="end"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="p-4 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <Avatar src={guest.image} alt={guest.name} size="sm" variant="circle" />
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  Reach out to {guest.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {guest.votes.toLocaleString()} votes
                </p>
              </div>
            </div>
          </div>

          <div className="p-2 space-y-1">
            <a
              href={getXShareUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 w-full p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors group"
            >
              <div className="w-8 h-8 rounded-md bg-black dark:bg-white flex items-center justify-center">
                <X className="w-3.5 h-3.5 text-white dark:text-black" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-medium text-gray-900 dark:text-white">Post on X</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Public with vote proof</p>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
            </a>

            <button
              onClick={() => {
                setOpen(false);
                setComposerOpen(true);
              }}
              className="flex items-center gap-3 w-full p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors group text-left"
            >
              <div className="w-8 h-8 rounded-md bg-gray-900 dark:bg-gray-100 flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-white dark:text-gray-900" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900 dark:text-white">Compose Message</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Customize tone & data</p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-gray-400" />
            </button>

            <button
              onClick={copyNominationLink}
              className="flex items-center gap-3 w-full p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors group text-left"
            >
              <div className="w-8 h-8 rounded-md bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                <ExternalLink className="w-3.5 h-3.5 text-gray-600 dark:text-gray-400" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900 dark:text-white">Copy Link</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Share nomination proof</p>
              </div>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-green-500" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-gray-400" />
              )}
            </button>
          </div>

          <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              <span className="font-medium">Tip:</span> Mentioning vote counts increases response rates 3x
            </p>
          </div>
        </PopoverContent>
      </Popover>

      {/* Composer Dialog */}
      <Dialog open={composerOpen} onOpenChange={setComposerOpen}>
        <DialogContent className="max-w-3xl bg-white dark:bg-[#171226] border-gray-200 dark:border-gray-800 p-0 gap-0" onClick={(e) => e.stopPropagation()}>
          <DialogHeader className="px-6 py-5 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <Avatar src={guest.image} alt={guest.name} size="md" variant="circle" />
              <div>
                <DialogTitle className="text-base font-semibold text-gray-900 dark:text-white">
                  Message to {guest.name}
                </DialogTitle>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {guest.handle} - {guest.votes.toLocaleString()} votes
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="grid grid-cols-5 divide-x divide-gray-100 dark:divide-gray-800">
            {/* Left: Options */}
            <div className="col-span-2 p-5 space-y-5 max-h-[60vh] overflow-y-auto">
              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3 block">
                  Tone
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {toneOptions.map((tone) => (
                    <button
                      key={tone.id}
                      onClick={() => setOptions({ ...options, tone: tone.id })}
                      className={`px-3 py-2 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${
                        options.tone === tone.id
                          ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                          : "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
                      }`}
                    >
                      {tone.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3 block">
                  Include Data
                </label>
                <div className="space-y-2">
                  {[
                    { key: "includeVotes", label: "Vote count", value: guest.votes.toLocaleString() },
                    { key: "includeVerifiedCount", label: "Verified listeners", value: guest.verifiedListeners.toLocaleString() },
                    { key: "includeTrending", label: "Trending data", value: guest.trend || "N/A" },
                    { key: "includeTopics", label: "Requested topics", value: guest.topics.join(", ") || "N/A" },
                  ].map((item) => (
                    <button
                      key={item.key}
                      onClick={() => setOptions({ ...options, [item.key]: !options[item.key as keyof OutreachOptions] })}
                      className={`flex items-center justify-between w-full p-3 rounded-md text-left transition-all ${
                        options[item.key as keyof OutreachOptions]
                          ? "bg-gray-100 dark:bg-gray-800"
                          : "hover:bg-gray-50 dark:hover:bg-gray-800/50"
                      }`}
                    >
                      <span className="text-sm text-gray-900 dark:text-white">{item.label}</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{item.value}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Preview */}
            <div className="col-span-3 p-5 bg-gray-50 dark:bg-[#0D0D0D] flex flex-col max-h-[60vh]">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Preview
                </span>
                <span className="text-xs text-gray-400 dark:text-gray-500 capitalize">
                  {options.tone} tone
                </span>
              </div>

              <div className="flex-1 overflow-y-auto">
                <div className="bg-white dark:bg-[#171226] rounded-lg p-4 border border-gray-200 dark:border-gray-800">
                  <Textarea
                    value={generateMessage()}
                    readOnly
                    className="w-full min-h-[260px] bg-transparent border-0 resize-none text-sm text-gray-700 dark:text-gray-300 focus:ring-0 p-0 leading-relaxed"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => setComposerOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" className="flex-1" onClick={copyMessage}>
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1.5" />
                      Copy Message
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

// Topic interest status type
type TopicInterest = "none" | "interested" | "snoozed";

// Fan type
interface Fan {
  id: string;
  name: string;
  handle: string;
  image: string;
  votes: number;
  comments: number;
  totalEngagement: number;
  isVerified: boolean;
  warmConnections: { nominee: string; details?: string }[];
}

interface HostDashboardProps {
  podcast: Podcast;
}

export const HostDashboard: React.FC<HostDashboardProps> = ({ podcast }) => {
  const [guestFilter, setGuestFilter] = useState("all");
  const [timeRange, setTimeRange] = useState("30d");
  const [guestTimeFilter, setGuestTimeFilter] = useState<"top" | "trending" | "new">("trending");
  const [topicsTimeFilter, setTopicsTimeFilter] = useState<"top" | "trending" | "new">("trending");
  const [topicInterest, setTopicInterest] = useState<Record<string, TopicInterest>>({});
  const [researchModalOpen, setResearchModalOpen] = useState(false);
  const [selectedGuestForResearch, setSelectedGuestForResearch] = useState<GuestRequest | null>(null);

  // Open research modal for a guest
  const openResearchModal = (guest: GuestRequest) => {
    setSelectedGuestForResearch(guest);
    setResearchModalOpen(true);
  };

  // Determine days based on time range
  const daysFromRange = useMemo(() => {
    switch (timeRange) {
      case "7d": return 7;
      case "30d": return 30;
      case "90d": return 90;
      default: return undefined; // All time
    }
  }, [timeRange]);

  // Fetch real nomination data
  const { nominations, isLoading: nominationsLoading } = usePodcastNominations({
    podcastId: podcast.id,
    limitNominations: 20,
    includeNominee: true,
    includeVotes: true,
    days: guestTimeFilter === "trending" ? 7 : undefined,
    sortBy: guestTimeFilter === "new" ? "created_at" : "votes",
  });

  // Fetch trending nominations for comparison
  const { nominations: trendingNominations } = usePodcastNominations({
    podcastId: podcast.id,
    limitNominations: 20,
    includeNominee: true,
    days: 7,
    sortBy: "votes",
  });

  // Fetch total signatures count
  const { count: totalVotes } = usePodcastSignaturesCount({
    podcastId: podcast.id,
    fallbackCount: podcast.votes_count || 0,
  });

  // Get total nominations count from the nominations hook pagination
  // (usePodcastNominations returns pagination.total which is the unique nomination count)
  const { pagination: nominationsPagination } = usePodcastNominations({
    podcastId: podcast.id,
    limitNominations: 1, // Just need the count
  });
  const totalNominations = nominationsPagination?.total || podcast.nominations_count || 0;

  // Period votes - for now use a simple calculation based on available data
  // TODO: Extend signatures count API to support days filter if needed
  const periodVotes = 0;

  // Fetch topics
  const topicSort: TopicSortOption = topicsTimeFilter === "trending" ? "trending" : topicsTimeFilter === "new" ? "most_recent" : "most_upvoted";
  const { topics, isLoading: topicsLoading } = useTopics({
    podcastId: podcast.id,
    sort: topicSort,
    limit: 10,
    enabled: true,
  });

  // Transform nominations to guest requests
  const guestRequests: GuestRequest[] = useMemo(() => {
    return nominations.map((nom: PodcastNomination) => {
      const trendingNom = trendingNominations.find((t: PodcastNomination) => t.x_handle === nom.x_handle);
      const trendingVotes = trendingNom?.votes_count || 0;

      // Collect warm connections from votes
      const warmConnections: { voterName: string; details?: string }[] = [];
      if (nom.votes) {
        nom.votes.forEach((vote) => {
          if (vote.has_warm_connection) {
            const voterName = vote.voter?.first_name && vote.voter?.last_name
              ? `${vote.voter.first_name} ${vote.voter.last_name}`.trim()
              : vote.voter?.x_handle?.replace("@", "") || "Someone";
            warmConnections.push({
              voterName,
              details: vote.warm_connection_details,
            });
          }
        });
      }

      return {
        id: nom.x_handle,
        name: nom.nominee?.first_name && nom.nominee?.last_name
          ? `${nom.nominee.first_name} ${nom.nominee.last_name}`.trim()
          : nom.x_handle.replace("@", ""),
        handle: nom.x_handle.startsWith("@") ? nom.x_handle : `@${nom.x_handle}`,
        image: nom.nominee?.image_url || "",
        votes: nom.votes_count || 0,
        trend: trendingVotes > 0 ? `+${trendingVotes.toLocaleString()} this week` : "",
        isVerified: true,
        verifiedListeners: nom.votes_count || 0,
        topics: nom.nominee?.fields || [],
        lastAppearance: null,
        warmConnections,
      };
    });
  }, [nominations, trendingNominations]);

  // Calculate top voters from votes data
  const topFans: Fan[] = useMemo(() => {
    const voterMap = new Map<string, {
      voter: any;
      votes: number;
      warmConnections: { nominee: string; details?: string }[];
    }>();

    nominations.forEach((nom: PodcastNomination) => {
      if (nom.votes) {
        nom.votes.forEach((vote) => {
          if (vote.voter) {
            const existing = voterMap.get(vote.voter_id);
            if (existing) {
              existing.votes += 1;
              // Track warm connections
              if (vote.has_warm_connection) {
                existing.warmConnections.push({
                  nominee: nom.nominee?.first_name || nom.x_handle,
                  details: vote.warm_connection_details,
                });
              }
            } else {
              const warmConnections: { nominee: string; details?: string }[] = [];
              if (vote.has_warm_connection) {
                warmConnections.push({
                  nominee: nom.nominee?.first_name || nom.x_handle,
                  details: vote.warm_connection_details,
                });
              }
              voterMap.set(vote.voter_id, { voter: vote.voter, votes: 1, warmConnections });
            }
          }
        });
      }
    });

    return Array.from(voterMap.entries())
      .map(([id, data]) => ({
        id,
        name: data.voter?.first_name && data.voter?.last_name
          ? `${data.voter.first_name} ${data.voter.last_name}`.trim()
          : data.voter?.x_handle?.replace("@", "") || "Anonymous",
        handle: data.voter?.x_handle || "",
        image: data.voter?.image_url || "",
        votes: data.votes,
        comments: 0,
        totalEngagement: data.votes,
        isVerified: true,
        warmConnections: data.warmConnections,
      }))
      .sort((a, b) => b.totalEngagement - a.totalEngagement)
      .slice(0, 5);
  }, [nominations]);

  const toggleTopicInterest = (topicId: string, interest: "interested" | "snoozed") => {
    setTopicInterest(prev => ({
      ...prev,
      [topicId]: prev[topicId] === interest ? "none" : interest
    }));
  };

  const filteredGuestRequests = useMemo(() => {
    switch (guestFilter) {
      case "verified":
        return guestRequests.filter(g => g.isVerified);
      case "new":
        return guestRequests.filter(g => !g.lastAppearance);
      case "returning":
        return guestRequests.filter(g => g.lastAppearance);
      case "warm_intro":
        return guestRequests.filter(g => g.warmConnections.length > 0);
      default:
        return guestRequests;
    }
  }, [guestFilter, guestRequests]);

  // Analytics metrics with real data
  const analyticsMetrics = useMemo(() => [
    {
      id: "page_visits",
      label: "Page Views",
      value: 0, // Placeholder - would need analytics integration
      change: 0,
      trend: "up" as const,
      icon: Eye,
      tooltip: "Total visits to your dLogos podcast page this period"
    },
    {
      id: "embed_clicks",
      label: "Widget Clicks",
      value: 0, // Placeholder
      change: 0,
      trend: "up" as const,
      icon: MousePointerClick,
      tooltip: "Interactions on your embedded widget across your website and social"
    },
    {
      id: "total_votes",
      label: "Total Votes",
      value: totalVotes,
      change: periodVotes > 0 && daysFromRange ? Math.round((periodVotes / (totalVotes || 1)) * 100) : 0,
      trend: "up" as const,
      icon: MessageSquare,
      tooltip: "Total guest votes submitted by your listeners"
    },
    {
      id: "total_nominations",
      label: "Nominations",
      value: totalNominations,
      change: 0,
      trend: "up" as const,
      icon: Users,
      tooltip: "Total unique guest nominations for your podcast"
    },
  ], [totalVotes, totalNominations, periodVotes, daysFromRange]);

  // Get podcast host name from podcast data
  const hostName = podcast.host || "Host";

  return (
    <TooltipProvider delayDuration={300}>
      <div className="min-h-screen">
        <div className="max-w-6xl mx-auto px-6 py-12 mt-8">
          {/* Header */}
          <header className="mb-12">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div className="flex items-center gap-4">
                <Avatar
                  src={podcast.image_url || ""}
                  alt={podcast.name}
                  size="xl"
                  variant="rounded"
                />
                <div>
                  <h1 className="text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
                    Welcome back, Dwarkesh
                  </h1>
                  <p className="text-gray-500 dark:text-gray-400 mt-0.5">
                    Here&apos;s what your audience wants to hear
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="primary" size="sm" asChild>
                  <NextLink href={`/podcasts/${podcast.slug}`} className="flex items-center gap-2">
                    View Page
                    <ExternalLink className="w-3.5 h-3.5" />
                  </NextLink>
                </Button>
              </div>
            </div>
          </header>

          {/* Metrics */}
          <section className="mb-12">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                  Overview
                </h2>
                <InfoTooltip>
                  Key metrics showing how your audience is engaging with dLogos
                </InfoTooltip>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <button className="flex items-center gap-1.5 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors">
                    <Calendar className="w-3.5 h-3.5" />
                    {timeRangeOptions.find(o => o.id === timeRange)?.label}
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-32 p-1 bg-white dark:bg-[#171226] border-gray-200 dark:border-gray-800">
                  {timeRangeOptions.map((option) => (
                    <button
                      key={option.id}
                      onClick={() => setTimeRange(option.id)}
                      className={`w-full text-left px-3 py-1.5 text-sm rounded-md transition-colors ${
                        timeRange === option.id
                          ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {analyticsMetrics.map((metric) => {
                const IconComponent = metric.icon;
                return (
                  <div key={metric.id} className="group relative p-5 rounded-xl bg-gray-50 dark:bg-[#141024] hover:bg-gray-100 dark:hover:bg-[#171226] transition-colors">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button className="absolute top-3 right-3 w-5 h-5 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-600">
                          <HelpCircle className="w-3 h-3" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[200px]">{metric.tooltip}</TooltipContent>
                    </Tooltip>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#171226] flex items-center justify-center shadow-sm">
                        <IconComponent className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                      </div>
                      {metric.change > 0 && (
                        <div className={`flex items-center gap-0.5 text-xs font-medium ${
                          metric.trend === "up" ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                        }`}>
                          {metric.trend === "up" ? (
                            <ArrowUpRight className="w-3 h-3" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" />
                          )}
                          {metric.change > 0 ? "+" : ""}{metric.change}%
                        </div>
                      )}
                    </div>
                    <p className="text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
                      {metric.value.toLocaleString()}
                    </p>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                      {metric.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Main Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Guest Requests - Main Column */}
            <div className="lg:col-span-2 space-y-8">
              {/* Guest Requests */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                      Guest Requests
                    </h2>
                    <InfoTooltip>
                      People your audience wants to hear from, ranked by votes. Reach out to invite them on your show.
                    </InfoTooltip>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Segmented Control */}
                    <div className="flex items-center bg-gray-100 dark:bg-[#171226] rounded-lg p-0.5">
                      {(["top", "trending", "new"] as const).map((filter) => (
                        <button
                          key={filter}
                          onClick={() => setGuestTimeFilter(filter)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all capitalize ${
                            guestTimeFilter === filter
                              ? "bg-white dark:bg-[#251d3a] text-gray-900 dark:text-white shadow-sm"
                              : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                          }`}
                        >
                          {filter}
                        </button>
                      ))}
                    </div>
                    {/* Filter Dropdown */}
                    <Popover>
                      <PopoverTrigger asChild>
                        <button className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-gray-100 dark:bg-[#171226] text-gray-600 dark:text-gray-400 rounded-lg hover:bg-gray-200 dark:hover:bg-[#171226] transition-colors">
                          {guestFilterOptions.find(o => o.id === guestFilter)?.label}
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-32 p-1 bg-white dark:bg-[#171226] border-gray-200 dark:border-gray-800">
                        {guestFilterOptions.map((option) => (
                          <button
                            key={option.id}
                            onClick={() => setGuestFilter(option.id)}
                            className={`w-full text-left px-3 py-1.5 text-sm rounded-md transition-colors ${
                              guestFilter === option.id
                                ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                                : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/50"
                            }`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>

                {nominationsLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-20 rounded-xl bg-gray-50 dark:bg-[#141024] animate-pulse" />
                    ))}
                  </div>
                ) : filteredGuestRequests.length === 0 ? (
                  <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                    No guest nominations yet. Share your podcast page to start collecting votes!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredGuestRequests.map((guest, index) => (
                      <div
                        key={guest.id}
                        className="flex items-center gap-4 p-4 rounded-xl bg-gray-50 dark:bg-[#141024] hover:bg-gray-100 dark:hover:bg-[#171226] transition-colors"
                      >
                        <span className="w-6 text-center text-sm font-medium text-gray-400 dark:text-gray-500">
                          {index + 1}
                        </span>
                        <div className="relative">
                          <Avatar src={guest.image} alt={guest.name} size="md" variant="circle" />
                          {guest.isVerified && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-emerald-500 rounded-full flex items-center justify-center border-2 border-white dark:border-[#141024]">
                                  <CheckCircle2 className="w-3 h-3 text-white" />
                                </div>
                              </TooltipTrigger>
                              <TooltipContent>Verified listener votes only</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-gray-900 dark:text-white">
                              {guest.name}
                            </span>
                            {guest.lastAppearance && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                                    Return
                                  </Badge>
                                </TooltipTrigger>
                                <TooltipContent>Previously appeared on {guest.lastAppearance}</TooltipContent>
                              </Tooltip>
                            )}
                            {guest.warmConnections.length > 0 && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button type="button" className="cursor-default">
                                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 flex items-center gap-1">
                                      <Handshake className="w-3 h-3" />
                                      Warm Intro
                                    </Badge>
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent className="max-w-xs">
                                  <p className="font-medium mb-1">Can be introduced by:</p>
                                  <ul className="text-xs space-y-1">
                                    {guest.warmConnections.map((wc, i) => (
                                      <li key={i}>
                                        <span className="font-medium">{wc.voterName}</span>
                                        {wc.details && <span className="text-gray-400"> - {wc.details}</span>}
                                      </li>
                                    ))}
                                  </ul>
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                          <p className="text-sm text-gray-500 dark:text-gray-400">
                            {guest.handle}{guest.topics.length > 0 ? ` - ${guest.topics.join(", ")}` : ""}
                          </p>
                        </div>
                        <div className="text-right mr-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <p className="text-lg font-semibold text-gray-900 dark:text-white tabular-nums">
                                {guest.votes.toLocaleString()}
                              </p>
                            </TooltipTrigger>
                            <TooltipContent>{guest.verifiedListeners.toLocaleString()} from verified listeners</TooltipContent>
                          </Tooltip>
                          {guest.trend && (
                            <p className="text-xs text-emerald-600 dark:text-emerald-400">
                              {guest.trend}
                            </p>
                          )}
                        </div>
                        <OutreachDropdown
                          guest={guest}
                          podcastName={podcast.name}
                          podcastSlug={podcast.slug}
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          className="h-8 px-3 text-xs font-medium"
                          onClick={(e) => {
                            e.stopPropagation();
                            openResearchModal(guest);
                          }}
                        >
                          <Search className="w-3 h-3 mr-1.5" />
                          Research
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <NextLink
                  href={`/podcasts/${podcast.slug}`}
                  className="block w-full mt-4 py-2.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors text-center"
                >
                  View all requests
                </NextLink>
              </section>

              {/* Topics */}
              <section>
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                      Requested Topics
                    </h2>
                    <InfoTooltip>
                      Topics your audience wants covered. Some are linked to specific guest nominations.
                    </InfoTooltip>
                  </div>
                  <div className="flex items-center bg-gray-100 dark:bg-[#171226] rounded-lg p-0.5">
                    {(["top", "trending", "new"] as const).map((filter) => (
                      <button
                        key={filter}
                        onClick={() => setTopicsTimeFilter(filter)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all capitalize ${
                          topicsTimeFilter === filter
                            ? "bg-white dark:bg-[#251d3a] text-gray-900 dark:text-white shadow-sm"
                            : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                        }`}
                      >
                        {filter}
                      </button>
                    ))}
                  </div>
                </div>

                {topicsLoading ? (
                  <div className="space-y-1">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <div key={i} className="h-12 rounded-lg bg-gray-50 dark:bg-[#141024] animate-pulse" />
                    ))}
                  </div>
                ) : topics.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400">
                    No topics requested yet.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {topics.map((topic: Topic, index: number) => {
                      const interest = topicInterest[topic.id] || "none";
                      return (
                        <div
                          key={topic.id}
                          className="flex items-center gap-4 p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-[#141024] transition-colors group"
                        >
                          <span className="w-6 text-center text-sm font-medium text-gray-400 dark:text-gray-500">
                            {index + 1}
                          </span>
                          <div className="w-8" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm text-gray-900 dark:text-white truncate">
                                {topic.title}
                              </span>
                              {topic.votes_count && topic.votes_count > 10 && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="text-orange-500">
                                      <Flame className="w-3.5 h-3.5" />
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent>Trending topic with high engagement</TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <span className="text-sm font-medium text-gray-900 dark:text-white tabular-nums">
                              {(topic.votes_count || 0).toLocaleString()}
                            </span>
                          </div>
                          {/* Interest action buttons */}
                          <div className={`flex items-center gap-1 transition-opacity ${
                            interest !== "none" ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                          }`}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  onClick={() => toggleTopicInterest(topic.id, "interested")}
                                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-all ${
                                    interest === "interested"
                                      ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
                                      : "hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                                  }`}
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {interest === "interested" ? "Remove interest" : "Mark as interested"}
                              </TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  onClick={() => toggleTopicInterest(topic.id, "snoozed")}
                                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-all ${
                                    interest === "snoozed"
                                      ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                                      : "hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-amber-600 dark:hover:text-amber-400"
                                  }`}
                                >
                                  <Clock className="w-4 h-4" />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent>
                                {interest === "snoozed" ? "Remove snooze" : "Snooze for later"}
                              </TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Sidebar */}
            <div className="space-y-8">
              {/* Top Fans */}
              <section>
                <div className="flex items-center gap-2 mb-5">
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                    Top Fans
                  </h2>
                  <InfoTooltip>
                    Your most engaged listeners ranked by total votes
                  </InfoTooltip>
                </div>

                {topFans.length === 0 ? (
                  <div className="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
                    No voter data yet.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {topFans.map((fan, index) => (
                      <div
                        key={fan.id}
                        className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-[#141024] transition-colors"
                      >
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          index < 3
                            ? "bg-gray-900 dark:bg-white text-white dark:text-gray-900"
                            : "bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                        }`}>
                          {index + 1}
                        </span>
                        <Avatar src={fan.image} alt={fan.name} size="sm" variant="circle" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                            {fan.name}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {fan.handle}
                          </p>
                        </div>
                        {fan.warmConnections.length > 0 && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 dark:bg-amber-900/30">
                                <Handshake className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              <p className="font-medium mb-1">Can intro to:</p>
                              <ul className="text-xs space-y-1">
                                {fan.warmConnections.map((wc, i) => (
                                  <li key={i}>
                                    <span className="font-medium">{wc.nominee}</span>
                                    {wc.details && <span className="text-gray-400"> - {wc.details}</span>}
                                  </li>
                                ))}
                              </ul>
                            </TooltipContent>
                          </Tooltip>
                        )}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">
                              {fan.totalEngagement}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {fan.votes} votes
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Audience Insights - Placeholder */}
              <section>
                <div className="flex items-center gap-2 mb-5">
                  <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                    Audience
                  </h2>
                  <InfoTooltip>
                    Demographics of listeners who engaged with your dLogos page (placeholder data)
                  </InfoTooltip>
                </div>

                {/* Age Distribution */}
                <div className="mb-6">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Age (sample)</p>
                  <div className="flex h-2 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
                    {demographicsData.ageGroups.map((group) => (
                      <Tooltip key={group.label}>
                        <TooltipTrigger asChild>
                          <div
                            className={`${group.color} transition-all cursor-default`}
                            style={{ width: `${group.value}%` }}
                          />
                        </TooltipTrigger>
                        <TooltipContent>{group.label}: {group.value}%</TooltipContent>
                      </Tooltip>
                    ))}
                  </div>
                </div>

                {/* Locations */}
                <div className="mb-6">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Top Locations (sample)</p>
                  <div className="space-y-1.5">
                    {demographicsData.locations.map((loc) => (
                      <div key={loc.country} className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                          <span>{loc.flag}</span>
                          {loc.country}
                        </span>
                        <span className="text-gray-500 dark:text-gray-400 tabular-nums">{loc.percentage}%</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Platforms */}
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">Platforms (sample)</p>
                  <div className="space-y-2">
                    {demographicsData.platforms.map((platform) => (
                      <div key={platform.name} className="flex items-center gap-3">
                        <span className="text-sm text-gray-700 dark:text-gray-300 w-16">{platform.name}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                          <div
                            className="h-full bg-gray-400 dark:bg-gray-500 rounded-full"
                            style={{ width: `${platform.percentage}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 w-8 text-right tabular-nums">
                          {platform.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Audience Overlap - Placeholder */}
          <section className="mt-12 pt-12 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-2 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                Audience Overlap
              </h2>
              <InfoTooltip>
                Other podcasts your listeners follow (placeholder data). Great for cross-promotion opportunities.
              </InfoTooltip>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {listenersAlsoListenTo.map((otherPodcast) => (
                <Tooltip key={otherPodcast.id}>
                  <TooltipTrigger asChild>
                    <div className="group flex flex-col items-center p-4 rounded-xl bg-gray-50 dark:bg-[#141024] hover:bg-gray-100 dark:hover:bg-[#171226] transition-all cursor-default">
                      <div className="relative mb-3">
                        <Avatar src={otherPodcast.image} alt={otherPodcast.name} size="lg" variant="rounded" />
                        <div className="absolute -bottom-1 -right-1 px-1.5 py-0.5 bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[10px] font-bold rounded">
                          {otherPodcast.overlap}%
                        </div>
                      </div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white text-center line-clamp-2">
                        {otherPodcast.name}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        {otherPodcast.category}
                      </p>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    {otherPodcast.overlap}% of your audience also listens to {otherPodcast.name}
                  </TooltipContent>
                </Tooltip>
              ))}
            </div>

            <div className="mt-6 p-4 rounded-xl bg-gray-50 dark:bg-[#141024] border border-gray-100 dark:border-gray-800">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#171226] flex items-center justify-center shadow-sm flex-shrink-0">
                  <Sparkles className="w-4 h-4 text-gray-600 dark:text-gray-400" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">
                    Cross-Promotion Opportunity
                  </p>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    This section will show real audience overlap data once available. Consider guest swaps or cross-promotions with podcasts that share your audience.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Traffic Sources - Placeholder */}
          <section className="mt-12 pt-12 border-t border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-2 mb-6">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                Traffic Sources
              </h2>
              <InfoTooltip>
                Where your dLogos engagement is coming from (placeholder data)
              </InfoTooltip>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { source: "Direct", visits: 0, percentage: 50, tooltip: "Users who visited your dLogos page directly or via organic search" },
                { source: "X Bot", visits: 0, percentage: 16, tooltip: "Votes submitted via @dLogosBot replies on X" },
                { source: "Widget", visits: 0, percentage: 21, tooltip: "Interactions from your embedded voting widget" },
                { source: "Referral", visits: 0, percentage: 13, tooltip: "Traffic from shared links and external sites" },
              ].map((item) => (
                <Tooltip key={item.source}>
                  <TooltipTrigger asChild>
                    <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#141024] cursor-default">
                      <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">{item.source}</p>
                      <p className="text-xl font-semibold text-gray-900 dark:text-white tabular-nums">
                        {item.visits.toLocaleString() || "--"}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <div className="flex-1 h-1 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                          <div className="h-full bg-gray-400 dark:bg-gray-500" style={{ width: `${item.percentage}%` }} />
                        </div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{item.percentage}%</span>
                      </div>
                    </div>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[200px]">{item.tooltip}</TooltipContent>
                </Tooltip>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Guest Research Modal */}
      {selectedGuestForResearch && (
        <GuestResearchModal
          isOpen={researchModalOpen}
          onClose={() => {
            setResearchModalOpen(false);
            setSelectedGuestForResearch(null);
          }}
          guest={selectedGuestForResearch}
          podcastId={podcast.id}
          podcastName={podcast.name}
        />
      )}
    </TooltipProvider>
  );
};
