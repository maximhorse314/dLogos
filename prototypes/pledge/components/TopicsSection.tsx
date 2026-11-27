"use client";

import React, { useState } from "react";
import { ArrowBigUp, Plus } from "lucide-react";
import { toast } from "sonner";
import { SectionShell } from "./SectionShell";
import type { Topic } from "./types";

interface TopicsSectionProps {
  topics: Topic[];
}

/**
 * Topics & Questions, compact: the activist's "voice" move, kept on the page
 * so the arc (vote → voice → stake → reach) is intact around the pot.
 * Upvotes are local state; suggesting appends locally.
 */
export function TopicsSection({ topics: seed }: TopicsSectionProps) {
  const [topics, setTopics] = useState(seed);
  const [upvoted, setUpvoted] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState("");

  const toggleUpvote = (id: string) => {
    setUpvoted((prev) => {
      const next = new Set(prev);
      const delta = next.has(id) ? -1 : 1;
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setTopics((list) => list.map((t) => (t.id === id ? { ...t, upvotes: t.upvotes + delta } : t)));
      return next;
    });
  };

  const suggest = () => {
    const text = draft.trim();
    if (!text) return;
    setTopics((list) => [...list, { id: `t-${list.length + 1}`, text, upvotes: 1 }]);
    setUpvoted((prev) => new Set(prev).add(`t-${topics.length + 1}`));
    setDraft("");
    toast.success("Topic added — the crowd decides what gets asked.");
  };

  const sorted = [...topics].sort((a, b) => b.upvotes - a.upvotes);

  return (
    <SectionShell
      id="shape"
      title="Shape What Gets Discussed"
      subtitle="The crowd writes the run of show. Upvote what they must talk about."
    >
      <ul className="space-y-2">
        {sorted.map((topic) => {
          const active = upvoted.has(topic.id);
          return (
            <li
              key={topic.id}
              className="flex items-center gap-3 rounded-xl border border-gray-200 px-4 py-3 dark:border-white/10 dark:bg-white/[0.02]"
            >
              <button
                type="button"
                onClick={() => toggleUpvote(topic.id)}
                aria-pressed={active}
                className={`flex flex-shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular-nums transition-colors ${
                  active
                    ? "border-dld-violet bg-dld-violet/10 text-dld-violet dark:text-white"
                    : "border-gray-200 text-gray-500 hover:border-gray-400 dark:border-white/15 dark:hover:border-white/40"
                }`}
              >
                <ArrowBigUp className={`h-4 w-4 ${active ? "fill-current" : ""}`} />
                {topic.upvotes}
              </button>
              <span className="font-dm-sans text-sm leading-snug text-gray-800 dark:text-gray-200">{topic.text}</span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") suggest();
          }}
          placeholder="What must they talk about?"
          className="font-dm-sans min-w-0 flex-1 rounded-xl border border-gray-200 bg-transparent px-4 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-dld-violet dark:border-white/15 dark:text-white"
        />
        <button
          type="button"
          onClick={suggest}
          className="flex flex-shrink-0 items-center gap-1.5 rounded-xl bg-dld-violet/10 px-4 text-sm font-semibold text-dld-violet transition-colors hover:bg-dld-violet/20 dark:text-white"
        >
          <Plus className="h-4 w-4" /> Suggest
        </button>
      </div>
    </SectionShell>
  );
}
