"use client";

import React, { useState } from "react";
import { Check, Eye, EyeOff, Search, Sparkles, Star } from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar, V3ResponsiveModal } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { MicroCampaign } from "./MicroCampaign";
import { TopicDetailModal } from "./TopicDetailModal";
import {
  formatCount, liveCampaigns, matchesTopicTarget, searchTopics, TOPIC_TARGET_FILTERS, topicTargetLabel,
} from "./studioLogic";
import type { TopicTargetFilter } from "./studioLogic";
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

const TARGET_CHIP: Record<string, string> = {
  host: "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300",
  guest: "bg-emerald-500/10 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
  nomination: "bg-[#947845]/10 text-[#947845] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]",
};

/**
 * v1 sorted questions by type. But type is not the job: a question the host
 * answers, a question to put to a booked guest, and a question riding an open
 * campaign are three different pieces of work, and the row never said which.
 *
 * v2 states the target on every row and filters by it, which is the whole
 * restructure. Everything else here (search, the click-in, featuring onto a
 * named surface, the campaign composer) exists to close the gap between
 * reading a question and doing something about it.
 */
export function TopicsTab({ studio }: TopicsTabProps) {
  const [filter, setFilter] = useState<TopicFilter>("all");
  const [target, setTarget] = useState<TopicTargetFilter>("all");
  // The open topic lives in useStudio, not here: studio search opens a
  // question from the shell, before this tab is mounted.
  const openId = studio.openTopicId;
  const setOpenId = studio.openTopic;
  const [featuring, setFeaturing] = useState<TopicRow | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const searched = searchTopics(studio.topics, studio.topicSearch);
  const rows = searched.filter((t) => matches(t, filter) && matchesTopicTarget(t, target));
  const hiddenCount = studio.topics.filter((t) => t.state === "hidden").length;
  const openTopic = studio.topics.find((t) => t.id === openId) ?? null;

  const visible = studio.topics.filter((t) => t.state !== "hidden");
  const byTarget = (k: string) => visible.filter((t) => t.target.kind === k).length;
  const totalUpvotes = visible.reduce((n, t) => n + t.upvotes, 0);
  const totalComments = visible.reduce((n, t) => n + t.comments, 0);

  const surfaces = [
    { id: "podcast", label: `${studio.data.podcast.name} page` },
    ...liveCampaigns(studio.data.campaigns, studio.guests).map((c) => ({
      id: c.guestId,
      label: `${c.guestName} nomination page`,
    })),
  ];

  const setState = (t: TopicRow, next: TopicRow["state"], message: string) => {
    studio.setTopicState(t.id, next);
    toast.success(message);
  };

  const exportBrief = () => {
    const section = (label: string, type: TopicRow["type"]) => {
      const items = visible
        .filter((t) => t.type === type)
        .sort((a, b) => b.upvotes - a.upvotes)
        .map((t) => `- ${t.text} · ${t.upvotes} upvotes · ${topicTargetLabel(t)}`);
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

  const summary = [
    `${studio.data.podcast.name}: what your audience is arguing about.`,
    `${formatCount(visible.length)} live topics, ${formatCount(totalUpvotes)} upvotes and ${formatCount(totalComments)} comments behind them.`,
    studio.data.topicsInsight,
    `${byTarget("nomination")} of these ride open nominations, ${byTarget("guest")} are for a guest already booked, and ${byTarget("host")} are aimed at you.`,
  ].join("\n\n");

  const iconBtn =
    "rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 dark:hover:bg-white/10";

  const pill = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      active ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Topics and questions</span>
          <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">
            Questions sitting on a page do nothing
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            What your audience wants covered, sorted by who has to answer it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" data-topic-summary-open onClick={() => setSummaryOpen(true)}>
            <Sparkles className="mr-1.5 h-3.5 w-3.5" /> AI summary
          </Button>
          <Button variant="secondary" size="sm" data-export-brief onClick={exportBrief}>
            Export for show prep
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
        />
        <label className="sr-only" htmlFor="topic-search">
          Search topics and questions
        </label>
        <input
          id="topic-search"
          data-topic-search
          type="search"
          value={studio.topicSearch}
          onChange={(e) => studio.setTopicSearch(e.target.value)}
          placeholder="Search a question, a guest, or the person who asked it"
          className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white"
        />
      </div>

      {/* Filters */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter topics">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === filter}
              data-topic-filter={f.id}
              onClick={() => setFilter(f.id)}
              className={pill(f.id === filter)}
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
              className={pill(filter === "hidden")}
            >
              Hidden <span className="tabular-nums opacity-60">({hiddenCount})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter by who it is for">
          <span className="mr-1 text-xs uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500">For</span>
          {TOPIC_TARGET_FILTERS.map((f) => {
            const count =
              f.id === "all" ? visible.length : visible.filter((t) => t.target.kind === f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={f.id === target}
                data-topic-target={f.id}
                onClick={() => setTarget(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  f.id === target
                    ? "bg-dld-violet text-white"
                    : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                {f.label} <span className="tabular-nums opacity-60">{count}</span>
              </button>
            );
          })}
        </div>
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
            const surface = studio.topicSurfaces[t.id];
            return (
              <li
                key={t.id}
                data-topic-row={t.id}
                data-topic-state={t.state}
                data-topic-target-kind={t.target.kind}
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        data-topic-target-chip={t.id}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TARGET_CHIP[t.target.kind]}`}
                      >
                        {topicTargetLabel(t)}
                      </span>
                      {t.state === "featured" && (
                        <span
                          data-topic-surface={t.id}
                          className="font-mono text-[11px] text-gray-500 dark:text-gray-400"
                        >
                          on {surface ?? `${studio.data.podcast.name} page`}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      data-topic-open={t.id}
                      onClick={() => setOpenId(t.id)}
                      className="mt-1.5 block w-full text-left"
                    >
                      <span
                        className={`text-[15px] leading-relaxed ${
                          isAnswered ? "text-gray-400 dark:text-gray-500" : "text-gray-800 dark:text-gray-100"
                        }`}
                      >
                        {isAnswered && <Check className="mr-1.5 inline h-4 w-4 text-emerald-500" />}
                        {t.text}
                      </span>
                    </button>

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
                      title={t.state === "featured" ? "Take off the page" : "Feature on a page"}
                      aria-label={t.state === "featured" ? "Unfeature topic" : "Feature topic"}
                      data-topic-feature={t.id}
                      onClick={() => {
                        if (t.state === "featured") {
                          studio.unfeatureTopic(t.id);
                          toast.success("Taken off the page");
                        } else {
                          setFeaturing(t);
                        }
                      }}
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

      <MicroCampaign studio={studio} />

      <TopicDetailModal
        studio={studio}
        topic={openTopic}
        onClose={() => setOpenId(null)}
        onFeature={(t) => {
          setOpenId(null);
          setFeaturing(t);
        }}
      />

      {/* Where to feature it */}
      <V3ResponsiveModal
        isOpen={!!featuring}
        onClose={() => setFeaturing(null)}
        title="Feature on a page"
        maxWidth="max-w-lg"
      >
        {featuring && (
          <div data-feature-modal={featuring.id} className="px-6 pb-8">
            <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
              Pick where this appears. A question on the right page is the first thing a new visitor reads.
            </p>
            <p className="mt-3 rounded-lg border border-gray-200 p-3 text-[13px] leading-relaxed text-gray-700 dark:border-white/10 dark:text-gray-200">
              {featuring.text}
            </p>
            <ul className="mt-4 space-y-2">
              {surfaces.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    data-feature-surface={s.id}
                    onClick={() => {
                      studio.featureTopicOn(featuring.id, s.label);
                      toast.success(`Featured on ${s.label}`);
                      setFeaturing(null);
                    }}
                    className="w-full rounded-lg border border-gray-200 px-4 py-3 text-left text-sm text-gray-800 transition-colors hover:border-dld-violet/40 dark:border-white/10 dark:text-gray-100"
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </V3ResponsiveModal>

      {/* AI summary */}
      <V3ResponsiveModal
        isOpen={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        title="What is hot right now"
        maxWidth="max-w-2xl"
      >
        <div data-topic-summary className="space-y-5 px-6 pb-8">
          <div className="grid grid-cols-3 gap-2">
            {[
              { k: "host", label: "For you", value: byTarget("host") },
              { k: "guest", label: "For a guest", value: byTarget("guest") },
              { k: "nomination", label: "On nominations", value: byTarget("nomination") },
            ].map((s) => (
              <div
                key={s.k}
                data-summary-stat={s.k}
                className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 dark:border-white/5 dark:bg-white/[0.03]"
              >
                <div className="text-[10px] uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  {s.label}
                </div>
                <div className="font-author mt-1 text-lg font-semibold tabular-nums text-gray-900 dark:text-white">
                  {s.value}
                </div>
              </div>
            ))}
          </div>

          {summary.split("\n\n").map((p) => (
            <p key={p} className="text-sm leading-relaxed text-gray-700 dark:text-gray-200">
              {p}
            </p>
          ))}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              data-topic-summary-copy
              onClick={() => void copyText(summary, "Summary copied", "Paste it into your prep doc.")}
            >
              Copy summary
            </Button>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">
              Generated from your board. Illustrative.
            </span>
          </div>
        </div>
      </V3ResponsiveModal>
    </div>
  );
}
