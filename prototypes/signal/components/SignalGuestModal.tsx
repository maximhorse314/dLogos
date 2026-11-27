"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { X, Heart, Share2, MessageCircle, TrendingUp, Zap, Sparkles, Users, ArrowBigUp, Plus, ExternalLink } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { SignalGuest, SignalQuestion, MomentumStatus, Platform } from "./types";
import { formatEngagement, formatTimeAgo } from "./data";

interface SignalGuestModalProps {
  guest: SignalGuest | null;
  isOpen: boolean;
  onClose: () => void;
  isVoted: boolean;
  onVote: (guestId: string) => void;
  onShare: (guestId: string) => void;
  upvotedQuestionIds: Set<string>;
  onUpvoteQuestion: (questionId: string) => void;
  onSubmitQuestion: (guestId: string, question: string, topic: string) => void;
}

const getMomentumConfig = (momentum: MomentumStatus) => {
  switch (momentum) {
    case "rising":
      return { icon: TrendingUp, label: "Rising", className: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" };
    case "new":
      return { icon: Sparkles, label: "New", className: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" };
    default:
      return { icon: Zap, label: "Stable", className: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" };
  }
};

const getPlatformIcon = (platform: Platform) => {
  switch (platform) {
    case "x":
      return (
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "reddit":
      return (
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm6.67-10a1.46 1.46 0 00-2.47-1 7.12 7.12 0 00-3.85-1.23L13 6.65l2.14.45a1 1 0 10.13-.61L12.82 6a.31.31 0 00-.37.24l-.74 3.47a7.14 7.14 0 00-3.9 1.23 1.46 1.46 0 10-1.61 2.39 2.87 2.87 0 000 .44c0 2.24 2.61 4.06 5.83 4.06s5.83-1.82 5.83-4.06a2.87 2.87 0 000-.44 1.46 1.46 0 00.81-1.33zm-10 1a1 1 0 111 1 1 1 0 01-1-1zm5.81 2.75a3.84 3.84 0 01-2.47.77 3.84 3.84 0 01-2.47-.77.27.27 0 01.38-.38A3.27 3.27 0 0012 16a3.28 3.28 0 002.09-.61.28.28 0 11.39.4v-.04zm-.18-1.71a1 1 0 111-1 1 1 0 01-1 1.04v-.04z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      );
  }
};

function QuestionCard({
  question,
  isUpvoted,
  onUpvote,
}: {
  question: SignalQuestion;
  isUpvoted: boolean;
  onUpvote: () => void;
}) {
  return (
    <div className="flex gap-3 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl">
      {/* Upvote Button */}
      <button
        onClick={onUpvote}
        className={cn(
          "flex flex-col items-center gap-0.5 min-w-[48px] py-2 rounded-lg transition-all",
          isUpvoted
            ? "bg-purple-100 dark:bg-purple-900/30 text-purple-600"
            : "bg-gray-100 dark:bg-gray-700 text-gray-500 hover:bg-purple-50 dark:hover:bg-purple-900/20 hover:text-purple-600"
        )}
      >
        <ArrowBigUp className={cn("w-5 h-5", isUpvoted && "fill-current")} />
        <span className="text-sm font-semibold">{question.upvotes + (isUpvoted ? 1 : 0)}</span>
      </button>

      {/* Question Content */}
      <div className="flex-1 min-w-0 space-y-2">
        <Text className="text-gray-900 dark:text-white font-medium">
          {question.text}
        </Text>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <HexagonVoterAvatar
              src={question.submitterAvatar}
              alt={question.submitterName}
              initials={question.submitterName.substring(0, 2)}
              size="xs"
            />
            <span className="text-sm text-gray-600 dark:text-gray-400">
              {question.submitterName}
            </span>
            <span className="text-gray-400">•</span>
            <span className="text-sm text-gray-500 flex items-center gap-1">
              {getPlatformIcon(question.platform)}
              {question.submitterHandle}
            </span>
          </div>
          <Tag label={question.topic} variant="secondary" size="sm" className="text-xs" />
          <span className="text-xs text-gray-400">
            {formatTimeAgo(question.createdAt)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function SignalGuestModal({
  guest,
  isOpen,
  onClose,
  isVoted,
  onVote,
  onShare,
  upvotedQuestionIds,
  onUpvoteQuestion,
  onSubmitQuestion,
}: SignalGuestModalProps) {
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newTopic, setNewTopic] = useState("");

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen || !guest) return null;

  const momentumConfig = getMomentumConfig(guest.momentum);
  const MomentumIcon = momentumConfig.icon;

  const handleSubmitQuestion = () => {
    if (newQuestion.trim()) {
      onSubmitQuestion(guest.id, newQuestion.trim(), newTopic.trim() || "General");
      setNewQuestion("");
      setNewTopic("");
      setShowQuestionForm(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-hidden bg-white dark:bg-gray-900 rounded-2xl shadow-2xl">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Scrollable Content */}
        <div className="overflow-y-auto max-h-[90vh]">
          {/* Header */}
          <div className="p-6 pb-4 border-b border-gray-200 dark:border-gray-800">
            <div className="flex items-start gap-4">
              {/* Avatar */}
              <div className="relative flex-shrink-0">
                <div className="absolute inset-[-3px] rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3" />
                <Image
                  src={guest.image}
                  alt={guest.name}
                  width={80}
                  height={80}
                  className="relative rounded-full object-cover ring-2 ring-white dark:ring-gray-900"
                />
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Text className="text-gray-900 dark:text-white font-bold text-xl">
                    {guest.name}
                  </Text>
                  <Badge className={momentumConfig.className}>
                    <MomentumIcon className="w-3 h-3 mr-1" />
                    {momentumConfig.label}
                  </Badge>
                </div>
                <Text className="text-gray-500 dark:text-gray-400">
                  {guest.xHandle}
                </Text>
                <Text className="text-gray-700 dark:text-gray-300 text-sm">
                  {guest.bio}
                </Text>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {guest.topics.map((topic) => (
                    <Tag key={topic} label={topic} variant="secondary" size="sm" />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Why Now Section */}
          <div className="p-6 pb-4 border-b border-gray-200 dark:border-gray-800 bg-amber-50/50 dark:bg-amber-900/10">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-900/30">
                <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <Text className="text-amber-800 dark:text-amber-300 font-semibold text-sm mb-1">
                  Why Now
                </Text>
                <Text className="text-gray-700 dark:text-gray-300 text-sm">
                  {guest.whyNow}
                </Text>
              </div>
            </div>
          </div>

          {/* Stats Row */}
          <div className="p-6 border-b border-gray-200 dark:border-gray-800">
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 text-gray-600 dark:text-gray-400 mb-1">
                  <Users className="w-4 h-4" />
                  <span className="text-sm">Mentions</span>
                </div>
                <Text className="text-2xl font-bold text-gray-900 dark:text-white">
                  {formatEngagement(guest.mentionCount)}
                </Text>
              </div>
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 text-purple-600 dark:text-purple-400 mb-1">
                  <Heart className="w-4 h-4" />
                  <span className="text-sm">Votes</span>
                </div>
                <Text className="text-2xl font-bold text-purple-600 dark:text-purple-400">
                  {formatEngagement(guest.voteCount + (isVoted ? 1 : 0))}
                </Text>
              </div>
              <div className="text-center">
                <div className="flex items-center justify-center gap-1.5 text-blue-600 dark:text-blue-400 mb-1">
                  <MessageCircle className="w-4 h-4" />
                  <span className="text-sm">Questions</span>
                </div>
                <Text className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                  {guest.questions.length}
                </Text>
              </div>
            </div>
          </div>

          {/* Questions Section */}
          <div className="p-6">
            <div className="flex items-center justify-between mb-4">
              <Text className="text-gray-900 dark:text-white font-bold text-lg">
                Top Questions for {guest.name.split(" ")[0]}
              </Text>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowQuestionForm(!showQuestionForm)}
                className="text-purple-600 hover:text-purple-700"
              >
                <Plus className="w-4 h-4 mr-1" />
                Add Question
              </Button>
            </div>

            {/* Question Form */}
            {showQuestionForm && (
              <div className="mb-4 p-4 bg-purple-50 dark:bg-purple-900/20 rounded-xl space-y-3">
                <Textarea
                  placeholder="What would you like to ask this guest?"
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  className="min-h-[80px] bg-white dark:bg-gray-800"
                />
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Topic (e.g., AI Safety)"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    className="flex-1 bg-white dark:bg-gray-800"
                  />
                  <Button
                    onClick={handleSubmitQuestion}
                    disabled={!newQuestion.trim()}
                    className="bg-purple-600 hover:bg-purple-700"
                  >
                    Submit
                  </Button>
                </div>
              </div>
            )}

            {/* Questions List */}
            <div className="space-y-3">
              {guest.questions.map((question) => (
                <QuestionCard
                  key={question.id}
                  question={question}
                  isUpvoted={upvotedQuestionIds.has(question.id)}
                  onUpvote={() => onUpvoteQuestion(question.id)}
                />
              ))}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="sticky bottom-0 p-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700">
            <div className="flex items-center gap-3">
              <Button
                onClick={() => onVote(guest.id)}
                className={cn(
                  "flex-1 h-12 rounded-xl font-bold",
                  isVoted
                    ? "bg-purple-600 hover:bg-purple-700 text-white"
                    : "bg-gray-900 dark:bg-white hover:bg-gray-800 dark:hover:bg-gray-100 text-white dark:text-gray-900"
                )}
              >
                <Heart className={cn("w-5 h-5 mr-2", isVoted && "fill-current")} />
                {isVoted ? "Voted!" : "Vote for this guest"}
              </Button>
              <Button
                onClick={() => onShare(guest.id)}
                variant="outline"
                className="h-12 px-4 rounded-xl"
              >
                <Share2 className="w-5 h-5 mr-2" />
                Share
              </Button>
              <Button
                variant="ghost"
                className="h-12 px-4 rounded-xl"
                asChild
              >
                <a
                  href={`https://x.com/${guest.xHandle.replace("@", "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="w-5 h-5" />
                </a>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SignalGuestModal;
