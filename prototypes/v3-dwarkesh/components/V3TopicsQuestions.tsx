"use client";

import React, { useState } from "react";
import { ChevronUp, Lightbulb, HelpCircle, Star, MessageSquare, Share2, Search, BookOpen, CheckCircle2, Trophy, Flame, Clock } from "lucide-react";
import type { V3Topic } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { V3SectionHeader } from "./V3SectionHeader";

const NEXT_FILTERS = [
  { id: "all", label: "All" },
  { id: "featured", label: "Featured", icon: Star },
  { id: "topics", label: "Topics", icon: Lightbulb },
  { id: "questions", label: "Questions", icon: HelpCircle },
] as const;

const PAST_FILTERS = [
  { id: "topics", label: "Topics", icon: Lightbulb },
  { id: "questions", label: "Questions", icon: HelpCircle },
] as const;

const SORT_OPTIONS = [
  { id: "most_upvoted", label: "Top", icon: Trophy },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "most_recent", label: "New", icon: Clock },
];

interface V3TopicsQuestionsProps {
  topics: V3Topic[];
  pastTopics?: V3Topic[];
  onShare?: (context: ShareContext) => void;
  onSuggestTopic?: () => void;
  title?: string;
}

export function V3TopicsQuestions({ topics, pastTopics = [], onShare, onSuggestTopic, title }: V3TopicsQuestionsProps) {
  const [mode, setMode] = useState<"next" | "past">("next");
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("most_upvoted");
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");

  const handleModeChange = (newMode: "next" | "past") => {
    setMode(newMode);
    if (newMode === "past" && (filter === "all" || filter === "featured")) setFilter("topics");
  };

  const filtered = mode === "next"
    ? topics.filter((t) => {
        if (filter === "topics" && t.type !== "statement") return false;
        if (filter === "questions" && t.type !== "question") return false;
        if (filter === "featured" && t.upvotes <= 120) return false;
        if (search && !t.text.toLowerCase().includes(search.toLowerCase()) && !t.submitter.name.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      })
    : pastTopics.filter((t) => {
        if (filter === "topics" && t.type !== "statement") return false;
        if (filter === "questions" && t.type !== "question") return false;
        return true;
      });

  const handleUpvote = (id: string) => {
    setVotedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <V3SectionHeader
      title={title ?? "Topics and Questions"}
      subtitle={mode === "next" ? "What should Dwarkesh cover next?" : "Topics and questions discussed in past episodes"}
      rightContent={
        onSuggestTopic && (
          <button
            onClick={onSuggestTopic}
            className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95"
          >
            <span className="sm:hidden">Suggest a Topic</span>
            <span className="hidden sm:inline">Suggest a Topic or Question</span>
          </button>
        )
      }
    >
      {/* Controls — Row 1: Mode toggle + Filter tabs */}
      <div className="flex items-center gap-2 flex-wrap mb-3">
        {/* Primary mode toggle: Future Episodes | Past Episodes — commented out, default to future
        <div className="flex items-center gap-0.5 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-200 dark:border-dld-white/10">
          <button
            onClick={() => handleModeChange("next")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === "next" ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}
          >
            Future Episodes
          </button>
          <button
            onClick={() => handleModeChange("past")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === "past" ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}
          >
            Past Episodes
          </button>
        </div>
        */}

        {/* Secondary filter tabs — contextual */}
        <div className="flex gap-0.5 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-200 dark:border-dld-white/10">
          {(mode === "next" ? NEXT_FILTERS : PAST_FILTERS).map((tab) => {
            const count = tab.id === "all"
              ? topics.length
              : tab.id === "featured"
              ? topics.filter((t) => t.upvotes > 120).length
              : tab.id === "topics"
              ? (mode === "next" ? topics : pastTopics).filter((t) => t.type === "statement").length
              : (mode === "next" ? topics : pastTopics).filter((t) => t.type === "question").length;
            return (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${filter === tab.id ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}
              >
                {"icon" in tab && tab.icon && <tab.icon className="w-3.5 h-3.5" />}
                {tab.label}
                <span className="text-gray-400 dark:text-gray-600 ml-0.5">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Controls — Row 2: Sort + Search */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        {/* Sort */}
        <div className="flex gap-1 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.03] rounded-lg p-1 border border-gray-200 dark:border-dld-white/10 w-fit">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSortBy(opt.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                sortBy === opt.id ? "bg-dld-violet/15 text-dld-violet" : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
              }`}
            >
              {opt.icon && <opt.icon className="w-3.5 h-3.5" />}
              {opt.label}
            </button>
          ))}
        </div>
        {/* Search */}
        {mode === "next" && (
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-700 dark:text-gray-300 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topics..."
              className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors"
            />
          </div>
        )}
      </div>

      {/* List */}
      {mode === "past" ? (
        <div className="space-y-2">
          {pastTopics.map((topic) => (
            <div key={topic.id} className="relative flex gap-3 p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 border-l-2 border-l-emerald-500/40 hover:border-gray-300 dark:hover:border-dld-white/20 hover:border-l-emerald-500/60 transition-colors">
              {/* Covered badge */}
              <div className="flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-xs font-semibold flex-shrink-0 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-[10px]">Covered</span>
              </div>
              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2 mb-1">
                  {topic.type === "question" ? (
                    <HelpCircle className="w-4 h-4 text-cyan-500 flex-shrink-0 mt-0.5" />
                  ) : (
                    <Lightbulb className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                  )}
                  <p className="text-sm text-gray-900 dark:text-white leading-snug">{topic.text}</p>
                </div>
                {topic.coveredIn && (
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <BookOpen className="w-3 h-3 text-gray-400 dark:text-gray-600 flex-shrink-0" />
                    <span className="text-xs text-gray-500 italic truncate max-w-xs">&ldquo;{topic.coveredIn.episodeTitle}&rdquo;</span>
                    <span className="text-xs text-gray-400 dark:text-gray-600">·</span>
                    <span className="text-xs text-emerald-500/80">{topic.coveredIn.guest}</span>
                    <span className="text-xs text-gray-400 dark:text-gray-600">·</span>
                    <span className="text-xs text-gray-400 dark:text-gray-600">{topic.coveredIn.date}</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  {topic.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Fan-submitted topic list */
        <div className="space-y-2">
          {filtered.map((topic) => {
            const isVoted = votedIds.has(topic.id);
            return (
              <div key={topic.id} className="relative flex gap-3 p-4 rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:border-gray-300 dark:hover:border-dld-white/20 transition-colors">
                {/* Share — top right */}
                <button
                  onClick={() => onShare?.({ type: "topic", text: topic.text, topicType: topic.type, upvotes: topic.upvotes, submitter: topic.submitter.name, guestContext: topic.guestContext })}
                  className="absolute top-3 right-3 text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-1"
                  title="Share"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
                {/* Upvote */}
                <button
                  onClick={() => handleUpvote(topic.id)}
                  className={`flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-lg text-xs font-semibold transition-all flex-shrink-0 self-start ${
                    isVoted
                      ? "bg-dld-violet/20 text-dld-violet border border-dld-violet/30"
                      : "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300"
                  }`}
                >
                  <ChevronUp className={`w-4 h-4 ${isVoted ? "text-dld-violet" : ""}`} />
                  {topic.upvotes + (isVoted ? 1 : 0)}
                </button>
                {/* Content */}
                <div className="flex-1 min-w-0 pr-6">
                  <div className="flex items-start gap-2 mb-1">
                    {topic.type === "question" ? (
                      <HelpCircle className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
                    ) : (
                      <Lightbulb className="w-4 h-4 text-dld-gold2 flex-shrink-0 mt-0.5" />
                    )}
                    <p className="text-sm text-gray-900 dark:text-white leading-snug">{topic.text}</p>
                  </div>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className="text-xs text-gray-500">by {topic.submitter.name}</span>
                    {topic.guestContext && (
                      <span className="text-xs text-dld-violet/80">{topic.guestContext}</span>
                    )}
                    <span className="text-xs text-gray-400 dark:text-gray-600">{topic.createdAt}</span>
                    {topic.tags.slice(0, 2).map((tag) => (
                      <span key={tag} className="px-1.5 py-0.5 text-[10px] rounded bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Submit input — hidden on past episodes tab */}
      {mode !== "past" && (
        <div className="mt-4 flex items-center gap-2 p-3 rounded-xl bg-gray-50 dark:bg-dld-white/[0.02] border border-dashed border-gray-200 dark:border-dld-white/10">
          <MessageSquare className="w-4 h-4 text-gray-400 dark:text-gray-600 flex-shrink-0" />
          <input
            type="text"
            placeholder="Submit Your Own Question"
            className="flex-1 bg-transparent text-sm text-gray-500 dark:text-gray-400 placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none"
            readOnly
          />
        </div>
      )}
    </V3SectionHeader>
  );
}
