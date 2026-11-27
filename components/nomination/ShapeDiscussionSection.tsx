"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { Lightbulb, HelpCircle, ChevronUp, ChevronDown, MoreHorizontal, Pencil, Trash2, Share2, Star } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { AtomicTopics } from "@/components/AtomicTopics";
import ShareTopicModal from "@/components/prototypes/ShareTopicModal";
import { useTopicsInfinite } from "@/hooks/useTopicsInfinite";
import type { TopicSortOption } from "@/hooks/useTopics";
import { useAccessToken } from "@/hooks/useAccessToken";
import {
  TopicsQuestionsReview,
  type TopicQuestionRow,
} from "@/components/admin/seedNomination/reviews/TopicsQuestionsReview";
import { useAutoSeedMissingInfo } from "@/hooks/useAutoSeedMissingInfo";
import { useAuthState } from "@/hooks/useAuthState";
import { getAuthLevel } from "@/utils/userStorage";
import type { Topic } from "@/interfaces/podcast";
import type { Question, TopicBadge } from "./nom-types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/utils/utils";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { SectionSeedDialog } from "@/components/admin/SectionSeedDialog";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import { profileUrl } from "@/lib/seo/profileUrl";
import { TOPICS_PAGE_SIZE } from "@/lib/podcast/defaults";
import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";

// Fetcher for profile search
const profileFetcher = (url: string) => fetch(url).then((res) => res.json());

// Speaker info type for display names
interface SpeakerInfo {
  displayName: string;
  xHandle: string;
}

interface PrefetchedTopicHandlers {
  upvoteTopic: (topicId: string) => Promise<boolean>;
  removeVote: (topicId: string) => Promise<boolean>;
  upvoteQuestion: (topicId: string) => Promise<boolean>;
  removeQuestionVote: (topicId: string) => Promise<boolean>;
  editTopic: (
    topicId: string,
    data: { title: string; description?: string | null }
  ) => Promise<Topic | null>;
  deleteTopic: (topicId: string) => Promise<boolean>;
  editQuestion: (
    topicId: string,
    data: { title: string; description?: string | null }
  ) => Promise<Topic | null>;
  deleteQuestion: (topicId: string) => Promise<boolean>;
  mutateStatements: () => void;
  mutateQuestions: () => void;
}

interface PrefetchedTopicData {
  statements: Topic[];
  questions: Topic[];
  isLoadingStatements: boolean;
  isLoadingQuestions: boolean;
  isVoting: boolean;
  handlers: PrefetchedTopicHandlers;
}

interface ShapeDiscussionSectionProps {
  questions: Question[];
  topics: TopicBadge[];
  newQuestion: string;
  onNewQuestionChange: (value: string) => void;
  onAskQuestion: () => void;
  onAskStepComplete?: () => void;
  podcastId?: string;
  podcastSlug?: string;
  podcastName?: string;
  speakerXHandle?: string;
  /** Canonical speaker identity; threaded to AtomicTopics/useTopics so an
   *  X-less speaker's topics load and can be submitted. */
  speakerProfileId?: string;
  hasVotedForGuest?: boolean;
  guestName?: string;
  onAuthRequired?: () => void;
  onAutoVoteForGuest?: () => Promise<void>;
  isAdmin?: boolean;
  /** Context for AI recommendations - hook text */
  hook?: string;
  /** Context for AI recommendations - why this matters text */
  whyThisMatters?: string;
  /** Custom section title (default: "Shape What Gets Discussed") */
  title?: string;
  /** Per-nomination admin override title (wins over title) */
  customTitle?: string;
  /** Callback to save a new heading; receives null to clear */
  onSaveHeading?: (next: string | null) => void;
  /** Callback to reset heading to default */
  onResetHeading?: () => void;
  /** Custom section subtitle */
  subtitle?: string;
  /** Per-nomination admin override subtitle (wins over subtitle) */
  customSubtitle?: string;
  /** Callback to save a new subheading; receives null to clear */
  onSaveSubtitle?: (next: string | null) => void;
  /** Callback to reset subheading to default */
  onResetSubtitle?: () => void;
  /** Use compact card styling for aggregated views */
  compact?: boolean;
  /**
   * "airy" (the nomination page, Brian 2026-09-26, from the airy prototype): a segmented tab
   * control, numbered rows on hairlines, the question at reading size, and the upvote as a
   * pill on the right. Every behaviour is the same; the podcast pages keep "default".
   */
  variant?: "default" | "airy";
  /** Show speaker names on cards (useful for podcast-wide mode) */
  showSpeakerNames?: boolean;
  /** Default sort order (default: "most_recent") */
  defaultSort?: "most_recent" | "most_upvoted";
  /** Podcast image URL for share modal */
  podcastImageUrl?: string;
  /** Optional data/handlers from parent to avoid duplicate useTopics requests on guest pages */
  prefetchedTopicData?: PrefetchedTopicData;
  /** If provided, topic share buttons call this instead of opening the internal ShareTopicModal */
  onShareTopic?: (topic: Topic, type: "topic" | "question") => void;
  /** If provided, the "Suggest a topic" button calls this instead of opening the internal AtomicTopics modal */
  onSuggestTopic?: () => void;
  /** Increment to programmatically open the create topic/question dialog */
  openCreateTrigger?: number;
  /** Emits the combined topic + question count so parents (e.g. podcast hero stats) can mirror it. */
  onTotalCountChange?: (count: number) => void;
  /** Admin-only: opens a bulk-paste modal (e.g. paste Claude-generated JSON of topics/questions). Adds an entry to the admin pencil dropdown. */
  onPasteFromClaude?: () => void;
  /** Suppress the section's own top divider when the parent already provides one (e.g. V3PodcastPage). */
  noTopBorder?: boolean;
  /**
   * The caller's own read on whether the relevant subject (the nomination's tags in
   * guest mode, or the podcast's categories+tags in podcast-wide mode) already looks
   * complete — computed from data the caller already has. Forwarded to
   * useAutoSeedMissingInfo so a page that already knows there's nothing to backfill
   * doesn't fire an extra request just to confirm it. Defaults to `true`.
   */
  taxonomyLikelySatisfied?: boolean;
}

type TabType = "all" | "topics" | "questions" | "featured";

// Pagination: each tab starts with this many items visible; "Show more" reveals
// another PAGE_SIZE. Mirrors the chunked reveal used by V3TopicsQuestions.
const INITIAL_PAGE_SIZE = 3;
const PAGE_SIZE = 3;

const BASE_TABS: { key: TabType; label: string; icon: React.ReactNode }[] = [
  { key: "featured", label: "Featured", icon: <Star className="w-4 h-4" /> },
  { key: "all", label: "All", icon: null },
  { key: "topics", label: "Topics", icon: <Lightbulb className="w-4 h-4" /> },
  { key: "questions", label: "Questions", icon: <HelpCircle className="w-4 h-4" /> },
];

export const ShapeDiscussionSection = React.forwardRef<HTMLElement, ShapeDiscussionSectionProps>(
  function ShapeDiscussionSection({
    onAskStepComplete,
    podcastId,
    podcastSlug,
    podcastName,
    speakerXHandle,
    speakerProfileId,
    hasVotedForGuest,
    guestName,
    onAuthRequired,
    onAutoVoteForGuest,
    isAdmin = false,
    hook,
    whyThisMatters,
    title,
    customTitle,
    onSaveHeading,
    onResetHeading,
    subtitle,
    customSubtitle,
    onSaveSubtitle,
    onResetSubtitle,
    compact = false,
    variant = "default",
    showSpeakerNames = false,
    defaultSort = "most_recent",
    podcastImageUrl,
    prefetchedTopicData,
    onShareTopic,
    onSuggestTopic,
    openCreateTrigger,
    onTotalCountChange,
    onPasteFromClaude,
    noTopBorder = false,
    taxonomyLikelySatisfied = true,
  }, ref) {
    // Determine if we're in guest-specific mode (vs podcast-wide aggregation)
    const isGuestMode = !!speakerXHandle;
    const usePrefetchedTopicData = Boolean(prefetchedTopicData && isGuestMode);
    const { userSignedIn, userInfo } = useAuthState();
    const { accessToken } = useAccessToken();
    const headingRef = useRef<EditableSectionHeadingHandle>(null);
    const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
    const [activeTab, setActiveTab] = useState<TabType>("all");
    const [directCreateMode, setDirectCreateMode] = useState<boolean>(false);
    const [sortBy, setSortBy] = useState<"most_recent" | "most_upvoted">(defaultSort);
    // Independent pagination per tab — each tab remembers how many items it
    // has revealed so switching tabs doesn't collapse the other.
    const [visibleCounts, setVisibleCounts] = useState<Record<TabType, number>>({
      all: INITIAL_PAGE_SIZE,
      topics: INITIAL_PAGE_SIZE,
      questions: INITIAL_PAGE_SIZE,
      featured: INITIAL_PAGE_SIZE,
    });
    const topicSortBy: TopicSortOption = sortBy;
    const questionSortBy: TopicSortOption = sortBy;

    // Open create dialog when parent increments openCreateTrigger
    React.useEffect(() => {
      if (openCreateTrigger && openCreateTrigger > 0) {
        setDirectCreateMode(true);
      }
    }, [openCreateTrigger]);

    // Share modal state
    const [shareModalOpen, setShareModalOpen] = useState(false);
    const [selectedTopicForShare, setSelectedTopicForShare] = useState<{ topic: Topic; type: "topic" | "question" } | null>(null);

    // Admin seed dialog state
    const [seedOpen, setSeedOpen] = useState(false);
    const canUseSeedDialog = Boolean(isAdmin && podcastId && speakerXHandle && podcastName);

    // Use the real topics hook for data — TanStack useInfiniteQuery, keyed via
    // lib/queryKeys.ts's topicsKeys.list(). On the podcast-wide page (no
    // speakerXHandle) getServerSideProps seeds this exact key with the bundle's
    // merged topics, so first paint reads straight from the hydrated cache
    // instead of an empty state. The seed lands on the `sortBy` the page passes
    // as defaultSort ("most_upvoted"); switching the sort dropdown moves to a
    // different cache entry, which fetches on its own — as it should.
    //
    // ONE query, no `type` filter, backs "All" (and "Featured", a filter over
    // the same rows) — get_topics_with_stats' p_type defaults to NULL, i.e. both
    // types merged and ordered together, exactly what "All" shows. This is its
    // own cache entry, not a client-side merge of two per-type queries, so it is
    // what getServerSideProps seeds and what page 2 continues.
    const {
      topics: allTopicsDataInternal,
      totalCount: allTotalCountInternal,
      isLoading: isLoadingAllInternal,
      upvoteTopic: upvoteAllInternal,
      removeVote: removeVoteAllInternal,
      isVoting: isVotingAllInternal,
      editTopic: editAllInternal,
      deleteTopic: deleteAllInternal,
      toggleFeature: toggleFeatureAllInternal,
      refetch: mutateAllInternal,
      hasNextPage: hasNextAllInternal,
      isFetchingNextPage: isFetchingNextAllInternal,
      fetchNextPage: fetchNextAllPageInternal,
    } = useTopicsInfinite({
      podcastId: podcastId ?? "",
      speakerXHandle,
      speakerProfileId,
      sort: topicSortBy,
      // Shared with the podcast page's SSR seed (it forwards this same constant
      // to get_podcast_page_bundle as p_limits.topics) — page 1 comes from that
      // seed and page 2 is requested at this limit, so the two must be one number.
      limit: TOPICS_PAGE_SIZE,
      enabled: !!podcastId && !usePrefetchedTopicData,
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
    });

    // Per-type queries — LAZY. `enabled` only turns on once the matching tab is
    // actually active, so a visitor who never opens "Topics" or "Questions"
    // never fires either request; once fetched, react-query keeps the entry
    // cached (its normal gcTime) so re-opening a tab doesn't refetch until
    // staleTime elapses. When speakerXHandle is not provided this is podcast-
    // wide aggregated mode, same as the merged query above.
    const {
      topics: statementsDataInternal,
      totalCount: statementsTotalCountInternal,
      isLoading: isLoadingStatementsInternal,
      upvoteTopic: upvoteTopicInternal,
      removeVote: removeVoteInternal,
      isVoting: isVotingStatementsInternal,
      editTopic: editTopicInternal,
      deleteTopic: deleteTopicInternal,
      toggleFeature: toggleFeatureStatementsInternal,
      refetch: mutateStatementsInternal,
      hasNextPage: hasNextStatementsInternal,
      isFetchingNextPage: isFetchingNextStatementsInternal,
      fetchNextPage: fetchNextStatementsPageInternal,
    } = useTopicsInfinite({
      podcastId: podcastId ?? "",
      speakerXHandle,
      speakerProfileId,
      type: "statement",
      sort: topicSortBy,
      limit: TOPICS_PAGE_SIZE,
      enabled: !!podcastId && !usePrefetchedTopicData && activeTab === "topics",
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
    });

    const {
      topics: questionsDataInternal,
      totalCount: questionsTotalCountInternal,
      isLoading: isLoadingQuestionsInternal,
      upvoteTopic: upvoteQuestionInternal,
      removeVote: removeQuestionVoteInternal,
      isVoting: isVotingQuestionsInternal,
      editTopic: editQuestionInternal,
      deleteTopic: deleteQuestionInternal,
      toggleFeature: toggleFeatureQuestionsInternal,
      refetch: mutateQuestionsInternal,
      hasNextPage: hasNextQuestionsInternal,
      isFetchingNextPage: isFetchingNextQuestionsInternal,
      fetchNextPage: fetchNextQuestionsPageInternal,
    } = useTopicsInfinite({
      podcastId: podcastId ?? "",
      speakerXHandle,
      speakerProfileId,
      type: "question",
      sort: questionSortBy,
      limit: TOPICS_PAGE_SIZE,
      enabled: !!podcastId && !usePrefetchedTopicData && activeTab === "questions",
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: true,
    });

    // "All"/"Featured" read/write the merged query in podcast-wide mode; guest
    // (prefetched) pages have no third cache entry, so they merge the two
    // prefetched arrays client-side, same as "All" used to be computed for
    // everyone before this migration.
    const allTopicsData = usePrefetchedTopicData
      ? [...prefetchedTopicData!.statements, ...prefetchedTopicData!.questions]
      : allTopicsDataInternal;
    const statementsData = usePrefetchedTopicData
      ? prefetchedTopicData!.statements
      : statementsDataInternal;
    const questionsData = usePrefetchedTopicData
      ? prefetchedTopicData!.questions
      : questionsDataInternal;
    const isLoadingAll = usePrefetchedTopicData
      ? prefetchedTopicData!.isLoadingStatements || prefetchedTopicData!.isLoadingQuestions
      : isLoadingAllInternal;
    const isLoadingStatements = usePrefetchedTopicData
      ? prefetchedTopicData!.isLoadingStatements
      : isLoadingStatementsInternal;
    const isLoadingQuestions = usePrefetchedTopicData
      ? prefetchedTopicData!.isLoadingQuestions
      : isLoadingQuestionsInternal;
    const isVoting = usePrefetchedTopicData
      ? prefetchedTopicData!.isVoting
      : isVotingAllInternal || isVotingStatementsInternal || isVotingQuestionsInternal;
    const upvoteTopic = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.upvoteTopic
      : upvoteTopicInternal;
    const removeVote = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.removeVote
      : removeVoteInternal;
    const upvoteQuestion = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.upvoteQuestion
      : upvoteQuestionInternal;
    const removeQuestionVote = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.removeQuestionVote
      : removeQuestionVoteInternal;
    const editTopic = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.editTopic
      : editTopicInternal;
    const deleteTopic = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.deleteTopic
      : deleteTopicInternal;
    const editQuestion = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.editQuestion
      : editQuestionInternal;
    const deleteQuestion = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.deleteQuestion
      : deleteQuestionInternal;
    const mutateStatements = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.mutateStatements
      : mutateStatementsInternal;
    const mutateQuestions = usePrefetchedTopicData
      ? prefetchedTopicData!.handlers.mutateQuestions
      : mutateQuestionsInternal;
    // No prefetched equivalent — guest pages merge statements+questions
    // client-side (above) and have no third cache entry to refetch.
    const mutateAll = usePrefetchedTopicData ? undefined : mutateAllInternal;
    // Real server pagination — absent in prefetched (guest) mode, which has no
    // useTopicsInfinite backing it. "Show more" falls back to pure client-side
    // reveal there, same as before this migration.
    const hasNextAll = usePrefetchedTopicData ? false : hasNextAllInternal;
    const isFetchingNextAll = usePrefetchedTopicData ? false : isFetchingNextAllInternal;
    const hasNextStatements = usePrefetchedTopicData ? false : hasNextStatementsInternal;
    const hasNextQuestions = usePrefetchedTopicData ? false : hasNextQuestionsInternal;
    const isFetchingNextStatements = usePrefetchedTopicData ? false : isFetchingNextStatementsInternal;
    const isFetchingNextQuestions = usePrefetchedTopicData ? false : isFetchingNextQuestionsInternal;

    // Per-tab {data, mutations} bundle for the podcast-wide (non-prefetched)
    // path — "All"/"Featured" read/write the merged query (one cache entry
    // covering both types); "Topics"/"Questions" are their own per-type
    // queries. Routing by ACTIVE TAB (not item type) matters because a topic
    // can exist in the merged cache before its per-type tab has ever been
    // opened (lazy) — routing by item type alone would optimistically update
    // an empty, not-yet-fetched per-type cache while the visible "All" list
    // stays stale. Only meaningful when !usePrefetchedTopicData; callers guard
    // that themselves (guest mode keeps its own type-based routing, below).
    const bundleForActiveTab = () => {
      if (activeTab === "topics") {
        return {
          data: statementsData,
          upvote: upvoteTopicInternal,
          removeVote: removeVoteInternal,
          edit: editTopicInternal,
          del: deleteTopicInternal,
          toggleFeature: toggleFeatureStatementsInternal,
        };
      }
      if (activeTab === "questions") {
        return {
          data: questionsData,
          upvote: upvoteQuestionInternal,
          removeVote: removeQuestionVoteInternal,
          edit: editQuestionInternal,
          del: deleteQuestionInternal,
          toggleFeature: toggleFeatureQuestionsInternal,
        };
      }
      // "all" and "featured"
      return {
        data: allTopicsData,
        upvote: upvoteAllInternal,
        removeVote: removeVoteAllInternal,
        edit: editAllInternal,
        del: deleteAllInternal,
        toggleFeature: toggleFeatureAllInternal,
      };
    };

    // Surface the true podcast-wide topic+question total to the parent (e.g.
    // podcast page hero stats) — the merged query's own totalCount, not the
    // loaded-so-far array length (which undercounts once the per-type lists
    // are lazy). Guest (prefetched) mode has no such total, so it keeps the
    // old loaded-length sum.
    useEffect(() => {
      if (!onTotalCountChange) return;
      onTotalCountChange(
        usePrefetchedTopicData ? statementsData.length + questionsData.length : allTotalCountInternal
      );
    }, [usePrefetchedTopicData, statementsData.length, questionsData.length, allTotalCountInternal, onTotalCountChange]);

    // Seed AI topics (and, when the caller says the subject's taxonomy might be
    // incomplete, categories/tags alongside them) on mount. The hook short-circuits
    // when nothing looks missing, uses a ref so React strict mode and re-renders never
    // double-fire, and retries with exponential backoff on failure. The API itself
    // dedupes concurrent requests across visitors.
    //
    // Sourced from the merged ("all") query, not the lazy per-type ones — those
    // are empty until their tab is opened, which would make this look like
    // there's nothing seeded yet on every load and re-trigger unnecessarily.
    const existingTopicsForSeed = useMemo(() => allTopicsData, [allTopicsData]);
    useAutoSeedMissingInfo({
      podcastId,
      speakerXHandle,
      podcastName,
      guestName,
      existingTopics: existingTopicsForSeed,
      isLoadingExisting: isLoadingAll,
      taxonomyLikelySatisfied,
      onResolved: ({ seeded, alreadySeeded }) => {
        if (seeded || alreadySeeded) {
          mutateStatements();
          mutateQuestions();
          mutateAll?.();
        }
      },
    });

    // In podcast-wide mode, fetch speaker profiles for display names. Reads
    // from all three sources (merged + whichever per-type tabs happen to be
    // loaded) so a handle only present in a lazily-loaded per-type page still
    // resolves.
    const uniqueSpeakerHandles = useMemo(() => {
      if (isGuestMode) return []; // Don't need to fetch in guest mode
      const handles = new Set<string>();
      [...allTopicsData, ...statementsData, ...questionsData].forEach((topic) => {
        if (topic.speaker_x_handle) {
          handles.add(topic.speaker_x_handle.replace(/^@/, "").toLowerCase());
        }
      });
      return Array.from(handles);
    }, [isGuestMode, allTopicsData, statementsData, questionsData]);

    const profilesKey = uniqueSpeakerHandles.length > 0
      ? `profiles:${uniqueSpeakerHandles.sort().join(",")}`
      : null;

    const { data: profilesData } = useSWR(
      profilesKey,
      async () => {
        const results = await Promise.all(
          uniqueSpeakerHandles.map((handle) =>
            profileFetcher(`/api/v2/profiles/search?x_handle=@${handle}&skipAutoCreate=true`)
          )
        );
        return results.flatMap((r) => r.data || []);
      },
      { revalidateOnFocus: false }
    );

    // Create speaker lookup map from fetched profiles
    const speakerMap = useMemo(() => {
      const map = new Map<string, SpeakerInfo>();
      (profilesData || []).forEach((profile: any) => {
        if (profile.x_handle) {
          const normalizedHandle = profile.x_handle.replace(/^@/, "").toLowerCase();
          const displayName = [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.x_handle;
          map.set(normalizedHandle, {
            displayName,
            xHandle: profile.x_handle,
          });
        }
      });
      return map;
    }, [profilesData]);

    // Unified handler for adding topics or questions
    const handleAddTopicOrQuestion = () => {
      if (!userSignedIn) {
        onAuthRequired?.();
        return;
      }

      if (onSuggestTopic) {
        onSuggestTopic();
        return;
      }

      if (podcastId) {
        setDirectCreateMode(true);
      }
    };

    const handleAtomicTopicsComplete = () => {
      onAskStepComplete?.();
    };

    const handleUpvote = async (id: string, type: "topic" | "question") => {
      // Upvoting writes content, which the topic-votes endpoint only accepts
      // from a deep account. Shallow (email-only) sessions can't satisfy it, so
      // route them to the auth dialog instead of letting the vote 401 and the
      // optimistic count roll back.
      if (getAuthLevel(userInfo) !== "deep") {
        onAuthRequired?.();
        return;
      }

      if (usePrefetchedTopicData) {
        // Guest mode: two prefetched arrays, so routing is by item TYPE.
        if (type === "topic") {
          const topic = statementsData.find(t => t.id === id);
          if (topic?.creator_id === userInfo?.id) return; // Can't vote on your own topic
        } else {
          const question = questionsData.find(q => q.id === id);
          if (question?.creator_id === userInfo?.id) return; // Can't vote on your own question
        }

        if (isGuestMode && !hasVotedForGuest && onAutoVoteForGuest) {
          try {
            await onAutoVoteForGuest();
          } catch (error) {
            console.error("Failed to auto-vote for guest:", error);
          }
        }

        if (type === "topic") {
          const topic = statementsData.find(t => t.id === id);
          if (topic?.has_voted) {
            await removeVote(id);
          } else {
            await upvoteTopic(id);
            onAskStepComplete?.();
            if (topic) handleShare(topic, "topic");
          }
        } else {
          const question = questionsData.find(q => q.id === id);
          if (question?.has_voted) {
            await removeQuestionVote(id);
          } else {
            await upvoteQuestion(id);
            onAskStepComplete?.();
            if (question) handleShare(question, "question");
          }
        }
        return;
      }

      // Podcast-wide (non-prefetched): route by ACTIVE TAB — see
      // bundleForActiveTab's comment for why item type alone isn't enough once
      // the per-type queries are lazy.
      const bundle = bundleForActiveTab();
      const item = bundle.data.find((t) => t.id === id);
      if (item?.creator_id === userInfo?.id) {
        return; // Can't vote on your own topic/question
      }

      // A selected-nomination V2 view can still reach here in guest mode
      // without prefetchedTopicData (see PodcastPageV2/DwarkeshPodcastPage) —
      // keep the auto-vote-for-guest behavior regardless of which bundle backs
      // the current tab.
      if (isGuestMode && !hasVotedForGuest && onAutoVoteForGuest) {
        try {
          await onAutoVoteForGuest();
        } catch (error) {
          console.error("Failed to auto-vote for guest:", error);
        }
      }

      if (item?.has_voted) {
        await bundle.removeVote(id);
      } else {
        await bundle.upvote(id);
        onAskStepComplete?.();
        if (item) handleShare(item, type);
      }
    };

    const handleEdit = async (id: string, type: "topic" | "question", data: { title: string; description?: string | null }) => {
      if (!userSignedIn) {
        onAuthRequired?.();
        return null;
      }
      if (usePrefetchedTopicData) {
        return type === "topic" ? editTopic(id, data) : editQuestion(id, data);
      }
      return bundleForActiveTab().edit(id, data);
    };

    const handleDelete = async (id: string, type: "topic" | "question") => {
      if (!userSignedIn) {
        onAuthRequired?.();
        return false;
      }
      if (usePrefetchedTopicData) {
        return type === "topic" ? deleteTopic(id) : deleteQuestion(id);
      }
      return bundleForActiveTab().del(id);
    };

    const handleShare = (topic: Topic, type: "topic" | "question") => {
      if (onShareTopic) {
        onShareTopic(topic, type);
        return;
      }
      setSelectedTopicForShare({ topic, type });
      setShareModalOpen(true);
    };

    const handleFeature = async (id: string, type: "topic" | "question") => {
      // Compute the next featured state from current data so the optimistic
      // update matches what the server will toggle to.
      const currentList = usePrefetchedTopicData
        ? (type === "topic" ? statementsData : questionsData)
        : bundleForActiveTab().data;
      const currentItem = currentList.find((t) => t.id === id);
      const nextFeatured = !currentItem?.is_featured;

      if (usePrefetchedTopicData) {
        // Guest mode has no useTopicsInfinite backing it (prefetchedTopicData
        // comes from the parent) — keep the legacy manual optimistic flow there.
        const mutate = (type === "topic" ? mutateStatements : mutateQuestions) as unknown as (
          updater?: any,
          options?: any
        ) => Promise<any> | void;
        const applyFeatured = (value: boolean) =>
          mutate(
            (current: any) => {
              if (!current?.data?.topics) return current;
              return {
                ...current,
                data: {
                  ...current.data,
                  topics: current.data.topics.map((t: any) =>
                    t.id === id ? { ...t, is_featured: value } : t
                  ),
                },
              };
            },
            { revalidate: false }
          );

        applyFeatured(nextFeatured);
        toast.success(nextFeatured ? "Featured" : "Unfeatured");
        try {
          const { getFEAccessToken } = await import("@/utils/auth");
          const accessToken = await getFEAccessToken();
          const res = await fetch(`/api/v2/topics/${id}/feature`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
          });
          if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.message || errorData.error || "Failed to toggle feature");
          }
          mutate();
        } catch (error) {
          console.error("Error featuring topic:", error);
          applyFeatured(!nextFeatured);
          toast.error(nextFeatured ? "Failed to feature" : "Failed to unfeature");
        }
        return;
      }

      await bundleForActiveTab().toggleFeature(id, nextFeatured);
    };

    // Handler for when user creates or upvotes via AtomicTopics modal
    const handleTopicEngagement = (topic: Topic, type: "topic" | "question", action: "create" | "upvote") => {
      onAskStepComplete?.();
      // Refresh the data to show the new topic/question
      if (type === "topic") {
        mutateStatements();
      } else {
        mutateQuestions();
      }
      // And the merged "All"/"Featured" query, so a newly created/upvoted item
      // shows up there too without waiting for staleTime/focus revalidation.
      mutateAll?.();
      // Trigger share modal after creating or upvoting
      handleShare(topic, type);
    };

    const getShareUrl = () => {
      if (!selectedTopicForShare || !podcastSlug) return "";
      if (speakerXHandle) {
        const cleanHandle = speakerXHandle.replace(/^@/, "");
        return `https://dlogos.xyz/podcasts/${podcastSlug}/guests/${cleanHandle}?topic=${selectedTopicForShare.topic.id}`;
      }
      return `https://dlogos.xyz/podcasts/${podcastSlug}?topic=${selectedTopicForShare.topic.id}`;
    };

    const sortBySelection = (a: Topic, b: Topic) => {
      if (sortBy === "most_upvoted") {
        return (b.votes_count || 0) - (a.votes_count || 0);
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    };

    const sortedStatementsData = [...statementsData].sort(sortBySelection);
    const sortedQuestionsData = [...questionsData].sort(sortBySelection);

    // "All" is its own merged (both-types) query now, not a client-side concat
    // of the two per-type lists above (those are lazy and may not even be
    // loaded). Tag each row with `_type`, derived from its own `type` field, so
    // the card renderer/upvote handlers still get "topic" | "question".
    const sortedAllData = [...allTopicsData]
      .sort(sortBySelection)
      .map((t) => ({ ...t, _type: t.type === "question" ? ("question" as const) : ("topic" as const) }));

    // Check if there are any featured items
    const featuredData = sortedAllData.filter(item => item.is_featured);
    const hasFeaturedItems = featuredData.length > 0;

    // Show featured tab only if admin OR there are featured items
    const showFeaturedTab = isAdmin || hasFeaturedItems;
    const visibleTabs = BASE_TABS.filter(tab => tab.key !== "featured" || showFeaturedTab);

    const rawCurrentData =
      activeTab === "all"
        ? sortedAllData
        : activeTab === "featured"
          ? featuredData
          : activeTab === "topics"
            ? sortedStatementsData
            : sortedQuestionsData;

    // The initial slice of INITIAL_PAGE_SIZE (3) therefore fills with user
    // content first and only falls back to AI-suggested when fewer than 3
    const currentData = [
      ...rawCurrentData.filter((item) => item.source !== "ai"),
      ...rawCurrentData.filter((item) => item.source === "ai"),
    ];
    const isLoading = activeTab === "all" || activeTab === "featured" ? isLoadingAll : activeTab === "topics" ? isLoadingStatements : isLoadingQuestions;
    const currentType = activeTab === "topics" ? "topic" : activeTab === "questions" ? "question" : null;

    // Tab-label counts. "All" uses the merged query's true totalCount (the
    // podcast-wide combined total, not just what's loaded so far). The
    // per-type counts use each lazy query's own true total once it has been
    // fetched (i.e. that tab has been opened); until then they fall back to
    // counting rows of that type within the already-loaded merged page — no
    // extra fetch, just a same-caliber estimate as what "All" already shows,
    // sharpening to the real number the moment the tab opens.
    const allCount = usePrefetchedTopicData ? sortedAllData.length : allTotalCountInternal;
    const statementsCount = usePrefetchedTopicData
      ? statementsData.length
      : statementsData.length > 0
        ? statementsTotalCountInternal
        : sortedAllData.filter((t) => t.type !== "question").length;
    const questionsCount = usePrefetchedTopicData
      ? questionsData.length
      : questionsData.length > 0
        ? questionsTotalCountInternal
        : sortedAllData.filter((t) => t.type === "question").length;

    return (
      <div
        id="shape"
        ref={ref as React.Ref<HTMLDivElement>}
        className={cn(
          "scroll-mt-24",
          !noTopBorder && "pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10"
        )}
      >
        <V3SectionHeader
          title={title || "Shape What Gets Discussed"}
          collapsible={false}
          subtitle={
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle={subtitle || "Suggest topics and questions you want covered"}
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
          }
          titleNode={(isStuck) => (
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle={title || "Shape What Gets Discussed"}
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
          )}
          rightContent={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAddTopicOrQuestion}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 inline-flex items-center gap-1.5"
              >
                <Lightbulb className="w-4 h-4" />
                Suggest a topic or question
              </button>
              {(canUseSeedDialog || onSaveHeading || onSaveSubtitle || (isAdmin && onPasteFromClaude)) && (
                <AdminSectionControls
                  isAdmin={true}
                  onEditHeading={
                    onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                  }
                  onResetHeading={onResetHeading}
                  onEditSubheading={
                    onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                  }
                  onResetSubheading={onResetSubtitle}
                  onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
                  onPasteFromClaude={isAdmin ? onPasteFromClaude : undefined}
                />
              )}
            </div>
          }
        >

        {variant === "airy" ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Topics and questions"
              className="inline-flex max-w-full overflow-x-auto rounded-xl bg-[#342249]/[0.06] p-1 scrollbar-hide dark:bg-white/[0.06]"
            >
              {visibleTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet ${
                    activeTab === tab.key
                      ? "bg-[#fdfaf5] text-dld-ink shadow-[0_1px_2px_rgba(52,34,73,0.12)] dark:bg-white/10 dark:text-white"
                      : "text-dld-ink/55 hover:text-dld-ink dark:text-white/55 dark:hover:text-white"
                  }`}
                >
                  {tab.label}
                  <span className="ml-1.5 tabular-nums opacity-60">
                    {tab.key === "all" ? allCount : tab.key === "featured" ? featuredData.length : tab.key === "topics" ? statementsCount : questionsCount}
                  </span>
                </button>
              ))}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 text-[14px] text-dld-ink/60 transition-colors hover:text-dld-ink dark:text-white/60 dark:hover:text-white">
                  {sortBy === "most_recent" ? "Most recent" : "Most upvoted"}
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setSortBy("most_recent")}>
                  Most recent
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortBy("most_upvoted")}>
                  Most upvoted
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
        /* Underline Tabs with Sort */
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between border-b border-[#342249]/10 dark:border-dld-white/10 mb-6">
          {/* Tabs - scrollable on mobile */}
          <div className="flex gap-6 sm:gap-8 overflow-x-auto scrollbar-hide -mb-px">
            {visibleTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`pb-3 sm:pb-4 text-sm font-medium transition-colors relative flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === tab.key
                    ? "text-gray-900 dark:text-white"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300"
                }`}
              >
                {tab.icon}
                {tab.label}
                <span className="text-xs text-gray-400 dark:text-gray-500">
                  ({tab.key === "all" ? allCount : tab.key === "featured" ? featuredData.length : tab.key === "topics" ? statementsCount : questionsCount})
                </span>
                {activeTab === tab.key && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gray-900 dark:bg-white" />
                )}
              </button>
            ))}
          </div>

          {/* Sort Dropdown */}
          <div className="flex justify-end py-2 sm:py-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors sm:pb-4">
                  {sortBy === "most_recent" ? "Recent" : "Top"}
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setSortBy("most_recent")}>
                  Recent
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSortBy("most_upvoted")}>
                  Top votes
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        )}

        {/* Content */}
        <div className="space-y-1">
          {isLoading ? (
            <div className="py-16 text-center">
              <div className="flex items-center justify-center space-x-2">
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
                <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
              </div>
            </div>
          ) : currentData.length === 0 ? (
            <div className="py-16 text-center">
              {activeTab === "featured" ? (
                <Star className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
              ) : activeTab === "topics" ? (
                <Lightbulb className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
              ) : (
                <HelpCircle className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
              )}
              <p className="text-gray-500 dark:text-gray-400 mb-4">
                {activeTab === "featured" ? "No featured items yet" : activeTab === "all" ? "No topics or questions yet" : `No ${activeTab} yet`}
              </p>
              <p className="text-sm text-gray-400 dark:text-gray-500">
                {activeTab === "featured"
                  ? "Featured topics and questions will appear here"
                  : activeTab === "all"
                    ? "Be the first to suggest a topic or ask a question for this dialogue"
                    : `Be the first to ${activeTab === "topics" ? "suggest a topic" : "ask a question"} for this dialogue`}
              </p>
            </div>
          ) : (() => {
            const isSuggested = (item: any) => item.source === "ai" && (item.votes_count || 0) === 0;
            // Apply pagination to the current tab's list. Clamp the stored
            // visibleCount against the live list length so button state stays
            // accurate when items are added, deleted, or filtered out — a
            // stale count otherwise leaves "Show less" stuck pointing at
            // items that no longer exist.
            const storedVisibleCount = visibleCounts[activeTab];
            const effectiveVisibleCount = Math.min(storedVisibleCount, currentData.length);
            const visibleData = currentData.slice(0, effectiveVisibleCount);
            const claimedItems = visibleData.filter(item => !isSuggested(item));
            const suggestedItems = visibleData.filter(item => isSuggested(item));

            const renderCard = (item: any, index?: number) => {
              const itemType: "topic" | "question" = "_type" in item ? (item._type as "topic" | "question") : (currentType as "topic" | "question") || "topic";
              const itemSpeakerHandle = item.speaker_x_handle?.replace(/^@/, "").toLowerCase();
              const itemSpeakerInfo = itemSpeakerHandle ? speakerMap.get(itemSpeakerHandle) : undefined;
              return (
                <TopicQuestionCard
                  key={item.id}
                  item={item}
                  type={itemType}
                  isVoting={isVoting}
                  userInfo={userInfo}
                  onUpvote={() => handleUpvote(item.id, itemType)}
                  onEdit={(data) => handleEdit(item.id, itemType, data)}
                  onDelete={() => handleDelete(item.id, itemType)}
                  onShare={() => handleShare(item, itemType)}
                  onFeature={isAdmin ? () => handleFeature(item.id, itemType) : undefined}
                  isAdmin={isAdmin}
                  showTypeIcon={activeTab === "all"}
                  compact={compact}
                  variant={variant}
                  rank={index !== undefined ? index + 1 : undefined}
                  showSpeakerName={showSpeakerNames}
                  speakerInfo={itemSpeakerInfo}
                  podcastSlug={podcastSlug}
                />
              );
            };

            // Derive button visibility from the effective (live) visible
            // count rather than the stored state — this way the buttons
            // correctly appear/disappear as the data set grows or shrinks.
            const hasMore = currentData.length > effectiveVisibleCount;
            const canShowLess = effectiveVisibleCount > INITIAL_PAGE_SIZE;

            return (
              <>
                {/* Only fan items are numbered; AI suggestions below stay unranked. */}
                {claimedItems.map((item, i) => renderCard(item, variant === "airy" ? i : undefined))}
                {suggestedItems.length > 0 && (
                  <>
                    {claimedItems.length > 0 && <div className="h-2" />}
                    <p className="text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider font-medium px-1 py-2">
                      Suggested
                    </p>
                    <div className="space-y-3 opacity-70">
                      {suggestedItems.map((item) => renderCard(item))}
                    </div>
                  </>
                )}
                {(hasMore || canShowLess) && (
                  <div className="flex items-center justify-center gap-3 !mt-8 mb-8">
                    {canShowLess && (
                      <button
                        onClick={() =>
                          setVisibleCounts((prev) => ({ ...prev, [activeTab]: INITIAL_PAGE_SIZE }))
                        }
                        className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
                      >
                        Show less
                      </button>
                    )}
                    {hasMore && (
                      <button
                        onClick={() => {
                          setVisibleCounts((prev) => {
                            // Grow from what's *actually* visible so stale
                            // over-counts (e.g. user had 9 visible, list
                            // shrank to 5) don't cause a phantom jump.
                            const base = Math.min(prev[activeTab], currentData.length);
                            return {
                              ...prev,
                              [activeTab]: Math.min(base + PAGE_SIZE, currentData.length),
                            };
                          });
                          // Once the client-side reveal has caught up with
                          // everything that's actually loaded, pull the next
                          // server page(s) so a later "Show more" has more to
                          // reveal — mirrors nominations/media's fetchNextPage.
                          const exhausted = effectiveVisibleCount + PAGE_SIZE >= currentData.length;
                          if (!exhausted) return;
                          // "All"/"Featured" pull the next page of the merged
                          // query — it is its own source now, not a stand-in
                          // for both per-type queries.
                          if ((activeTab === "all" || activeTab === "featured") && hasNextAll && !isFetchingNextAll) {
                            fetchNextAllPageInternal();
                          }
                          if (activeTab === "topics" && hasNextStatements && !isFetchingNextStatements) {
                            fetchNextStatementsPageInternal();
                          }
                          if (activeTab === "questions" && hasNextQuestions && !isFetchingNextQuestions) {
                            fetchNextQuestionsPageInternal();
                          }
                        }}
                        className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
                      >
                        Show more
                      </button>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* AtomicTopics Modal */}
        {podcastId && podcastSlug && (
          <AtomicTopics
            open={directCreateMode}
            onOpenChange={(open) => !open && setDirectCreateMode(false)}
            podcastId={podcastId}
            podcastSlug={podcastSlug}
            speakerXHandle={speakerXHandle}
            speakerProfileId={speakerProfileId}
            onComplete={handleAtomicTopicsComplete}
            onTopicEngagement={handleTopicEngagement}
            hasVotedForGuest={hasVotedForGuest}
            guestName={guestName}
            directCreateMode={directCreateMode}
            podcastName={podcastName}
            hook={hook}
            whyThisMatters={whyThisMatters}
          />
        )}

        {/* Admin Seed Dialog */}
        {canUseSeedDialog && podcastId && speakerXHandle && podcastName && (
          <SectionSeedDialog
            open={seedOpen}
            onOpenChange={setSeedOpen}
            title="Topics & Questions"
            podcastId={podcastId}
            podcastName={podcastName}
            showAuthorToggle
            seedEndpoint="/api/v2/admin/seed-nomination/topics-questions"
            // mode=generate returns rows for review/edit without writing; save
            // re-POSTs the same endpoint with mode=apply + edited rows.
            // force_regenerate so generate doesn't short-circuit when AI rows exist.
            seedParams={{ x_handle: speakerXHandle, mode: "generate", force_regenerate: true }}
            promptKey="nomination_topics_questions"
            renderReview={(data, onChange) => {
              const rows: TopicQuestionRow[] = Array.isArray(data?.rows) ? data.rows : [];
              return (
                <TopicsQuestionsReview
                  items={rows}
                  onChange={(next) => onChange({ ...data, rows: next })}
                />
              );
            }}
            onSave={async (data, postAsDlogos) => {
              const rows: TopicQuestionRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
              if (rows.length === 0) {
                toast.error("Nothing to save — add at least one topic or question.");
                throw new Error("empty rows");
              }
              const res = await fetch("/api/v2/admin/seed-nomination/topics-questions", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken ?? ""}`,
                },
                body: JSON.stringify({
                  podcast_id: podcastId,
                  x_handle: speakerXHandle,
                  mode: "apply",
                  rows,
                  post_as_dlogos: postAsDlogos,
                }),
              });
              const payload = await res.json();
              if (!res.ok || !payload.success) {
                throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
              }
              mutateStatements();
              mutateQuestions();
              mutateAll?.();
            }}
          />
        )}

        </V3SectionHeader>

        {/* Share Modal */}
        <ShareTopicModal
          isOpen={shareModalOpen}
          onClose={() => {
            setShareModalOpen(false);
            setSelectedTopicForShare(null);
          }}
          topicQuestion={selectedTopicForShare?.topic.title || ""}
          topicUrl={getShareUrl()}
          voteCount={selectedTopicForShare?.topic.votes_count || 0}
          topicType={selectedTopicForShare?.type || "topic"}
          guestName={guestName}
          guestXHandle={speakerXHandle}
          podcastName={podcastName}
          podcastImageUrl={podcastImageUrl}
        />
      </div>
    );
  }
);

// Individual card component for topics/questions
function TopicQuestionCard({
  item,
  type,
  isVoting,
  userInfo,
  onUpvote,
  onEdit,
  onDelete,
  onShare,
  onFeature,
  isAdmin = false,
  showTypeIcon = false,
  compact = false,
  variant = "default",
  rank,
  showSpeakerName = false,
  speakerInfo,
  podcastSlug,
}: {
  item: Topic;
  type: "topic" | "question";
  isVoting: boolean;
  userInfo: any;
  onUpvote: () => void;
  onEdit: (data: { title: string; description?: string | null }) => Promise<Topic | null>;
  onDelete: () => Promise<boolean>;
  onShare: () => void;
  onFeature?: () => void;
  isAdmin?: boolean;
  showTypeIcon?: boolean;
  compact?: boolean;
  variant?: "default" | "airy";
  /** 1-based position, shown in the airy list's number column. */
  rank?: number;
  showSpeakerName?: boolean;
  speakerInfo?: SpeakerInfo;
  podcastSlug?: string;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const isOwner = userInfo?.id === item.creator_id;
  const hasDescription = item.description && item.description.trim().length > 0;

  // Get speaker display name - use speakerInfo if available, otherwise fall back to x_handle
  const speakerHandle = item.speaker_x_handle;
  const speakerHandleClean = speakerHandle?.replace(/^@/, "");
  const speakerDisplayName = speakerInfo?.displayName || speakerHandleClean;

  const actions = (
      <div className="flex items-center gap-1">
        {/* Admin Feature Button */}
        {isAdmin && onFeature && (
          <button
            onClick={onFeature}
            className={`p-2 rounded-lg transition-colors ${
              item.is_featured
                ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05]"
            }`}
            title={item.is_featured ? "Remove from featured" : "Feature this"}
          >
            <Star className={`w-4 h-4 ${item.is_featured ? "fill-current" : ""}`} />
          </button>
        )}

        <button
          onClick={onShare}
          className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] rounded-lg transition-colors"
          title="Share"
        >
          <Share2 className="w-4 h-4" />
        </button>

        {(isOwner || isAdmin) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] rounded-lg transition-colors">
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isOwner && (
                <DropdownMenuItem onClick={() => {
                  const newTitle = prompt("Edit title:", item.title);
                  if (newTitle && newTitle !== item.title) {
                    onEdit({ title: newTitle, description: item.description });
                  }
                }}>
                  <Pencil className="w-4 h-4 mr-2" />
                  Edit
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => {
                  const label = isOwner
                    ? `Delete this ${type}?`
                    : `Delete this ${type} (admin action)?`;
                  if (confirm(label)) {
                    onDelete();
                  }
                }}
                className="text-red-600"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
  );

  // The airy list row (nomination page): number, the question at reading size, the upvote as
  // a pill on the right. Same upvote rules as the default card: the owner cannot vote on their
  // own item, and a second tap removes the vote.
  if (variant === "airy") {
    const voted = item.has_voted && !isOwner;
    return (
      <div className="group flex items-start gap-4 border-t border-[#342249]/[0.08] py-5 first:border-t-0 first:pt-2 dark:border-white/[0.08] sm:gap-5">
        <span className="w-5 flex-none pt-0.5 font-author text-[15px] font-semibold tabular-nums text-dld-ink/30 dark:text-white/30">
          {rank ?? ""}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            {showTypeIcon && (type === "question" ? (
              <HelpCircle className="mt-1 h-4 w-4 flex-shrink-0 text-violet-500 dark:text-violet-400" aria-label="Question" />
            ) : (
              <Lightbulb className="mt-1 h-4 w-4 flex-shrink-0 text-amber-500 dark:text-amber-400" aria-label="Topic" />
            ))}
            <p className="min-w-0 text-[17px] leading-snug text-dld-ink dark:text-white">{item.title}</p>
          </div>
          {hasDescription && (
            <div className="mt-1.5">
              <p className={`text-[15px] leading-relaxed text-dld-ink/60 dark:text-white/60 ${!isExpanded ? "line-clamp-2" : ""}`}>
                {item.description}
              </p>
              {item.description && item.description.length > 120 && (
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="mt-1 text-[13px] font-semibold text-dld-violet hover:underline"
                >
                  {isExpanded ? "Show less" : "Read more"}
                </button>
              )}
            </div>
          )}
          {showSpeakerName && speakerDisplayName && speakerHandleClean && (
            <p className="mt-1.5 text-[13px] text-dld-ink/55 dark:text-white/55">
              for{" "}
              <a
                href={podcastSlug ? `/podcasts/${podcastSlug}/guests/${speakerHandleClean}` : profileUrl(speakerHandleClean)}
                className="font-medium text-dld-violet hover:underline"
              >
                {speakerDisplayName}
              </a>
            </p>
          )}
        </div>
        <div className="flex flex-none items-center gap-1">
          <button
            onClick={isOwner ? undefined : onUpvote}
            disabled={isVoting || isOwner}
            aria-pressed={voted}
            aria-label={voted ? `Remove your upvote (${item.votes_count || 0})` : `Upvote (${item.votes_count || 0})`}
            title={isOwner ? "You can't vote on your own item" : voted ? "Tap to remove your vote" : "Upvote"}
            className={`inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums transition-colors ${
              isOwner
                ? "cursor-not-allowed bg-[#342249]/[0.05] text-dld-ink/35 dark:bg-white/[0.05] dark:text-white/35"
                : voted
                  ? "bg-dld-violet text-white hover:bg-dld-violet/90"
                  : "bg-dld-violet/10 text-[#5b41d6] hover:bg-dld-violet/20 dark:text-[#b3a5ff]"
            }`}
          >
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            {item.votes_count || 0}
          </button>
          {actions}
        </div>
      </div>
    );
  }

  return (
    <div className={cn(
      "group flex items-center gap-4 border-b border-gray-100 dark:border-dld-white/5 last:border-0",
      compact ? "py-2.5" : "py-5"
    )}>
      {/* Upvote Button - disabled for owner */}
      <button
        onClick={isOwner ? undefined : onUpvote}
        disabled={isVoting || isOwner}
        aria-pressed={item.has_voted && !isOwner}
        className={`flex flex-col items-center gap-1 min-w-[48px] py-2 px-3 rounded-lg transition-all ${
          isOwner
            ? "bg-gray-100 dark:bg-dld-white/10 text-gray-400 cursor-not-allowed opacity-60"
            : item.has_voted
              ? "bg-dld-violet/20 text-dld-violet border border-dld-violet/50 ring-1 ring-dld-violet/30"
              : "bg-gray-100 dark:bg-dld-white/5 text-gray-500 hover:bg-gray-200 dark:hover:bg-dld-white/[0.05]"
        }`}
        title={isOwner ? "You can't vote on your own item" : item.has_voted ? "Tap to remove your vote" : "Upvote"}
      >
        <ChevronUp className={`w-5 h-5 ${item.has_voted && !isOwner ? "text-dld-violet" : ""}`} />
        <span className="text-sm font-semibold">{item.votes_count || 0}</span>
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {showTypeIcon && (type === "question" ? (
            <HelpCircle className="w-4 h-4 text-violet-500 dark:text-violet-400 flex-shrink-0" />
          ) : (
            <Lightbulb className="w-4 h-4 text-amber-500 dark:text-amber-400 flex-shrink-0" />
          ))}
          <p className="font-dm-sans text-gray-700 dark:text-gray-200 leading-relaxed min-w-0">
            <span>{item.title}</span>
          </p>
        </div>
        {hasDescription && (
          <div className="mt-2">
            <p className={`text-sm text-gray-500 dark:text-gray-400 ${!isExpanded ? "line-clamp-2" : ""}`}>
              {item.description}
            </p>
            {item.description && item.description.length > 120 && (
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="text-xs text-dld-violet hover:underline mt-1"
              >
                {isExpanded ? "Show less" : "Read more"}
              </button>
            )}
          </div>
        )}
        {/* Speaker info (for podcast-wide mode) */}
        {showSpeakerName && speakerDisplayName && speakerHandleClean && (
          <p className="mt-2 text-xs text-purple-600 dark:text-purple-400">
            for <a
              href={podcastSlug ? `/podcasts/${podcastSlug}/guests/${speakerHandleClean}` : profileUrl(speakerHandleClean)}
              className="hover:underline font-medium"
            >
              {speakerDisplayName}
            </a>
          </p>
        )}
        {/* Creator info — temporarily hidden */}
        {/* <p className={cn(
          "text-xs text-gray-400 dark:text-gray-500",
          showSpeakerName && speakerDisplayName ? "mt-1" : "mt-2"
        )}>
          by {item.creator?.first_name && item.creator?.last_name
            ? `${item.creator.first_name} ${item.creator.last_name}`
            : item.creator?.username || item.creator?.x_handle || "Anonymous"}
        </p> */}
      </div>

      {/* Actions - Always visible on mobile, hover on desktop */}
      {actions}
    </div>
  );
}
