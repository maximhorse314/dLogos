"use client";

import React, { useState } from "react";
import { Check, Eye, EyeOff, Star } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { formatCount } from "./studioLogic";
import type { TopicRow } from "./types";
import type { StudioState } from "./useStudio";

interface TopicsTabProps {
  studio: StudioState;
}

type TopicFilter = "all" | "question" | "statement" | "featured" | "answered" | "hidden";

const FILTERS: Array<{ id: TopicFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "question", label: "Questions" },
  { id: "statement", label: "Statements" },
  { id: "featured", label: "Featured" },
  { id: "answered", label: "Answered" },
];

const MAX_VOTER_CHIPS = 3;

/**
 * Hidden topics are excluded from every other view — the Hidden pill is the
 * only way back to them, which is what makes hiding feel like a real action.
 */
function matches(t: TopicRow, f: TopicFilter): boolean {
  if (f === "hidden") return t.state === "hidden";
  if (t.state === "hidden") return false;
  if (f === "all") return true;
  if (f === "question" || f === "statement") return t.type === f;
  return t.state === f;
}

export function TopicsTab({ studio }: TopicsTabProps) {
  const [filter, setFilter] = useState<TopicFilter>("all");
  const rows = studio.topics.filter((t) => matches(t, filter));
  const hiddenCount = studio.topics.filter((t) => t.state === "hidden").length;

  const setState = (t: TopicRow, next: TopicRow["state"], message: string) => {
    studio.setTopicState(t.id, next);
    toast.success(message);
  };

  const exportBrief = () => {
    const visible = studio.topics.filter((t) => t.state !== "hidden");
    const section = (label: string, type: TopicRow["type"]) => {
      const items = visible
        .filter((t) => t.type === type)
        .sort((a, b) => b.upvotes - a.upvotes)
        .map((t) => `- ${t.text} · ${t.upvotes} upvotes${t.guestName ? ` (${t.guestName})` : ""}`);
      return items.length ? [label, ...items, ""] : [];
    };
    const brief = [
      `${studio.data.podcast.name}: show prep`,
      "",
      ...section("QUESTIONS", "question"),
      ...section("STATEMENTS", "statement"),
    ].join("\n");
    void copyText(brief, "Show-prep brief copied", "Paste it straight into your prep doc.");
  };

  const iconBtn =
    "rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 dark:hover:bg-white/10";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Topics &amp; questions
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            What your audience wants covered. Use it as show prep.
          </p>
        </div>
        <Button variant="secondary" size="sm" data-export-brief onClick={exportBrief}>
          Export for show prep
        </Button>
      </div>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter topics">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={f.id === filter}
            data-topic-filter={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              f.id === filter
                ? "bg-dld-violet text-white"
                : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {f.label}
          </button>
        ))}
        {hiddenCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={filter === "hidden"}
            data-topic-filter="hidden"
            onClick={() => setFilter("hidden")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === "hidden"
                ? "bg-dld-violet text-white"
                : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            Hidden <span className="tabular-nums opacity-60">({hiddenCount})</span>
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15">
          Nothing here yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((t) => {
            const isHidden = t.state === "hidden";
            const isAnswered = t.state === "answered";
            return (
              <li
                key={t.id}
                data-topic-row={t.id}
                data-topic-state={t.state}
                className={`rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900 ${
                  isHidden ? "opacity-50" : ""
                }`}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <span
                    aria-hidden
                    className="font-mono mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border border-gray-200 text-xs text-gray-500 dark:border-white/10 dark:text-gray-400"
                  >
                    {t.type === "question" ? "?" : "◆"}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[15px] leading-relaxed ${
                        isAnswered ? "text-gray-400 dark:text-gray-500" : "text-gray-800 dark:text-gray-100"
                      }`}
                    >
                      {isAnswered && <Check className="mr-1.5 inline h-4 w-4 text-emerald-500" />}
                      {t.text}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {t.guestName && (
                        <span className="flex items-center gap-1.5">
                          <GoldRingAvatar name={t.guestName} size="sm" className="!h-4 !w-4" />
                          <span className="text-xs text-gray-500 dark:text-gray-400">{t.guestName}</span>
                        </span>
                      )}
                      <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
                        ▲ {formatCount(t.upvotes)} · {t.comments} comments
                      </span>
                      <span className="flex items-center gap-1">
                        {t.voters.slice(0, MAX_VOTER_CHIPS).map((v) => (
                          <HexagonVoterAvatar key={v} src={null} alt={v} initials={initialsOf(v)} size="xs" />
                        ))}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title={t.state === "featured" ? "Unfeature" : "Feature on the page"}
                      aria-label={t.state === "featured" ? "Unfeature topic" : "Feature topic"}
                      data-topic-feature={t.id}
                      onClick={() =>
                        t.state === "featured"
                          ? setState(t, "normal", "Removed from featured")
                          : setState(t, "featured", "Featured on your page")
                      }
                      className={`${iconBtn} ${
                        t.state === "featured" ? "text-[#947845] dark:text-[#FFCC5F]" : ""
                      }`}
                    >
                      <Star className="h-4 w-4" fill={t.state === "featured" ? "currentColor" : "none"} />
                    </button>

                    <button
                      type="button"
                      title={isAnswered ? "Mark unanswered" : "Mark answered"}
                      aria-label={isAnswered ? "Mark topic unanswered" : "Mark topic answered"}
                      data-topic-answer={t.id}
                      onClick={() =>
                        isAnswered
                          ? setState(t, "normal", "Marked unanswered")
                          : setState(t, "answered", "Marked answered")
                      }
                      className={`${iconBtn} ${isAnswered ? "text-emerald-500" : ""}`}
                    >
                      <Check className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      title={isHidden ? "Unhide" : "Hide from your page"}
                      aria-label={isHidden ? "Unhide topic" : "Hide topic"}
                      data-topic-hide={t.id}
                      onClick={() =>
                        isHidden
                          ? setState(t, "normal", "Visible again")
                          : setState(t, "hidden", "Hidden from your page")
                      }
                      className={iconBtn}
                    >
                      {isHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
