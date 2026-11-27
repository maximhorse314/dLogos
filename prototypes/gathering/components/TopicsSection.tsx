"use client";

import React, { useRef, useState } from "react";
import { ChevronUp, HelpCircle, Lightbulb } from "lucide-react";
import type { GatheringData, GatheringTopic, TopicTarget } from "./types";
import { SectionShell } from "./SectionShell";

interface TopicsSectionProps {
  data: GatheringData;
  topics: GatheringTopic[];
  votedTopicIds: ReadonlySet<string>;
  onUpvote: (id: string) => void;
  onSuggest: (text: string) => void;
}

function targetPillClasses(target: TopicTarget): string {
  if (target === "A") {
    return "bg-amber-50 text-amber-700 ring-1 ring-amber-500/30 dark:bg-amber-400/10 dark:text-amber-300";
  }
  if (target === "B") {
    return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  return "bg-gray-100 text-gray-600 ring-1 ring-gray-400/30 dark:bg-dld-white/10 dark:text-gray-300";
}

function targetLabel(topic: GatheringTopic, data: GatheringData): string {
  if (topic.target === "A") return `For ${data.speakerA.shortName}`;
  if (topic.target === "B") return `For ${data.speakerB.shortName}`;
  return "For both";
}

/**
 * "Shape the circle": the audience-circle questions come straight off this
 * list, top votes first, asked by the people who wrote them.
 */
export function TopicsSection({ data, topics, votedTopicIds, onUpvote, onSuggest }: TopicsSectionProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const submitDraft = () => {
    const text = draft.trim();
    if (!text) return;
    onSuggest(text);
    setDraft("");
  };

  return (
    <SectionShell
      id="shape"
      kicker="Shape the circle"
      title="What Should They Tackle?"
      subtitle="The audience circle at 10:15 runs on this list, top votes first, asked in person by whoever wrote them."
      rightContent={
        <button
          type="button"
          onClick={() => inputRef.current?.focus()}
          className="gradient-btn font-author relative flex items-center gap-2 overflow-hidden rounded-lg bg-dld-violet px-4 py-2 text-sm font-medium text-white transition-all duration-200 active:scale-95"
        >
          <Lightbulb className="h-4 w-4" aria-hidden />
          Suggest a Question
        </button>
      }
    >
      <div>
        {topics.map((topic) => {
          const voted = votedTopicIds.has(topic.id);
          return (
            <div
              key={topic.id}
              className="group flex items-center gap-4 border-b border-gray-100 py-5 last:border-0 dark:border-dld-white/5"
            >
              <button
                type="button"
                onClick={() => onUpvote(topic.id)}
                aria-pressed={voted}
                aria-label={`Upvote: ${topic.text}`}
                className={`flex min-w-[48px] flex-col items-center gap-1 rounded-lg px-3 py-2 transition ${
                  voted
                    ? "border border-dld-violet/50 bg-dld-violet/20 text-dld-violet ring-1 ring-dld-violet/30"
                    : "bg-gray-100 text-gray-500 hover:text-gray-900 dark:bg-dld-white/5 dark:hover:text-white"
                }`}
              >
                <ChevronUp className="h-4 w-4" aria-hidden />
                <span className="text-xs font-semibold tabular-nums">{topic.votes.toLocaleString()}</span>
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {topic.type === "question" ? (
                  <HelpCircle className="h-4 w-4 flex-shrink-0 text-violet-500" aria-hidden />
                ) : (
                  <Lightbulb className="h-4 w-4 flex-shrink-0 text-amber-500" aria-hidden />
                )}
                <p className="font-dm-sans text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                  {topic.text}
                </p>
              </div>

              <span
                className={`hidden flex-shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] sm:inline-flex ${targetPillClasses(topic.target)}`}
              >
                {targetLabel(topic, data)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitDraft();
          }}
          placeholder={`Ask ${data.speakerA.shortName} and ${data.speakerB.shortName} something worth the trip…`}
          className="font-dm-sans min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-dld-violet focus:outline-none focus:ring-1 focus:ring-dld-violet dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:text-white"
        />
        <button
          type="button"
          onClick={submitDraft}
          className="gradient-btn font-author relative overflow-hidden rounded-lg bg-dld-violet px-4 py-2 text-sm font-medium text-white transition-all duration-200 active:scale-95"
        >
          <span className="hidden sm:inline">Suggest</span>
          <Lightbulb className="h-4 w-4 sm:hidden" aria-hidden />
        </button>
      </div>
    </SectionShell>
  );
}
