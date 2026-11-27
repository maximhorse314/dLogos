"use client";

import React, { useMemo, useRef, useState } from "react";
import { ChevronUp, HelpCircle, Lightbulb } from "lucide-react";
import type { ConversationData, ConversationTopic } from "./types";
import { targetPillClasses } from "./duoTokens";
import { SectionShell } from "./SectionShell";

interface TopicsSectionProps {
  data: ConversationData;
  topics: ConversationTopic[];
  votedTopicIds: ReadonlySet<string>;
  onUpvote: (id: string) => void;
  onSuggest: (text: string) => void;
}

type Tab = "all" | "topics" | "questions";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "all", label: "All" },
  { id: "topics", label: "Topics" },
  { id: "questions", label: "Questions" },
];

function targetLabel(topic: ConversationTopic, data: ConversationData): string {
  if (topic.target === "A") return `For ${data.speakerA.shortName}`;
  if (topic.target === "B") return `For ${data.speakerB.shortName}`;
  return "For both";
}

function TopicRow({
  topic,
  data,
  voted,
  onUpvote,
}: {
  topic: ConversationTopic;
  data: ConversationData;
  voted: boolean;
  onUpvote: () => void;
}) {
  // Row anatomy mirrors the nomination page's TopicQuestionCard: vote stack →
  // type icon + text inline → trailing slot (side pill where the real page
  // puts its star/share icon row).
  return (
    <div className="group flex items-center gap-4 border-b border-gray-100 py-5 last:border-0 dark:border-dld-white/5">
      <button
        type="button"
        onClick={onUpvote}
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
}

export function TopicsSection({ data, topics, votedTopicIds, onUpvote, onSuggest }: TopicsSectionProps) {
  const [tab, setTab] = useState<Tab>("all");
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visible = useMemo(() => {
    if (tab === "topics") return topics.filter((t) => t.type === "topic");
    if (tab === "questions") return topics.filter((t) => t.type === "question");
    return topics;
  }, [tab, topics]);

  const submitDraft = () => {
    const text = draft.trim();
    if (!text) return;
    onSuggest(text);
    setDraft("");
  };

  return (
    <SectionShell
      id="shape"
      kicker="Shape the episode"
      title="Shape What Gets Discussed"
      subtitle="Suggest topics and questions you want covered"
      rightContent={
        <button
          type="button"
          onClick={() => inputRef.current?.focus()}
          className="gradient-btn font-author relative flex items-center gap-2 overflow-hidden rounded-lg bg-dld-violet px-4 py-2 text-sm font-medium text-white transition-all duration-200 active:scale-95"
        >
          <Lightbulb className="h-4 w-4" aria-hidden />
          Suggest a Topic
        </button>
      }
    >
      {/* Underline tab bar, matching the nomination page's */}
      <div className="flex items-center gap-6 border-b border-gray-200 dark:border-dld-white/10">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative pb-3 text-sm font-medium transition ${
              tab === t.id
                ? "text-gray-900 dark:text-white"
                : "text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
            }`}
          >
            {t.label}
            {tab === t.id && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gray-900 dark:bg-white" />
            )}
          </button>
        ))}
      </div>

      <div>
        {visible.map((topic) => (
          <TopicRow
            key={topic.id}
            topic={topic}
            data={data}
            voted={votedTopicIds.has(topic.id)}
            onUpvote={() => onUpvote(topic.id)}
          />
        ))}
      </div>

      {/* Inline suggest — appends locally in the prototype */}
      <div className="mt-4 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitDraft();
          }}
          placeholder={`Suggest a topic or question for ${data.speakerA.shortName} and ${data.speakerB.shortName}…`}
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
