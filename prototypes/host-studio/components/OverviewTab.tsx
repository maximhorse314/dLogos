"use client";

import React from "react";
import { ChevronUp, HandCoins, Heart, MessageSquare, Share2 } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { StatCard } from "./StatCard";
import { copyText } from "./copyText";
import { formatCount, formatUsd, HOT_TOPIC_UPVOTES } from "./studioLogic";
import type { ActivityItem, StatPeriod, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface OverviewTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

const PERIODS: StatPeriod[] = ["7d", "30d", "90d"];
const PERIOD_LABEL: Record<StatPeriod, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days" };

const KIND_ICON: Record<ActivityItem["kind"], React.ComponentType<{ className?: string }>> = {
  vote: ChevronUp,
  topic: MessageSquare,
  pledge: HandCoins,
  share: Share2,
  follow: Heart,
};

export function OverviewTab({ studio, onNavigate }: OverviewTabProps) {
  const stats = studio.data.stats[studio.period];
  const periodWord = `vs previous ${PERIOD_LABEL[studio.period]}`;
  const publicUrl = `https://dlogos.xyz/podcasts/${studio.data.podcast.slug}`;

  const newGuests = studio.guests.filter((g) => g.status === "new").length;
  const hotTopics = studio.topics.filter((t) => t.state === "normal" && t.upvotes >= HOT_TOPIC_UPVOTES).length;
  const remainingSetup = studio.checklist.filter((c) => !c.done).length;

  interface AttentionRow {
    id: string;
    label: string;
    count: number;
    cta: string;
    tab: StudioTabId;
  }

  const attentionRows: AttentionRow[] = [
    { id: "guests", label: "New guest requests to review", count: newGuests, cta: "Review", tab: "guests" },
    { id: "topics", label: "Hot questions still unanswered", count: hotTopics, cta: "Answer", tab: "topics" },
    { id: "setup", label: "Setup steps left", count: remainingSetup, cta: "Finish setup", tab: "grow" },
  ];
  const attention = attentionRows.filter((row) => row.count > 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          Your show at a glance
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="Stat period">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === studio.period}
              data-period={p}
              onClick={() => studio.setPeriod(p)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                p === studio.period
                  ? "bg-dld-violet text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Votes" value={formatCount(stats.votes)} delta={stats.votesDelta} deltaLabel={periodWord} />
        <StatCard label="New fans" value={formatCount(stats.newFans)} delta={stats.newFansDelta} deltaLabel={periodWord} />
        <StatCard label="Page views" value={formatCount(stats.pageViews)} delta={stats.pageViewsDelta} deltaLabel={periodWord} />
        <StatCard
          label="Pledged"
          value={formatUsd(stats.pledgedCents)}
          delta={stats.pledgedCentsDelta ? Math.round(stats.pledgedCentsDelta / 100) : 0}
          deltaLabel={`dollars ${periodWord}`}
          note="Pledged by fans. Charged only if the episode happens."
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <section className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900">
          <h3 className="font-author border-b border-gray-100 px-5 py-4 text-base font-semibold text-gray-900 dark:border-white/5 dark:text-white">
            Live activity
          </h3>
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {studio.data.activity.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <li key={item.id} className="flex items-start gap-3 px-5 py-3">
                  <Icon className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />
                  <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{item.text}</span>
                  <span className="font-mono flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
                    {item.dateLabel}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* self-start so this short card hugs its content rather than
            stretching to the height of the activity feed beside it. */}
        <section className="self-start rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900">
          <h3 className="font-author border-b border-gray-100 px-5 py-4 text-base font-semibold text-gray-900 dark:border-white/5 dark:text-white">
            Needs attention
          </h3>
          {attention.length === 0 ? (
            <p className="px-5 py-4 text-sm text-gray-500 dark:text-gray-400">
              Nothing waiting on you. Rare. Enjoy it.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-white/5">
              {attention.map((row) => (
                <li key={row.id} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="font-mono flex h-6 min-w-6 items-center justify-center rounded-full border border-[#947845]/30 px-1.5 text-xs font-semibold tabular-nums text-[#947845] dark:border-[#FFCC5F]/30 dark:text-[#FFCC5F]">
                    {row.count}
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200">{row.label}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate(row.tab)}
                    data-attention-cta={row.id}
                    className="flex-shrink-0 text-sm font-medium text-dld-violet hover:underline"
                  >
                    {row.cta} →
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void copyText(publicUrl, "Page link copied", "Drop it in your bio and show notes.")}
        >
          Copy page link
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onNavigate("grow")}>
          Install widget
        </Button>
        <Button variant="secondary" size="sm" asChild>
          <a href={publicUrl} target="_blank" rel="noopener noreferrer">
            View public page ↗
          </a>
        </Button>
      </div>
    </div>
  );
}
