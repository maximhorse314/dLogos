"use client";

import React, { useState, useMemo } from "react";
import { MessageCircle, ArrowBigUp, Plus, ChevronDown, Filter } from "lucide-react";
import { cn } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import { Badge } from "@/components/ui/badge";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SignalGuest, SignalQuestion, Platform } from "./types";
import { formatTimeAgo } from "./data";

interface SignalQuestionsSectionProps {
  guests: SignalGuest[];
  upvotedQuestionIds: Set<string>;
  onUpvoteQuestion: (questionId: string) => void;
  onSubmitQuestion: (guestId: string, question: string, topic: string) => void;
  className?: string;
}

type QuestionWithGuest = SignalQuestion & { guestName: string; guestId: string };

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
          <path d="M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10zm6.67-10a1.46 1.46 0 00-2.47-1 7.12 7.12 0 00-3.85-1.23L13 6.65l2.14.45a1 1 0 10.13-.61L12.82 6a.31.31 0 00-.37.24l-.74 3.47a7.14 7.14 0 00-3.9 1.23 1.46 1.46 0 10-1.61 2.39 2.87 2.87 0 000 .44c0 2.24 2.61 4.06 5.83 4.06s5.83-1.82 5.83-4.06a2.87 2.87 0 000-.44 1.46 1.46 0 00.81-1.33z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z" />
        </svg>
      );
  }
};

function QuestionCard({
  question,
  isUpvoted,
  onUpvote,
}: {
  question: QuestionWithGuest;
  isUpvoted: boolean;
  onUpvote: () => void;
}) {
  return (
    <div className="flex gap-3 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
      {/* Upvote Button */}
      <button
        onClick={onUpvote}
        className={cn(
          "flex flex-col items-center gap-0.5 min-w-[48px] py-2 rounded-lg transition-all",
          isUpvoted
            ? "bg-purple-100 dark:bg-purple-900/30 text-purple-600"
            : "bg-white dark:bg-gray-700 text-gray-500 hover:bg-purple-50 dark:hover:bg-purple-900/20 hover:text-purple-600"
        )}
      >
        <ArrowBigUp className={cn("w-5 h-5", isUpvoted && "fill-current")} />
        <span className="text-sm font-semibold">
          {question.upvotes + (isUpvoted ? 1 : 0)}
        </span>
      </button>

      {/* Question Content */}
      <div className="flex-1 min-w-0 space-y-2">
        <Text className="text-gray-900 dark:text-white font-medium">
          {question.text}
        </Text>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-xs">
            For {question.guestName}
          </Badge>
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

export function SignalQuestionsSection({
  guests,
  upvotedQuestionIds,
  onUpvoteQuestion,
  onSubmitQuestion,
  className,
}: SignalQuestionsSectionProps) {
  const [showQuestionForm, setShowQuestionForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newTopic, setNewTopic] = useState("");
  const [selectedGuestId, setSelectedGuestId] = useState<string>("");
  const [filterGuestId, setFilterGuestId] = useState<string>("all");

  // Flatten all questions with guest info
  const allQuestions = useMemo((): QuestionWithGuest[] => {
    return guests
      .flatMap((guest) =>
        guest.questions.map((q) => ({
          ...q,
          guestName: guest.name,
          guestId: guest.id,
        }))
      )
      .sort((a, b) => b.upvotes - a.upvotes);
  }, [guests]);

  // Filter questions
  const filteredQuestions = useMemo(() => {
    if (filterGuestId === "all") return allQuestions;
    return allQuestions.filter((q) => q.guestId === filterGuestId);
  }, [allQuestions, filterGuestId]);

  const selectedGuest = guests.find((g) => g.id === selectedGuestId);
  const filterGuest = guests.find((g) => g.id === filterGuestId);

  const handleSubmitQuestion = () => {
    if (newQuestion.trim() && selectedGuestId) {
      onSubmitQuestion(
        selectedGuestId,
        newQuestion.trim(),
        newTopic.trim() || "General"
      );
      setNewQuestion("");
      setNewTopic("");
      setSelectedGuestId("");
      setShowQuestionForm(false);
    }
  };

  return (
    <section
      className={cn(
        "p-6 rounded-2xl",
        "bg-white dark:bg-gray-900",
        "border border-gray-200 dark:border-gray-800",
        className
      )}
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <MessageCircle className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <Text className="text-gray-900 dark:text-white font-bold text-lg">
                What Fans Want Asked
              </Text>
              <Text className="text-gray-500 dark:text-gray-400 text-sm">
                {allQuestions.length} questions from the community
              </Text>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Filter by Guest */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5">
                  <Filter className="w-4 h-4" />
                  {filterGuestId === "all"
                    ? "All Guests"
                    : filterGuest?.name.split(" ")[0]}
                  <ChevronDown className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setFilterGuestId("all")}>
                  All Guests
                </DropdownMenuItem>
                {guests.map((guest) => (
                  <DropdownMenuItem
                    key={guest.id}
                    onClick={() => setFilterGuestId(guest.id)}
                  >
                    {guest.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Add Question Button */}
            <Button
              onClick={() => setShowQuestionForm(!showQuestionForm)}
              className="bg-blue-600 hover:bg-blue-700"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Ask a Question
            </Button>
          </div>
        </div>

        {/* Question Form */}
        {showQuestionForm && (
          <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200/50 dark:border-blue-800/30 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              {/* Guest Selector */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="justify-between min-w-[200px]"
                  >
                    {selectedGuest ? selectedGuest.name : "Select a guest..."}
                    <ChevronDown className="w-4 h-4 ml-2" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {guests.map((guest) => (
                    <DropdownMenuItem
                      key={guest.id}
                      onClick={() => setSelectedGuestId(guest.id)}
                    >
                      {guest.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Topic Input */}
              <Input
                placeholder="Topic (e.g., AI Safety)"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                className="flex-1 bg-white dark:bg-gray-800"
              />
            </div>

            <Textarea
              placeholder="What would you like this guest to be asked?"
              value={newQuestion}
              onChange={(e) => setNewQuestion(e.target.value)}
              className="min-h-[80px] bg-white dark:bg-gray-800"
            />

            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setShowQuestionForm(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmitQuestion}
                disabled={!newQuestion.trim() || !selectedGuestId}
                className="bg-blue-600 hover:bg-blue-700"
              >
                Submit Question
              </Button>
            </div>
          </div>
        )}

        {/* Questions List */}
        <div className="space-y-3">
          {filteredQuestions.slice(0, 10).map((question) => (
            <QuestionCard
              key={question.id}
              question={question}
              isUpvoted={upvotedQuestionIds.has(question.id)}
              onUpvote={() => onUpvoteQuestion(question.id)}
            />
          ))}
        </div>

        {/* Empty State */}
        {filteredQuestions.length === 0 && (
          <div className="text-center py-8">
            <MessageCircle className="w-12 h-12 mx-auto text-gray-300 dark:text-gray-600 mb-3" />
            <Text className="text-gray-500 dark:text-gray-400">
              No questions yet for this guest.
            </Text>
            <Button
              variant="ghost"
              onClick={() => {
                setShowQuestionForm(true);
                if (filterGuestId !== "all") {
                  setSelectedGuestId(filterGuestId);
                }
              }}
              className="mt-2 text-blue-600"
            >
              Be the first to ask!
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

export default SignalQuestionsSection;
