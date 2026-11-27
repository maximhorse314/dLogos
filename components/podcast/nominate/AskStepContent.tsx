import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import {
  Loader2,
  ArrowUp,
  MessageCircle,
  ChevronDown,
  Check,
  HelpCircle,
  Lightbulb,
} from "lucide-react";
import { cn, getAvatarImageUrl } from "@/utils/utils";
import type { UserIdentity } from "@/interfaces/petition";
import type { Topic } from "@/interfaces/podcast";
import { useTopicComments, TopicSortOption } from "@/hooks/useTopics";
import { useAutoSeedMissingInfo } from "@/hooks/useAutoSeedMissingInfo";
import { toast } from "@/components/ui/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { AtomicTopics } from "@/components/AtomicTopics";

// ============================================
// HELPER FUNCTIONS (duplicated from parent - small helpers)
// ============================================
function getCreatorDisplayName(creator?: UserIdentity | null): string {
  if (!creator) return "Anonymous";
  if (creator.first_name || creator.last_name) {
    return [creator.first_name, creator.last_name].filter(Boolean).join(" ");
  }
  if (creator.x_handle) return creator.x_handle;
  if (creator.username) return creator.username;
  return "Anonymous";
}

function getVoterDisplayInfo(voters?: Array<UserIdentity & { id?: string }>): Array<{ id: string; name: string; image_url: string }> {
  if (!voters) return [];
  return voters.map((v, idx) => ({
    id: (v as any).id || `voter-${idx}`,
    name: getCreatorDisplayName(v),
    image_url: v.image_url || "",
  }));
}

function formatTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "1 day ago";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffWeeks === 1) return "1 week ago";
  return `${diffWeeks} weeks ago`;
}

// ============================================
// SEEDING LOADING PHRASES
// ============================================
const SEEDING_PHRASES = [
  "Consulting the Zeitgeist DJ...",
  "Asking the internet what's spicy right now...",
  "Brewing conversation starters...",
  "Scanning headlines for hot takes...",
  "Finding questions nobody's brave enough to ask...",
  "Summoning the discourse...",
  "Generating takes hotter than your coffee...",
  "Reading the room (and the internet)...",
  "Cooking up something worth discussing...",
  "Doing the research so you don't have to...",
];

function SeedingPhrase() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setIndex(i => (i + 1) % SEEDING_PHRASES.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);
  return (
    <Text variant="bodyXS" className="text-gray-400 dark:text-gray-500 font-medium transition-opacity">
      {SEEDING_PHRASES[index]}
    </Text>
  );
}

// ============================================
// TYPES
// ============================================
interface TopicData {
  id: string;
  title: string;
  description?: string;
  type: string;
  votes_count?: number;
  comments_count?: number;
  has_voted?: boolean;
  created_at: string;
  creator?: UserIdentity | null;
  voters?: Array<UserIdentity & { id?: string }>;
  source?: string;
}

interface AskStepContentProps {
  statementsData: TopicData[];
  questionsData: TopicData[];
  isLoadingStatements: boolean;
  isLoadingQuestions: boolean;
  isVoting: boolean;
  topicSortBy: TopicSortOption;
  questionSortBy: TopicSortOption;
  onTopicSortChange: (sort: TopicSortOption) => void;
  onQuestionSortChange: (sort: TopicSortOption) => void;
  onUpvote: (type: "topic" | "question", id: string) => void;
  createTopic: (params: any) => Promise<any>;
  createQuestion: (params: any) => Promise<any>;
  podcastId?: string;
  podcastSlug?: string;
  podcastName?: string;
  speakerXHandle?: string;
  /** Canonical speaker identity; the only one an X-less speaker has. */
  speakerProfileId?: string;
  guestName?: string;
  onTopicSubmitted: (id: string) => void;
  onQuestionSubmitted: (id: string) => void;
  onTopicEngagement?: () => void;
  onContinueToRally: () => void;
  userInfo: { id?: string; image_url?: string; first_name?: string } | null;
  userSignedIn: boolean;
  onAuthRequired: () => void;
}

export function AskStepContent({
  statementsData,
  questionsData,
  isLoadingStatements,
  isLoadingQuestions,
  isVoting,
  topicSortBy,
  questionSortBy,
  onTopicSortChange,
  onQuestionSortChange,
  onUpvote,
  createTopic,
  createQuestion,
  podcastId,
  podcastSlug,
  podcastName,
  speakerXHandle,
  speakerProfileId,
  guestName,
  onTopicSubmitted,
  onQuestionSubmitted,
  onTopicEngagement,
  onContinueToRally,
  userInfo,
  userSignedIn,
  onAuthRequired,
}: AskStepContentProps) {
  // ============================================
  // LOCAL STATE
  // ============================================
  const [askTab, setAskTab] = useState<"all" | "topics" | "questions">("all");
  const [expandedTopicId, setExpandedTopicId] = useState<string | null>(null);
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [activeCommentInput, setActiveCommentInput] = useState<{ type: "topic" | "question"; id: string } | null>(null);
  const [commentText, setCommentText] = useState("");
  const commentInputRef = useRef<HTMLTextAreaElement>(null);

  // AtomicTopics modal state (replaces old custom dialogs)
  const [showSuggestModal, setShowSuggestModal] = useState(false);

  // Seed AI topics into DB on mount. The hook short-circuits when AI topics
  // already exist for this (podcast, speaker), uses a ref so React strict mode
  // and re-renders never double-fire, and retries with exponential backoff on
  // failure. The API itself dedupes concurrent requests across visitors.
  const existingTopicsForSeed = useMemo(
    () => [...statementsData, ...questionsData],
    [statementsData, questionsData]
  );
  const { isSeeding } = useAutoSeedMissingInfo({
    podcastId,
    speakerXHandle,
    podcastName,
    guestName,
    existingTopics: existingTopicsForSeed,
    isLoadingExisting: isLoadingStatements || isLoadingQuestions,
    onResolved: ({ seeded }) => {
      if (seeded) onTopicEngagement?.();
    },
  });
  // Keep skeleton visible for a short tail after the request resolves so the
  // SWR refetch (triggered by onTopicEngagement → mutate) can populate the
  // newly seeded topics before we drop the placeholder.
  const [isSeedingAi, setIsSeedingAi] = useState(false);
  useEffect(() => {
    if (isSeeding) {
      setIsSeedingAi(true);
      return;
    }
    const t = setTimeout(() => setIsSeedingAi(false), 1500);
    return () => clearTimeout(t);
  }, [isSeeding]);

  // ============================================
  // TOPIC COMMENTS HOOKS (owned by this component)
  // ============================================
  const {
    comments: expandedTopicComments,
    createComment: createTopicComment,
  } = useTopicComments({
    topicId: expandedTopicId || "",
    enabled: !!expandedTopicId,
  });

  const {
    comments: expandedQuestionComments,
    createComment: createQuestionComment,
  } = useTopicComments({
    topicId: expandedQuestionId || "",
    enabled: !!expandedQuestionId,
  });

  // ============================================
  // HANDLERS
  // ============================================
  const handleOpenCommentInput = useCallback((type: "topic" | "question", id: string) => {
    setActiveCommentInput({ type, id });
    setCommentText("");
  }, []);

  const handleSubmitComment = useCallback(async () => {
    if (!commentText.trim() || !activeCommentInput) return;
    const createCommentFn = activeCommentInput.type === "topic" ? createTopicComment : createQuestionComment;
    const newComment = await createCommentFn(commentText.trim());
    if (newComment) {
      setCommentText("");
      setActiveCommentInput(null);
      toast({ title: "Comment added!", description: "Your comment has been posted." });
    }
  }, [commentText, activeCommentInput, createTopicComment, createQuestionComment]);

  const handleCancelComment = useCallback(() => {
    setActiveCommentInput(null);
    setCommentText("");
  }, []);

  // Auto-focus comment input
  useEffect(() => {
    if (activeCommentInput) {
      const timer = setTimeout(() => { commentInputRef.current?.focus(); }, 50);
      return () => clearTimeout(timer);
    }
  }, [activeCommentInput]);

  const handleTopicEngagement = useCallback((topic: Topic, type: "topic" | "question", action: "create" | "upvote") => {
    if (action === "create") {
      if (type === "topic") onTopicSubmitted(topic.id);
      else onQuestionSubmitted(topic.id);
    }
    onTopicEngagement?.();
  }, [onTopicSubmitted, onQuestionSubmitted, onTopicEngagement]);

  // ============================================
  // RENDER
  // ============================================
  return (
    <>
      {/* Tabs: All / Topics / Questions */}
      <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800">
        <div className="flex gap-6">
          {([
            { key: "all" as const, label: "All", icon: null, count: statementsData.length + questionsData.length },
            { key: "topics" as const, label: "Topics", icon: <Lightbulb className="w-4 h-4" />, count: statementsData.length },
            { key: "questions" as const, label: "Questions", icon: <HelpCircle className="w-4 h-4" />, count: questionsData.length },
          ]).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setAskTab(tab.key)}
              className={cn(
                "flex items-center gap-1.5 pb-3 text-sm font-medium transition-colors border-b-2 -mb-px",
                askTab === tab.key
                  ? "border-gray-900 dark:border-white text-gray-900 dark:text-white"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
              )}
            >
              {tab.icon}
              {tab.label}
              <span className={cn(
                "text-xs",
                askTab === tab.key ? "text-gray-600 dark:text-gray-300" : "text-gray-400 dark:text-gray-500"
              )}>
                ({tab.count})
              </span>
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center gap-1 px-2 py-1 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
              {topicSortBy === "most_upvoted" ? "Top" : topicSortBy === "trending" ? "Trending" : "Recent"}
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuItem onClick={() => { onTopicSortChange("most_upvoted"); onQuestionSortChange("most_upvoted"); }}>
              Top
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => { onTopicSortChange("trending"); onQuestionSortChange("trending"); }}>
              Trending
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => { onTopicSortChange("most_recent"); onQuestionSortChange("most_recent"); }}>
              Recent
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Topic input */}
      <div className="relative">
        <textarea
          className="w-full bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-gray-800 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-gold2/50 transition-colors p-3 resize-none"
          rows={2}
          placeholder="What would you like covered on this episode?"
          onFocus={() => setShowSuggestModal(true)}
          readOnly
        />
      </div>

      {/* Combined List */}
      <div
        className="space-y-2 overflow-y-auto overflow-x-hidden custom-scrollbar"
        style={{ maxHeight: "500px", scrollbarGutter: "stable", paddingRight: "8px", contentVisibility: "auto" }}
      >
        {/* Skeleton loading while AI generates suggestions */}
        {(isSeedingAi || isLoadingStatements || isLoadingQuestions) &&
          statementsData.length === 0 && questionsData.length === 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-1 mb-1">
              <div className="w-4 h-4 rounded-full border-2 border-dld-gold2/40 border-t-dld-gold2 animate-spin" />
              <SeedingPhrase />
            </div>
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-dashed border-gray-200 dark:border-gray-700/50 p-3 animate-pulse"
                style={{ animationDelay: `${i * 150}ms` }}
              >
                <div className="flex gap-3">
                  <div className="flex gap-1.5 shrink-0">
                    <div className="w-[48px] h-[52px] rounded-xl bg-gray-100 dark:bg-gray-800/60" />
                    <div className="w-[48px] h-[52px] rounded-xl bg-gray-100 dark:bg-gray-800/60" />
                  </div>
                  <div className="flex-1 flex items-center gap-2">
                    <div className="w-5 h-5 rounded-full bg-gray-100 dark:bg-gray-800/60 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 rounded-full bg-gray-100 dark:bg-gray-800/60" style={{ width: `${75 - i * 10}%` }} />
                      <div className="h-4 rounded-full bg-gray-100 dark:bg-gray-800/40" style={{ width: `${50 - i * 8}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* True empty state — only when done loading and nothing exists */}
        {!isLoadingStatements && !isLoadingQuestions && !isSeedingAi &&
          statementsData.length === 0 && questionsData.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
              <Lightbulb className="w-8 h-8 text-gray-400 dark:text-gray-600" />
            </div>
            <Text variant="h5" className="text-gray-900 dark:text-white mb-2">Nothing yet</Text>
            <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
              Be the first to suggest a topic or question for this conversation
            </Text>
          </div>
        )}


        {/* DB Items — split into claimed (real) and suggested (AI, 0 votes) */}
        <AnimatePresence mode="popLayout">
          {(() => {
            const allItems: { item: TopicData; type: "topic" | "question" }[] = [];
            if (askTab === "all" || askTab === "topics") {
              statementsData.forEach(t => allItems.push({ item: t, type: "topic" }));
            }
            if (askTab === "all" || askTab === "questions") {
              questionsData.forEach(q => allItems.push({ item: q, type: "question" }));
            }

            // AI-seeded with 0 votes = suggested; everything else = claimed
            const isSuggested = (item: TopicData) => item.source === "ai" && (item.votes_count || 0) === 0;
            const claimed = allItems.filter(i => !isSuggested(i.item));
            const suggested = allItems.filter(i => isSuggested(i.item));

            if (askTab === "all") {
              claimed.sort((a, b) => {
                if (topicSortBy === "most_upvoted") return (b.item.votes_count || 0) - (a.item.votes_count || 0);
                return new Date(b.item.created_at).getTime() - new Date(a.item.created_at).getTime();
              });
            }

            const items = [
              ...claimed,
              // Insert a separator marker if there are both claimed and suggested items
              ...(suggested.length > 0 && claimed.length > 0 ? [{ item: null as any, type: "__separator__" as any }] : []),
              // Insert header if there are suggested items
              ...(suggested.length > 0 ? [{ item: null as any, type: "__suggested_header__" as any }] : []),
              ...suggested,
            ];

            return items.map(({ item, type }, index) => {
              // Render separator
              if (type === "__separator__") {
                return <div key="__sep" className="h-4" />;
              }
              // Render "Suggested" header
              if (type === "__suggested_header__") {
                return (
                  <div key="__suggested_header" className="px-1 pt-2">
                    <Text variant="bodyXS" className="text-gray-500 dark:text-gray-400 uppercase tracking-wider font-medium">
                      Suggested
                    </Text>
                  </div>
                );
              }

              const isSuggestedItem = item.source === "ai" && (item.votes_count || 0) === 0;
              const isExpanded = type === "topic" ? expandedTopicId === item.id : expandedQuestionId === item.id;
              const creatorName = getCreatorDisplayName(item.creator);
              const creatorHandle = item.creator?.x_handle || "";
              const creatorImage = item.creator?.image_url || "";
              const voters = getVoterDisplayInfo(item.voters);
              const comments = isExpanded ? (type === "topic" ? expandedTopicComments : expandedQuestionComments) : [];
              const setExpandedId = type === "topic" ? setExpandedTopicId : setExpandedQuestionId;

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className={cn(
                    "rounded-xl overflow-hidden transition-all duration-200",
                    isSuggestedItem
                      ? "bg-white/50 dark:bg-gray-900/50 border border-dashed border-gray-300 dark:border-gray-700 hover:border-dld-gold2/40"
                      : "bg-white dark:bg-gray-900 border",
                    !isSuggestedItem && (isExpanded
                      ? "border-dld-gold2/50 shadow-lg shadow-dld-gold2/10"
                      : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30 hover:shadow-md cursor-pointer")
                  )}
                >
                  <div
                    className="flex gap-3 p-3"
                    onClick={() => !isExpanded && setExpandedId(item.id)}
                  >
                    {/* Upvote & Comments */}
                    <div className="flex gap-1.5 shrink-0 self-start">
                      <div className="relative group/upvote">
                        {item.has_voted && (
                          <div className="absolute inset-0 bg-gradient-to-b from-dld-gold1 via-dld-gold2 to-dld-gold6 rounded-xl opacity-40 blur-sm" />
                        )}
                        <button
                          onClick={(e) => { e.stopPropagation(); onUpvote(type, item.id); }}
                          disabled={isVoting}
                          className={cn(
                            "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                            item.has_voted
                              ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                          )}
                        >
                          <span className="absolute inset-0 -translate-x-full group-hover/upvote:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                          <ArrowUp className={cn("w-4 h-4 relative z-10 transition-transform group-hover/upvote:-translate-y-0.5", item.has_voted && "fill-current")} />
                          <span className="text-xs font-semibold mt-0.5 relative z-10">{item.votes_count || 0}</span>
                        </button>
                      </div>

                      <div className="relative group/comments">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isExpanded) {
                              setExpandedId(null);
                              setActiveCommentInput(null);
                            } else {
                              setExpandedId(item.id);
                              handleOpenCommentInput(type, item.id);
                            }
                          }}
                          className={cn(
                            "relative flex flex-col items-center justify-center min-w-[48px] py-2.5 px-2 rounded-xl transition-all border-2 overflow-hidden",
                            isExpanded
                              ? "border-dld-gold2 bg-white dark:bg-gray-900 text-dld-goldInk shadow-md shadow-dld-gold1/25"
                              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60 hover:text-dld-gold1 dark:hover:text-dld-goldInk"
                          )}
                        >
                          <span className="absolute inset-0 -translate-x-full group-hover/comments:translate-x-full transition-transform duration-500 bg-gradient-to-r from-transparent via-dld-gold2/20 to-transparent" />
                          <MessageCircle className="w-4 h-4 relative z-10" />
                          <span className="text-xs font-semibold mt-0.5 relative z-10">{item.comments_count || 0}</span>
                        </button>
                      </div>
                    </div>

                    {/* Type badge + Title */}
                    <div className="flex-1 min-w-0 flex items-center gap-2">
                      <div className={cn(
                        "shrink-0 w-5 h-5",
                        type === "question" ? "text-violet-500 dark:text-violet-400" : "text-amber-500 dark:text-amber-400"
                      )}>
                        {type === "question" ? <HelpCircle className="w-5 h-5" /> : <Lightbulb className="w-5 h-5" />}
                      </div>
                      <Text variant="bodyM" className={cn(
                        "font-semibold text-gray-900 dark:text-white leading-snug",
                        !isExpanded && "line-clamp-2"
                      )}>
                        {item.title}
                      </Text>
                    </div>

                    <div className={cn(
                      "self-center shrink-0 text-gray-400 transition-transform duration-300",
                      isExpanded && "rotate-180"
                    )}>
                      <ChevronDown className="w-5 h-5" />
                    </div>
                  </div>

                  {/* Expanded Content */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: "easeInOut" }}
                        className="overflow-hidden"
                      >
                        <div className="px-3 pb-4 pt-0 border-t border-gray-100 dark:border-gray-800">
                          {item.description && (
                            <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mt-3 leading-relaxed">
                              {item.description}
                            </Text>
                          )}

                          <div className="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100 dark:border-gray-800">
                            <HexagonVoterAvatar
                              src={creatorImage}
                              alt={creatorName}
                              initials={creatorName?.slice(0, 2).toUpperCase() || "??"}
                              size="sm"
                            />
                            <div>
                              <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white">
                                {creatorName}
                              </Text>
                              <Text variant="bodyXS" className="text-gray-500">
                                {creatorHandle && `${creatorHandle} \u2022 `}{formatTimeAgo(new Date(item.created_at))}
                              </Text>
                            </div>
                          </div>

                          {voters.length > 0 && (
                            <div className="flex items-center gap-2 mt-3">
                              <div className="flex -space-x-2">
                                {voters.slice(0, 5).map((voter) => (
                                  <Avatar key={voter.id} className="w-6 h-6 border-2 border-white dark:border-gray-900">
                                    <AvatarImage src={voter.image_url} alt={voter.name} />
                                    <AvatarFallback className="text-[8px] bg-gray-200 dark:bg-gray-700">
                                      {voter.name[0]}
                                    </AvatarFallback>
                                  </Avatar>
                                ))}
                              </div>
                              <Text variant="bodyXS" className="text-gray-500">
                                {(item.votes_count || 0) > voters.length ? `+${(item.votes_count || 0) - voters.length} more upvoted` : "upvoted this"}
                              </Text>
                            </div>
                          )}

                          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
                            {comments.length > 0 && (
                              <>
                                <Text variant="bodyS" className="font-semibold text-gray-700 dark:text-gray-300">
                                  {type === "question" ? "Why do you want this asked?" : "Why do you want this discussed?"} ({comments.length})
                                </Text>
                                {(() => {
                                  const comment = comments[0];
                                  const commentAuthorName = getCreatorDisplayName(comment.author);
                                  return (
                                    <div key={comment.id} className="flex gap-2">
                                      <HexagonVoterAvatar
                                        src={comment.author?.image_url || ""}
                                        alt={commentAuthorName}
                                        initials={commentAuthorName?.slice(0, 2).toUpperCase()}
                                        size="xs"
                                      />
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <Text variant="bodyXS" className="font-semibold text-gray-900 dark:text-white">
                                            {commentAuthorName}
                                          </Text>
                                          <Text variant="bodyXS" className="text-gray-400">
                                            {formatTimeAgo(new Date(comment.created_at))}
                                          </Text>
                                        </div>
                                        <Text variant="bodyS" className="text-gray-700 dark:text-gray-300 mt-0.5">
                                          {comment.content}
                                        </Text>
                                      </div>
                                    </div>
                                  );
                                })()}
                              </>
                            )}

                            {activeCommentInput?.type === type && activeCommentInput?.id === item.id ? (
                              <div className="mt-4">
                                <div className="flex gap-2">
                                  <HexagonVoterAvatar
                                    src={userInfo?.image_url || ""}
                                    alt={userInfo?.first_name || "You"}
                                    initials={(userInfo?.first_name || "Y").slice(0, 2).toUpperCase()}
                                    size="xs"
                                  />
                                  <div className="flex-1">
                                    <Textarea
                                      ref={commentInputRef}
                                      value={commentText}
                                      onChange={(e) => setCommentText(e.target.value)}
                                      placeholder="Add a comment..."
                                      className="min-h-[80px] text-sm resize-none bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 focus:border-dld-gold2 focus:ring-dld-gold2/20"
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmitComment();
                                        if (e.key === "Escape") handleCancelComment();
                                      }}
                                    />
                                    <div className="flex justify-end gap-2 mt-2">
                                      <button onClick={handleCancelComment} className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
                                        Cancel
                                      </button>
                                      <button
                                        onClick={handleSubmitComment}
                                        disabled={!commentText.trim()}
                                        className="px-3 py-1.5 text-xs bg-dld-violet text-white rounded-md hover:bg-dld-violet/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                      >
                                        Comment
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleOpenCommentInput(type, item.id)}
                                className="flex items-center gap-1.5 mt-4 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors w-full justify-center"
                              >
                                <MessageCircle className="w-4 h-4" />
                                <Text variant="bodyS">Add a comment</Text>
                              </button>
                            )}
                          </div>

                          <button
                            onClick={() => setExpandedId(null)}
                            className="flex items-center justify-center gap-1 mt-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors w-full py-1"
                          >
                            <ChevronDown className="w-4 h-4 rotate-180" />
                            <Text variant="bodyXS">Collapse</Text>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            });
          })()}
        </AnimatePresence>

      </div>

      {/* Continue Button */}
      <div className="mt-6 flex justify-center">
        <ButtonAtom
          variant="primary"
          size="lg"
          onClick={onContinueToRally}
          className="min-w-[200px]"
        >
          Continue to Rally Others
        </ButtonAtom>
      </div>

      {/* AtomicTopics Modal — same modal as guest page, with AI suggestions */}
      {podcastId && podcastSlug && (
        <AtomicTopics
          open={showSuggestModal}
          onOpenChange={setShowSuggestModal}
          podcastId={podcastId}
          podcastSlug={podcastSlug}
          speakerXHandle={speakerXHandle}
          speakerProfileId={speakerProfileId}
          onTopicEngagement={handleTopicEngagement}
          hasVotedForGuest={true}
          guestName={guestName}
          directCreateMode={showSuggestModal}
          podcastName={podcastName}
        />
      )}
    </>
  );
}
