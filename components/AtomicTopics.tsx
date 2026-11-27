import { useState, useCallback, memo, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Button as DLDButton } from "@/components/ui/atoms/button/Button";
import { Loader2, MessageCircle, HelpCircle, ArrowUp, ChevronDown, Plus, Check } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";
import { cn } from "@/utils/utils";
import { Text } from "@/components/ui/atoms/typography/Text";
import { useTopics } from "@/hooks/useTopics";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Topic } from "@/interfaces/podcast";

interface Suggestion {
  text: string;
  type: "topic" | "question";
}

// Fallback suggestions when AI fails
const GUEST_FALLBACK_SUGGESTIONS: Suggestion[] = [
  { text: "What's a common misconception about your work?", type: "question" },
  { text: "What advice would you give your younger self?", type: "question" },
  { text: "Career journey and pivotal decisions", type: "topic" },
];

const PODCAST_FALLBACK_SUGGESTIONS: Suggestion[] = [
  { text: "What emerging technology will matter most in 5 years?", type: "question" },
  { text: "Underrated ideas that deserve more attention", type: "topic" },
  { text: "What do most experts get wrong about AI?", type: "question" },
];

export interface AtomicTopicsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  podcastSlug: string;
  speakerXHandle?: string;
  /** Canonical speaker identity. The only one an X-less speaker has — their
   *  `speakerXHandle` is a profile slug, which the topics API rejects as a handle. */
  speakerProfileId?: string;
  /** Called when user clicks "Done" or closes the modal */
  onComplete?: (selectedTopicIds: Set<string>, selectedQuestionIds: Set<string>) => void;
  /** Called when user creates or upvotes a topic/question - use to refresh engagement status */
  onEngagementChange?: () => void;
  /** Called when user creates or upvotes a topic/question - provides the topic for sharing */
  onTopicEngagement?: (topic: Topic, type: "topic" | "question", action: "create" | "upvote") => void;
  /** Optional: Show a "voted" indicator for the guest */
  hasVotedForGuest?: boolean;
  /** Optional: Guest name for display */
  guestName?: string;
  /** Optional: Which tab to show initially - defaults to "topics" */
  initialTab?: "topics" | "questions";
  /** Optional: Skip main modal and directly open unified create dialog */
  directCreateMode?: boolean;
  /** Optional: Podcast name for recommendations context */
  podcastName?: string;
  /** Optional: Hook text for recommendations context */
  hook?: string;
  /** Optional: Why this matters text for recommendations context */
  whyThisMatters?: string;
  /** Optional: Visual variant — "dark" matches V3 dark modal style */
  variant?: "default" | "dark";
  /** Optional: Pre-fill the suggestion text when opening in directCreateMode */
  initialText?: string;
}

/**
 * AtomicTopics - A modal for selecting/upvoting topics and questions for a podcast guest
 * Can be used standalone from any component that needs topic/question selection
 */
export const AtomicTopics = memo(({
  open,
  onOpenChange,
  podcastId,
  podcastSlug,
  speakerXHandle,
  speakerProfileId,
  onComplete,
  onEngagementChange,
  onTopicEngagement,
  hasVotedForGuest = false,
  guestName,
  initialTab = "topics",
  directCreateMode,
  podcastName,
  hook,
  whyThisMatters,
  variant = "default",
  initialText,
}: AtomicTopicsProps) => {
  const isDark = variant === "dark";
  const { userSignedIn, userInfo } = useAuthState();
  const [activeTab, setActiveTab] = useState<"topics" | "questions">(initialTab);
  const [selectedTopicIds, setSelectedTopicIds] = useState<Set<string>>(new Set());
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set());
  const [topicSortBy, setTopicSortBy] = useState<"most_upvoted" | "trending" | "most_recent">("most_upvoted");
  const [questionSortBy, setQuestionSortBy] = useState<"most_upvoted" | "trending" | "most_recent">("most_upvoted");
  const [showNewTopicDialog, setShowNewTopicDialog] = useState(false);
  const [showNewQuestionDialog, setShowNewQuestionDialog] = useState(false);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [newTopicDescription, setNewTopicDescription] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [showQuestionMarkHint, setShowQuestionMarkHint] = useState(false);
  const [isSubmittingTopic, setIsSubmittingTopic] = useState(false);
  const [isSubmittingQuestion, setIsSubmittingQuestion] = useState(false);

  // Unified dialog state
  const [showUnifiedDialog, setShowUnifiedDialog] = useState(false);
  const [suggestionText, setSuggestionText] = useState("");
  const [suggestionReason, setSuggestionReason] = useState("");
  const [isSubmittingUnified, setIsSubmittingUnified] = useState(false);

  // Recommendations state
  const [recommendations, setRecommendations] = useState<Suggestion[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);

  // Fetch topics (statements) and questions
  const {
    topics: statementsData,
    isLoading: isLoadingStatements,
    createTopic,
    upvoteTopic,
    removeVote,
  } = useTopics({
    podcastId,
    speakerXHandle,
    speakerProfileId,
    type: "statement",
    sort: topicSortBy,
    enabled: open && !!podcastId,
  });

  const {
    topics: questionsData,
    isLoading: isLoadingQuestions,
    createTopic: createQuestion,
    upvoteTopic: upvoteQuestion,
    removeVote: removeQuestionVote,
  } = useTopics({
    podcastId,
    speakerXHandle,
    speakerProfileId,
    type: "question",
    sort: questionSortBy,
    enabled: open && !!podcastId,
  });

  // Reset to initialTab when modal opens, and handle direct create mode
  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      // Pre-fill suggestion text if provided
      if (initialText) {
        setSuggestionText(initialText);
      }
      // If directCreateMode is set, immediately open the unified dialog
      if (directCreateMode) {
        setShowUnifiedDialog(true);
        setIsLoadingRecs(true); // Start loading immediately when dialog opens
      }
    } else {
      // Reset dialogs when closed
      setShowNewTopicDialog(false);
      setShowNewQuestionDialog(false);
      setShowUnifiedDialog(false);
      setIsLoadingRecs(false);
      setSuggestionText("");
      setSuggestionReason("");
    }
  }, [open, initialTab, directCreateMode]);

  // Fetch recommendations when unified dialog opens (with localStorage caching)
  useEffect(() => {
    if (showUnifiedDialog && podcastId) {
      // Check localStorage cache first
      const cacheKey = `topic_recs_${podcastId}_${speakerXHandle || "podcast"}`;
      const cached = localStorage.getItem(cacheKey);

      if (cached) {
        try {
          const { suggestions, timestamp } = JSON.parse(cached);
          // Cache valid for 1 hour
          if (Date.now() - timestamp < 60 * 60 * 1000 && Array.isArray(suggestions)) {
            setRecommendations(suggestions);
            setIsLoadingRecs(false);
            return;
          }
        } catch {
          // Invalid cache, continue to fetch
        }
      }

      setIsLoadingRecs(true);
      setRecommendations([]);

      fetch("/api/v2/autoseed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          podcastId,
          speakerXHandle,
          podcastName,
          guestName,
          hook,
          whyThisMatters,
        }),
      })
        .then((res) => res.json())
        .then((data) => {
          const suggestions = data.data?.suggestions;
          if (suggestions && suggestions.length > 0) {
            setRecommendations(suggestions);
            // Cache the suggestions
            localStorage.setItem(cacheKey, JSON.stringify({
              suggestions,
              timestamp: Date.now(),
            }));
          } else {
            // Use fallback if API returns empty
            setRecommendations(speakerXHandle ? GUEST_FALLBACK_SUGGESTIONS : PODCAST_FALLBACK_SUGGESTIONS);
          }
        })
        .catch(() => {
          // Use fallback on error
          setRecommendations(speakerXHandle ? GUEST_FALLBACK_SUGGESTIONS : PODCAST_FALLBACK_SUGGESTIONS);
        })
        .finally(() => setIsLoadingRecs(false));
    }
  }, [showUnifiedDialog, podcastId, speakerXHandle, podcastName, guestName, hook, whyThisMatters]);

  // Initialize selections when modal opens - select all upvoted by default
  useEffect(() => {
    if (open) {
      const upvotedTopics = statementsData.filter(t => t.has_voted);
      setSelectedTopicIds(new Set(upvotedTopics.map(t => t.id)));

      const upvotedQuestions = questionsData.filter(q => q.has_voted);
      setSelectedQuestionIds(new Set(upvotedQuestions.map(q => q.id)));
    }
  }, [open, statementsData, questionsData]);

  const handleUpvote = useCallback(async (type: "topic" | "question", id: string) => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to upvote topics and questions.",
      });
      return;
    }

    if (type === "topic") {
      const topic = statementsData.find(t => t.id === id);
      if (topic?.has_voted) {
        await removeVote(id);
      } else {
        await upvoteTopic(id);
        // Notify parent that user engaged (only on upvote, not remove)
        onEngagementChange?.();
        if (topic) {
          onTopicEngagement?.(topic, "topic", "upvote");
        }
      }
    } else {
      const question = questionsData.find(q => q.id === id);
      if (question?.has_voted) {
        await removeQuestionVote(id);
      } else {
        await upvoteQuestion(id);
        // Notify parent that user engaged (only on upvote, not remove)
        onEngagementChange?.();
        if (question) {
          onTopicEngagement?.(question, "question", "upvote");
        }
      }
    }
  }, [userSignedIn, userInfo, statementsData, questionsData, upvoteTopic, removeVote, upvoteQuestion, removeQuestionVote, onEngagementChange, onTopicEngagement]);

  const handleSubmitNewTopic = useCallback(async () => {
    if (!newTopicTitle.trim()) return;

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to suggest topics.",
      });
      return;
    }

    setIsSubmittingTopic(true);

    const newTopic = await createTopic({
      type: "statement",
      title: newTopicTitle.trim(),
      description: newTopicDescription.trim() || undefined,
      podcastId,
      speakerXHandle,
      speakerProfileId,
    });

    if (newTopic) {
      setNewTopicTitle("");
      setNewTopicDescription("");
      setShowNewTopicDialog(false);
      toast({
        title: "Topic suggested!",
        description: "Your topic has been added to the list.",
      });
      // Notify parent that user engaged by creating a topic
      onEngagementChange?.();
      onTopicEngagement?.(newTopic, "topic", "create");
    }

    setIsSubmittingTopic(false);
  }, [newTopicTitle, newTopicDescription, userSignedIn, userInfo, createTopic, podcastId, speakerXHandle, onEngagementChange, onTopicEngagement]);

  const handleSubmitNewQuestion = useCallback(async () => {
    if (!newQuestionText.trim()) return;

    if (!newQuestionText.trim().endsWith("?")) {
      setShowQuestionMarkHint(true);
      return;
    }

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to ask questions.",
      });
      return;
    }

    setIsSubmittingQuestion(true);

    const newQuestion = await createQuestion({
      type: "question",
      title: newQuestionText.trim(),
      podcastId,
      speakerXHandle,
      speakerProfileId,
    });

    if (newQuestion) {
      setNewQuestionText("");
      setShowNewQuestionDialog(false);
      setShowQuestionMarkHint(false);
      toast({
        title: "Question asked!",
        description: "Your question has been added to the list.",
      });
      // Notify parent that user engaged by creating a question
      onEngagementChange?.();
      onTopicEngagement?.(newQuestion, "question", "create");
    }

    setIsSubmittingQuestion(false);
  }, [newQuestionText, userSignedIn, userInfo, createQuestion, podcastId, speakerXHandle, onEngagementChange, onTopicEngagement]);

  // Unified submit handler - server will classify the type
  const handleSubmitUnified = useCallback(async () => {
    if (!suggestionText.trim()) return;

    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Sign in required",
        description: "Please sign in to suggest topics or questions.",
      });
      return;
    }

    setIsSubmittingUnified(true);

    // Call API WITHOUT type - server classifies
    const newTopic = await createTopic({
      title: suggestionText.trim(),
      description: suggestionReason.trim() || undefined,
      podcastId,
      speakerXHandle,
      speakerProfileId,
    });

    if (newTopic) {
      const isQuestion = newTopic.type === "question";
      setSuggestionText("");
      setSuggestionReason("");
      setShowUnifiedDialog(false);
      setRecommendations([]);

      toast({
        title: isQuestion ? "Question submitted!" : "Topic suggested!",
        description: isQuestion
          ? "Your question has been added to the list."
          : "Your topic has been added to the list.",
      });

      // Notify parent that user engaged
      onEngagementChange?.();
      onTopicEngagement?.(newTopic, isQuestion ? "question" : "topic", "create");

      // Close the parent modal to reset directCreateMode
      onOpenChange(false);
    }

    setIsSubmittingUnified(false);
  }, [suggestionText, suggestionReason, userSignedIn, userInfo, createTopic, podcastId, speakerXHandle, onEngagementChange, onTopicEngagement, onOpenChange]);

  const toggleTopicSelection = useCallback((topicId: string) => {
    setSelectedTopicIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(topicId)) {
        newSet.delete(topicId);
      } else {
        newSet.add(topicId);
      }
      return newSet;
    });
  }, []);

  const toggleQuestionSelection = useCallback((questionId: string) => {
    setSelectedQuestionIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(questionId)) {
        newSet.delete(questionId);
      } else {
        newSet.add(questionId);
      }
      return newSet;
    });
  }, []);

  const handleDone = useCallback(() => {
    onComplete?.(selectedTopicIds, selectedQuestionIds);
    onOpenChange(false);
  }, [selectedTopicIds, selectedQuestionIds, onComplete, onOpenChange]);

  return (
    <>
      {/* Main browse dialog - only show when not in direct create mode */}
      <Dialog open={open && !directCreateMode} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[700px] max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold flex items-center gap-3">
              {hasVotedForGuest && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-sm font-medium">
                  <Check className="w-4 h-4" />
                  Voted{guestName ? ` for ${guestName}` : ""}
                </span>
              )}
              {!hasVotedForGuest && "Shape what gets discussed"}
            </DialogTitle>
            <DialogDescription className="text-sm text-gray-600 dark:text-gray-400">
              Upvote topics and questions you want covered, or suggest new ones
            </DialogDescription>
          </DialogHeader>

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "topics" | "questions")} className="flex-1 flex flex-col min-h-0">
            {/* Custom tab headers matching podcast page style */}
            <div className="flex items-center gap-8 mb-4 border-b border-border">
              <button
                onClick={() => setActiveTab("topics")}
                className={cn(
                  "pb-3 transition-all duration-200 flex items-center gap-2",
                  activeTab === "topics"
                    ? "text-slate-900 dark:text-white opacity-100 border-b-2 border-amber-500 -mb-[1px]"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-50"
                )}
              >
                <MessageCircle className="w-4 h-4" />
                <span className="font-medium">Topics</span>
              </button>
              <button
                onClick={() => setActiveTab("questions")}
                className={cn(
                  "pb-3 transition-all duration-200 flex items-center gap-2",
                  activeTab === "questions"
                    ? "text-slate-900 dark:text-white opacity-100 border-b-2 border-blue-500 -mb-[1px]"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-50"
                )}
              >
                <HelpCircle className="w-4 h-4" />
                <span className="font-medium">Questions</span>
              </button>
            </div>
            {/* Hidden TabsList for Radix state management */}
            <TabsList className="hidden">
              <TabsTrigger value="topics">Topics</TabsTrigger>
              <TabsTrigger value="questions">Questions</TabsTrigger>
            </TabsList>

            <TabsContent value="topics" className="flex-1 flex flex-col min-h-0 mt-0">
              <div className="flex-1 flex flex-col min-h-0 space-y-3">
                <div className="flex items-center justify-between">
                  <Text variant="h4" className="text-gray-900 dark:text-white">
                    What should be discussed?
                  </Text>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300">
                        {topicSortBy === "most_upvoted" ? "Most Upvoted" : topicSortBy === "trending" ? "Trending" : "Most Recent"}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36">
                      <DropdownMenuItem onClick={() => setTopicSortBy("most_upvoted")}>
                        Most Upvoted
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setTopicSortBy("trending")}>
                        Trending
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setTopicSortBy("most_recent")}>
                        Most Recent
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <DLDButton
                  variant="secondary"
                  onClick={() => setShowNewTopicDialog(true)}
                  className="w-full"
                >
                  <Plus className="w-4 h-4" />
                  Suggest a New Topic
                </DLDButton>

                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-2">
                  {isLoadingStatements && statementsData.length === 0 ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                    </div>
                  ) : statementsData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                      <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                        <MessageCircle className="w-8 h-8 text-gray-400 dark:text-gray-600" />
                      </div>
                      <Text variant="h5" className="text-gray-900 dark:text-white mb-2">
                        No topics yet
                      </Text>
                      <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
                        Be the first to suggest a topic for this dialogue
                      </Text>
                    </div>
                  ) : (
                    statementsData.map((topic: Topic) => {
                      const isSelected = selectedTopicIds.has(topic.id);
                      return (
                        <button
                          key={topic.id}
                          onClick={() => toggleTopicSelection(topic.id)}
                          className={cn(
                            "rounded-xl bg-white dark:bg-gray-900 border p-3 flex items-center gap-3 w-full text-left transition-all",
                            isSelected
                              ? "border-amber-200 dark:border-amber-800"
                              : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30"
                          )}
                        >
                          <div
                            onClick={(e) => { e.stopPropagation(); handleUpvote("topic", topic.id); }}
                            className={cn(
                              "flex flex-col items-center justify-center min-w-[48px] py-2 px-2 rounded-xl transition-all border-2",
                              topic.has_voted
                                ? "border-dld-gold2 bg-dld-gold2/10 text-dld-goldInk"
                                : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60"
                            )}
                          >
                            <ArrowUp className={cn("w-4 h-4", topic.has_voted && "fill-current")} />
                            <span className="text-xs font-semibold mt-0.5">{topic.votes_count || 0}</span>
                          </div>
                          <div className={cn(
                            "flex-1 min-w-0 pb-1 border-b-2 transition-colors",
                            isSelected
                              ? "border-amber-500"
                              : "border-transparent"
                          )}>
                            <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white line-clamp-2">
                              {topic.title}
                            </Text>
                            {topic.has_voted && (
                              <span className="inline-flex items-center gap-1 text-xs text-dld-goldInk mt-1">
                                <Check className="w-3 h-3" />
                                You upvoted this
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </TabsContent>

            <TabsContent value="questions" className="flex-1 flex flex-col min-h-0 mt-0">
              <div className="flex-1 flex flex-col min-h-0 space-y-3">
                <div className="flex items-center justify-between">
                  <Text variant="h4" className="text-gray-900 dark:text-white">
                    What should the host ask?
                  </Text>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300">
                        {questionSortBy === "most_upvoted" ? "Most Upvoted" : questionSortBy === "trending" ? "Trending" : "Most Recent"}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36">
                      <DropdownMenuItem onClick={() => setQuestionSortBy("most_upvoted")}>
                        Most Upvoted
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setQuestionSortBy("trending")}>
                        Trending
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setQuestionSortBy("most_recent")}>
                        Most Recent
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <DLDButton
                  variant="secondary"
                  onClick={() => setShowNewQuestionDialog(true)}
                  className="w-full"
                >
                  <Plus className="w-4 h-4" />
                  Ask a New Question
                </DLDButton>

                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-2">
                  {isLoadingQuestions && questionsData.length === 0 ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
                    </div>
                  ) : questionsData.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                      <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
                        <HelpCircle className="w-8 h-8 text-gray-400 dark:text-gray-600" />
                      </div>
                      <Text variant="h5" className="text-gray-900 dark:text-white mb-2">
                        No questions yet
                      </Text>
                      <Text variant="bodyS" className="text-gray-500 dark:text-gray-400 max-w-xs">
                        Be the first to ask a question for this dialogue
                      </Text>
                    </div>
                  ) : (
                    questionsData.map((question: Topic) => {
                      const isSelected = selectedQuestionIds.has(question.id);
                      return (
                        <button
                          key={question.id}
                          onClick={() => toggleQuestionSelection(question.id)}
                          className={cn(
                            "rounded-xl bg-white dark:bg-gray-900 border p-3 flex items-center gap-3 w-full text-left transition-all",
                            isSelected
                              ? "border-blue-200 dark:border-blue-800"
                              : "border-gray-200 dark:border-gray-800 hover:border-dld-gold2/30"
                          )}
                        >
                          <div
                            onClick={(e) => { e.stopPropagation(); handleUpvote("question", question.id); }}
                            className={cn(
                              "flex flex-col items-center justify-center min-w-[48px] py-2 px-2 rounded-xl transition-all border-2",
                              question.has_voted
                                ? "border-dld-gold2 bg-dld-gold2/10 text-dld-goldInk"
                                : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-dld-gold2/60"
                            )}
                          >
                            <ArrowUp className={cn("w-4 h-4", question.has_voted && "fill-current")} />
                            <span className="text-xs font-semibold mt-0.5">{question.votes_count || 0}</span>
                          </div>
                          <div className={cn(
                            "flex-1 min-w-0 pb-1 border-b-2 transition-colors",
                            isSelected
                              ? "border-blue-500"
                              : "border-transparent"
                          )}>
                            <Text variant="bodyM" className="font-semibold text-gray-900 dark:text-white line-clamp-2">
                              {question.title}
                            </Text>
                            {question.has_voted && (
                              <span className="inline-flex items-center gap-1 text-xs text-dld-goldInk mt-1">
                                <Check className="w-3 h-3" />
                                You upvoted this
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2 pt-4 border-t mt-4">
            <DLDButton
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              Skip
            </DLDButton>
            <DLDButton
              variant="primary"
              onClick={handleDone}
            >
              Done
            </DLDButton>
          </div>
        </DialogContent>
      </Dialog>

      {/* New Topic Dialog */}
      <Dialog open={showNewTopicDialog} onOpenChange={(dialogOpen) => {
        setShowNewTopicDialog(dialogOpen);
        // If in direct create mode and dialog is closing, close parent too
        if (!dialogOpen && directCreateMode) {
          onOpenChange(false);
        }
      }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Suggest a Topic</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Topic Title *
              </Text>
              <Input
                placeholder="e.g., AI Safety & Alignment Challenges"
                value={newTopicTitle}
                onChange={(e) => setNewTopicTitle(e.target.value)}
                className="bg-gray-50 dark:bg-gray-900"
              />
            </div>
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Description (optional)
              </Text>
              <Textarea
                placeholder="What makes this topic worth discussing?"
                value={newTopicDescription}
                onChange={(e) => setNewTopicDescription(e.target.value)}
                className="min-h-[80px] bg-gray-50 dark:bg-gray-900"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <DLDButton
                variant="secondary"
                onClick={() => {
                  setShowNewTopicDialog(false);
                  if (directCreateMode) onOpenChange(false);
                }}
                className="flex-1"
              >
                Cancel
              </DLDButton>
              <DLDButton
                variant="primary"
                onClick={handleSubmitNewTopic}
                disabled={!newTopicTitle.trim() || isSubmittingTopic}
                className="flex-1"
              >
                {isSubmittingTopic ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Topic"
                )}
              </DLDButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New Question Dialog */}
      <Dialog open={showNewQuestionDialog} onOpenChange={(dialogOpen) => {
        setShowNewQuestionDialog(dialogOpen);
        if (!dialogOpen) setShowQuestionMarkHint(false);
        // If in direct create mode and dialog is closing, close parent too
        if (!dialogOpen && directCreateMode) {
          onOpenChange(false);
        }
      }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Ask a Question</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Text variant="bodyS" className="text-gray-600 dark:text-gray-400 mb-2">
                Your Question *
              </Text>
              <Textarea
                placeholder="What question would you like answered?"
                value={newQuestionText}
                onChange={(e) => {
                  setNewQuestionText(e.target.value);
                  if (e.target.value.trim().endsWith("?")) {
                    setShowQuestionMarkHint(false);
                  }
                }}
                className="min-h-[100px] bg-gray-50 dark:bg-gray-900"
              />
              {showQuestionMarkHint && !newQuestionText.trim().endsWith("?") && (
                <Text variant="bodyXS" className="text-amber-600 dark:text-amber-400 mt-1.5 flex items-center gap-1">
                  Questions should end with a question mark (?)
                </Text>
              )}
            </div>
            <div className="flex gap-3 pt-2">
              <DLDButton
                variant="secondary"
                onClick={() => {
                  setShowNewQuestionDialog(false);
                  if (directCreateMode) onOpenChange(false);
                }}
                className="flex-1"
              >
                Cancel
              </DLDButton>
              <DLDButton
                variant="primary"
                onClick={handleSubmitNewQuestion}
                disabled={!newQuestionText.trim() || isSubmittingQuestion}
                className="flex-1"
              >
                {isSubmittingQuestion ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit Question"
                )}
              </DLDButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Unified Topic/Question Dialog */}
      <Dialog
        open={showUnifiedDialog}
        onOpenChange={(dialogOpen) => {
          setShowUnifiedDialog(dialogOpen);
          if (!dialogOpen) {
            setSuggestionText("");
            setSuggestionReason("");
            setRecommendations([]);
            // If in direct create mode and dialog is closing, close parent too
            if (directCreateMode) {
              onOpenChange(false);
            }
          }
        }}
      >
        <DialogContent
          className={cn(
            "sm:max-w-[520px]",
            isDark && "bg-[#111] border-dld-white/10 text-white shadow-2xl"
          )}
          closeButtonClassName={isDark ? "text-gray-500 hover:text-white hover:opacity-100" : undefined}
        >
          <DialogHeader>
            <DialogTitle className={isDark ? "text-white" : undefined}>
              Suggest a Topic or Question
            </DialogTitle>
            <DialogDescription className={cn(
              "text-sm",
              isDark ? "text-gray-400" : "text-gray-500 dark:text-gray-400"
            )}>
              Share what you&apos;d like discussed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            {/* Main input */}
            <div>
              <Text variant="bodyS" className={cn(
                "mb-2",
                isDark ? "text-gray-400" : "text-gray-600 dark:text-gray-400"
              )}>
                {speakerXHandle
                  ? "What topic or question would you like covered on this episode?"
                  : "What topic or question would you like the podcast to cover?"}
              </Text>
              <Textarea
                placeholder="e.g., AI Safety & Alignment or What's your biggest regret?"
                value={suggestionText}
                onChange={(e) => setSuggestionText(e.target.value)}
                className={cn(
                  "min-h-[80px]",
                  isDark
                    ? "bg-dld-white/[0.04] border-dld-white/10 text-white placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                    : "bg-gray-50 dark:bg-gray-900"
                )}
              />
            </div>

            {/* Recommendations Section - Below input */}
            {isLoadingRecs ? (
              <div className="space-y-2">
                <Text variant="bodyS" className={isDark ? "text-gray-500" : "text-gray-500 dark:text-gray-400"}>
                  Suggested for you:
                </Text>
                <div className="flex flex-col gap-2">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className={cn(
                        "px-3 py-2 rounded-lg border animate-pulse",
                        isDark ? "border-dld-white/10" : "border-gray-200 dark:border-gray-700"
                      )}
                    >
                      <div className={cn(
                        "h-4 rounded w-3/4",
                        isDark ? "bg-dld-white/[0.08]" : "bg-gray-200 dark:bg-gray-700"
                      )} />
                    </div>
                  ))}
                </div>
              </div>
            ) : recommendations.length > 0 ? (
              <div className="space-y-2">
                <Text variant="bodyS" className={isDark ? "text-gray-500" : "text-gray-500 dark:text-gray-400"}>
                  Suggested for you:
                </Text>
                <div className="flex flex-col gap-2">
                  {recommendations.map((rec, i) => (
                    <button
                      key={i}
                      onClick={() => setSuggestionText(rec.text)}
                      className={cn(
                        "px-3 py-2 text-sm rounded-lg border text-left transition-all",
                        isDark
                          ? "border-dld-white/10 text-gray-300 hover:border-dld-violet/40 hover:bg-dld-violet/5"
                          : "border-gray-200 dark:border-gray-700 hover:border-dld-gold2 hover:bg-dld-gold2/5",
                        suggestionText === rec.text && (isDark
                          ? "border-dld-violet/50 bg-dld-violet/10"
                          : "border-dld-gold2 bg-dld-gold2/10"
                        )
                      )}
                    >
                      <span className="mr-2">{rec.type === "question" ? "?" : "💡"}</span>
                      {rec.text}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Why field - only show after user starts typing */}
            <AnimatePresence>
              {suggestionText.trim() && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                >
                  <Text variant="bodyS" className={cn(
                    "mb-2",
                    isDark ? "text-gray-400" : "text-gray-600 dark:text-gray-400"
                  )}>
                    Why do you want this discussed? (optional)
                  </Text>
                  <Textarea
                    placeholder="What makes this important to you?"
                    value={suggestionReason}
                    onChange={(e) => setSuggestionReason(e.target.value)}
                    className={cn(
                      "min-h-[60px]",
                      isDark
                        ? "bg-dld-white/[0.04] border-dld-white/10 text-white placeholder:text-gray-500 focus-visible:ring-dld-violet/50"
                        : "bg-gray-50 dark:bg-gray-900"
                    )}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Submit button */}
            <div className="flex flex-col items-center gap-2 pt-2">
              <DLDButton
                variant="primary"
                onClick={handleSubmitUnified}
                disabled={!suggestionText.trim() || isSubmittingUnified}
                className="w-full"
              >
                {isSubmittingUnified ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Submitting...
                  </>
                ) : (
                  "Submit"
                )}
              </DLDButton>
              <button
                onClick={() => {
                  setShowUnifiedDialog(false);
                  if (directCreateMode) onOpenChange(false);
                }}
                className={cn(
                  "text-sm transition-colors",
                  isDark ? "text-gray-500 hover:text-white" : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                )}
              >
                Cancel
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
});

AtomicTopics.displayName = "AtomicTopics";

export default AtomicTopics;
