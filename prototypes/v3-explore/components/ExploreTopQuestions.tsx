"use client";

import React from "react";
import {
  HelpCircle,
  Lightbulb,
  ChevronUp,
  Plus,
  User,
} from "lucide-react";

// Hooks
import { useTopics } from "@/hooks/useTopics";

// Components
import { V3SectionHeader } from "@/prototypes/v3-dwarkesh/components/V3SectionHeader";

// Types
import type { Topic } from "@/interfaces/podcast";
import type { ShareContext } from "@/prototypes/v3-dwarkesh/components/V3ShareModal";

// Utils
import { formatCompactNumber } from "@/utils/utils";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ExploreTopQuestionsProps {
  onSuggestTopic?: () => void;
  onShare?: (context: ShareContext) => void;
}

// ---------------------------------------------------------------------------
// Loading skeleton
// ---------------------------------------------------------------------------

function TopicSkeleton() {
  return (
    <div className="rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-dld-white/5 flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 bg-gray-200 dark:bg-dld-white/5 rounded w-3/4" />
          <div className="h-3 bg-gray-200 dark:bg-dld-white/5 rounded w-1/2" />
        </div>
        <div className="w-10 h-8 rounded-md bg-gray-200 dark:bg-dld-white/5 flex-shrink-0" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Topic Card
// ---------------------------------------------------------------------------

function TopicCard({
  topic,
  onUpvote,
  onRemoveVote,
  isVoting,
}: {
  topic: Topic;
  onUpvote: (topicId: string) => void;
  onRemoveVote: (topicId: string) => void;
  isVoting: boolean;
}) {
  const isQuestion = topic.type === "question";
  const hasVoted = topic.has_voted === true;
  const creatorName =
    topic.creator?.first_name && topic.creator?.last_name
      ? `${topic.creator.first_name} ${topic.creator.last_name}`
      : topic.creator?.x_handle
        ? topic.creator.x_handle.replace("@", "")
        : "Anonymous";

  const handleVoteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isVoting) return;
    if (hasVoted) {
      onRemoveVote(topic.id);
    } else {
      onUpvote(topic.id);
    }
  };

  return (
    <div className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] transition-colors p-4">
      <div className="flex items-start gap-3">
        {/* Left icon */}
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
            isQuestion
              ? "bg-cyan-500/10 text-cyan-500"
              : "bg-amber-500/10 text-amber-500"
          }`}
        >
          {isQuestion ? (
            <HelpCircle className="w-4 h-4" />
          ) : (
            <Lightbulb className="w-4 h-4" />
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 space-y-2">
          <p className="font-medium text-gray-900 dark:text-white text-base leading-snug">
            {topic.title}
          </p>

          {/* Meta row: votes, submitter, tags */}
          <div className="flex items-center gap-3 flex-wrap">
            {/* Vote count inline */}
            <span className="flex items-center gap-0.5 text-xs text-gray-500 dark:text-gray-400">
              <ChevronUp className="w-3 h-3" />
              {formatCompactNumber(topic.votes_count || 0)}
            </span>

            {/* Submitter */}
            <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
              <User className="w-3 h-3" />
              {creatorName}
            </span>

            {/* Type tag */}
            <span
              className={`px-2 py-0.5 text-[10px] rounded-full ${
                isQuestion
                  ? "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20"
                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
              }`}
            >
              {isQuestion ? "Question" : "Statement"}
            </span>

            {/* Guest context badge */}
            {topic.speaker_x_handle && (
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-dld-violet/10 text-dld-violet border border-dld-violet/20">
                @{topic.speaker_x_handle.replace("@", "")}
              </span>
            )}
          </div>
        </div>

        {/* Upvote button */}
        <button
          onClick={handleVoteClick}
          disabled={isVoting}
          className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
            hasVoted
              ? "bg-dld-violet/15 border-dld-violet/30 text-dld-violet"
              : "bg-gray-50 dark:bg-dld-white/[0.03] border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:border-dld-violet/30 hover:text-dld-violet"
          } disabled:opacity-50`}
          aria-label={hasVoted ? "Remove upvote" : "Upvote"}
        >
          <ChevronUp className="w-4 h-4" />
          <span className="text-[10px] font-medium tabular-nums">
            {formatCompactNumber(topic.votes_count || 0)}
          </span>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function ExploreTopQuestions({ onSuggestTopic, onShare }: ExploreTopQuestionsProps) {
  const {
    topics,
    isLoading,
    upvoteTopic,
    removeVote,
    isVoting,
  } = useTopics({
    sort: "trending",
    limit: 3,
  });

  return (
    <V3SectionHeader
      title="What Fans Are Asking"
      subtitle="The questions shaping future episodes"
      rightContent={
        onSuggestTopic ? (
          <button
            onClick={onSuggestTopic}
            className="flex items-center gap-1.5 text-sm font-medium text-dld-violet hover:text-dld-violet/80 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Suggest a Question
          </button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {/* Loading state */}
        {isLoading && (
          <>
            <TopicSkeleton />
            <TopicSkeleton />
            <TopicSkeleton />
          </>
        )}

        {/* Topic cards */}
        {!isLoading &&
          topics.map((topic: Topic) => (
            <TopicCard
              key={topic.id}
              topic={topic}
              onUpvote={upvoteTopic}
              onRemoveVote={removeVote}
              isVoting={isVoting}
            />
          ))}

        {/* Empty state */}
        {!isLoading && topics.length === 0 && (
          <div className="rounded-xl bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-8 text-center">
            <HelpCircle className="w-8 h-8 text-gray-400 dark:text-gray-500 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">
              No questions yet
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Be the first to suggest a question for an upcoming episode.
            </p>
            {onSuggestTopic && (
              <button
                onClick={onSuggestTopic}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-dld-violet text-white hover:bg-dld-violet/90 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Suggest a Question
              </button>
            )}
          </div>
        )}
      </div>
    </V3SectionHeader>
  );
}

export default ExploreTopQuestions;
