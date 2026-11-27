"use client";

import React, { useState } from "react";
import { Briefcase, ChevronDown, ChevronUp, HandCoins, Heart, MessageSquare, Share2 } from "lucide-react";
import { toast } from "sonner";
import { V3ResponsiveModal } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import type { ActivityItem, ActivityKind } from "./types";
import type { StudioState } from "./useStudio";

interface ActivityFeedV2Props {
  studio: StudioState;
}

type ActivityFilter = "all" | ActivityKind;

const FILTERS: Array<{ id: ActivityFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "vote", label: "Votes" },
  { id: "topic", label: "Questions" },
  { id: "pledge", label: "Pledges" },
  { id: "share", label: "Shares" },
  { id: "follow", label: "Follows" },
  { id: "sponsor", label: "Sponsors" },
];

const KIND_ICON: Record<ActivityKind, React.ComponentType<{ className?: string }>> = {
  vote: ChevronUp,
  topic: MessageSquare,
  pledge: HandCoins,
  share: Share2,
  follow: Heart,
  sponsor: Briefcase,
};

/** How many rows the Overview card shows before "View all". */
const PREVIEW_ROWS = 8;

function Row({ item, expanded, onToggle }: { item: ActivityItem; expanded: boolean; onToggle: () => void }) {
  const Icon = KIND_ICON[item.kind];
  return (
    <li data-activity-row={item.id} data-activity-kind={item.kind} className="px-5">
      <div className="flex items-start gap-3 py-3">
        <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />
        <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{item.text}</span>
        <span className="font-mono flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
          {item.dateLabel}
        </span>
        <button
          type="button"
          aria-label={expanded ? `Hide detail for ${item.actor}` : `Show detail for ${item.actor}`}
          aria-expanded={expanded}
          data-activity-caret={item.id}
          onClick={onToggle}
          className="flex-shrink-0 rounded p-0.5 text-gray-400 transition-colors hover:text-gray-900 dark:hover:text-white"
        >
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {expanded && (
        <div
          data-activity-detail={item.id}
          className="mb-3 ml-7 rounded-lg border border-gray-200 bg-gray-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
        >
          <dl className="space-y-1.5 text-xs">
            <div className="flex gap-2">
              <dt className="w-16 flex-shrink-0 text-gray-400 dark:text-gray-500">Who</dt>
              <dd className="min-w-0 flex-1 text-gray-700 dark:text-gray-200">{item.actor}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-16 flex-shrink-0 text-gray-400 dark:text-gray-500">When</dt>
              <dd className="font-mono min-w-0 flex-1 text-gray-700 dark:text-gray-200">{item.when}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-16 flex-shrink-0 text-gray-400 dark:text-gray-500">Context</dt>
              <dd className="min-w-0 flex-1 leading-relaxed text-gray-700 dark:text-gray-200">{item.context}</dd>
            </div>
          </dl>
          <Button
            size="sm"
            className="mt-3"
            data-activity-action={item.id}
            onClick={() =>
              toast.success(`${item.ctaLabel}: ${item.actor}`, {
                description: "Prototype: the message composer opens here in the real studio.",
              })
            }
          >
            {item.ctaLabel}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * Live activity as the daily read: filterable by what happened, expandable to
 * who did it and what to do about it. Every row offers exactly one next move,
 * so the feed is actionable rather than decorative.
 */
export function ActivityFeedV2({ studio }: ActivityFeedV2Props) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [viewAll, setViewAll] = useState(false);

  const all = studio.data.activity;
  const filtered = filter === "all" ? all : all.filter((a) => a.kind === filter);
  const preview = filtered.slice(0, PREVIEW_ROWS);

  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id));

  const pills = (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter activity">
      {FILTERS.map((f) => {
        const count = f.id === "all" ? all.length : all.filter((a) => a.kind === f.id).length;
        return (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={f.id === filter}
            data-activity-filter={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              f.id === filter
                ? "bg-dld-violet text-white"
                : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {f.label}
            <span className="ml-1 tabular-nums opacity-60">{count}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <section className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900">
      <div className="border-b border-gray-100 px-5 py-4 dark:border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">Live activity</h3>
          <button
            type="button"
            data-activity-view-all
            onClick={() => setViewAll(true)}
            className="text-sm font-medium text-dld-violet hover:underline"
          >
            View all
          </button>
        </div>
        <div className="mt-3">{pills}</div>
      </div>

      {preview.length === 0 ? (
        <p className="px-5 py-6 text-sm text-gray-500 dark:text-gray-400">Nothing of this kind yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-white/5">
          {preview.map((item) => (
            <Row key={item.id} item={item} expanded={expanded === item.id} onToggle={() => toggle(item.id)} />
          ))}
        </ul>
      )}

      <V3ResponsiveModal
        isOpen={viewAll}
        onClose={() => setViewAll(false)}
        title="All activity"
        maxWidth="max-w-2xl"
      >
        <div data-activity-modal className="pb-8">
          <div className="px-6 pb-3">{pills}</div>
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {filtered.map((item) => (
              <Row
                key={`m-${item.id}`}
                item={item}
                expanded={expanded === item.id}
                onToggle={() => toggle(item.id)}
              />
            ))}
          </ul>
          <p className="px-6 pt-4 text-xs text-gray-400 dark:text-gray-500">
            Showing {filtered.length} of {all.length} recorded events.
          </p>
        </div>
      </V3ResponsiveModal>
    </section>
  );
}
