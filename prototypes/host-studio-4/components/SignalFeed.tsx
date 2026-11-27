"use client";

import React, { useState } from "react";
import {
  Briefcase, ChevronDown, ChevronUp, Copy, HandCoins, Heart, MessageSquare, Share2,
} from "lucide-react";
import { toast } from "sonner";
import { V3ResponsiveModal } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { fanForActor, formatCount, formatUsd } from "./studioLogic";
import type { ActivityItem, ActivityKind, FanRow } from "./types";
import type { StudioState } from "./useStudio";

interface SignalFeedProps {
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

/** Gold marks the money; everything else is the platform's violet. */
const KIND_TONE: Record<ActivityKind, string> = {
  vote: "bg-dld-violet/10 text-dld-violet",
  topic: "bg-dld-violet/10 text-dld-violet",
  pledge: "bg-[#FFCC5F]/25 text-[#8a6113] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]",
  share: "bg-dld-violet/10 text-dld-violet",
  follow: "bg-dld-violet/10 text-dld-violet",
  sponsor: "bg-[#FFCC5F]/25 text-[#8a6113] dark:bg-[#FFCC5F]/15 dark:text-[#FFCC5F]",
};

/** How many rows the Overview panel shows before "View all". */
const PREVIEW_ROWS = 8;

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="hs4-glass-2 flex min-w-0 flex-col gap-0.5 px-3 py-2">
      <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500">
        {label}
      </span>
      <span className="font-author text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
        {value}
      </span>
    </div>
  );
}

/** One copy affordance. Label says what lands on the clipboard, never "Copy". */
function CopyChip({ label, value }: { label: string; value: string }) {
  return (
    <button
      type="button"
      data-copy-chip={label}
      onClick={() => void copyText(value, `${label} copied`)}
      className="hs4-glass-2 inline-flex max-w-full items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] text-gray-600 transition-colors hover:text-gray-900 dark:text-gray-300 dark:hover:text-white"
    >
      <Copy className="h-3 w-3 flex-shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );
}

/**
 * What the host would actually send. Written here rather than stored on the
 * row because it is derived from the row: a thank-you that did not name the
 * thing being thanked for is the reason nobody sends these.
 */
function thanksNote(item: ActivityItem, podcastName: string): string {
  const first = item.actor.split(" ")[0] ?? item.actor;
  return `Hi ${first} — thank you for backing ${podcastName}. ${item.text} It genuinely moves which conversations we can book next. — Espree`;
}

function FanDetail({ item, fan, podcastName }: { item: ActivityItem; fan: FanRow | null; podcastName: string }) {
  const note = thanksNote(item, podcastName);
  return (
    <div
      data-activity-detail={item.id}
      className="hs4-glass-2 mb-3 ml-11 mr-1 space-y-4 p-4"
    >
      <div className="flex items-start gap-3">
        <HexagonVoterAvatar
          // RAW url, never pre-proxied: the atom owns its whole image chain
          // and handing it a proxied URL makes it proxy a proxied URL (g66).
          src={fan?.imageUrl ?? null}
          alt={item.actor}
          initials={initialsOf(item.actor)}
          size="md"
          variant={item.kind === "pledge" ? "gold" : "teal"}
        />
        <div className="min-w-0 flex-1">
          <div className="font-author text-sm font-semibold text-gray-900 dark:text-white">{item.actor}</div>
          <div className="font-mono mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{item.when}</div>
          <p className="mt-1.5 text-xs leading-relaxed text-gray-600 dark:text-gray-300">{item.context}</p>
        </div>
      </div>

      {fan ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatPill label="Votes" value={formatCount(fan.votes)} />
          <StatPill label="Questions" value={formatCount(fan.topics)} />
          <StatPill label="Shares" value={formatCount(fan.shares)} />
          <StatPill label="Pledged" value={formatUsd(fan.pledgesCents)} />
        </div>
      ) : (
        <p className="text-[11px] text-gray-400 dark:text-gray-500">
          Not a fan record — no profile to open.
        </p>
      )}

      <div>
        <div className="font-mono mb-2 text-[9.5px] uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500">
          Copy
        </div>
        <div className="flex flex-wrap gap-1.5">
          <CopyChip label="Name" value={item.actor} />
          {fan?.email && <CopyChip label="Email" value={fan.email} />}
          {fan?.handle && <CopyChip label="Handle" value={fan.handle} />}
          <CopyChip label="Thank-you note" value={note} />
        </div>
      </div>

      <Button
        size="sm"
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
  );
}

function Row({
  item, expanded, onToggle, fan, podcastName,
}: {
  item: ActivityItem;
  expanded: boolean;
  onToggle: () => void;
  fan: FanRow | null;
  podcastName: string;
}) {
  const Icon = KIND_ICON[item.kind];
  return (
    <li data-activity-row={item.id} data-activity-kind={item.kind} className="px-4">
      {/* The WHOLE row is the control, not a caret at the end of it: the row
          is what a host aims at, and a 16px target on the right edge is the
          reason the detail went unfound in v3. */}
      <button
        type="button"
        aria-expanded={expanded}
        data-activity-toggle={item.id}
        onClick={onToggle}
        className="flex w-full items-start gap-3 rounded-xl px-1 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span
          aria-hidden
          className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[9px] ${KIND_TONE[item.kind]}`}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-gray-700 dark:text-gray-200">
          {item.text}
        </span>
        <span className="font-mono mt-1 flex-shrink-0 text-[11px] text-gray-400 dark:text-gray-500">
          {item.dateLabel}
        </span>
        <span aria-hidden className="mt-1 flex-shrink-0 text-gray-400">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {expanded && <FanDetail item={item} fan={fan} podcastName={podcastName} />}
    </li>
  );
}

/**
 * The daily read: what your fans just did, one row per event, each opening
 * onto the person behind it.
 *
 * Expanding gives the host everything needed to answer without leaving the
 * page — who they are, what they have done for the show, their contact
 * details on the clipboard in one click, and a thank-you already written.
 */
export function SignalFeed({ studio }: SignalFeedProps) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [viewAll, setViewAll] = useState(false);

  const all = studio.data.activity;
  const filtered = filter === "all" ? all : all.filter((a) => a.kind === filter);
  const preview = filtered.slice(0, PREVIEW_ROWS);
  const podcastName = studio.data.podcast.shortName ?? studio.data.podcast.name;

  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id));

  const rowFor = (item: ActivityItem, keyPrefix = "") => (
    <Row
      key={`${keyPrefix}${item.id}`}
      item={item}
      expanded={expanded === item.id}
      onToggle={() => toggle(item.id)}
      fan={fanForActor(studio.data.fans, item.actor)}
      podcastName={podcastName}
    />
  );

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
    <section data-signal-feed>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Signal</span>
          <h3 className="font-author hs4-h-sec mt-2.5 text-gray-900 dark:text-white">
            What your fans just did
          </h3>
        </div>
        <button
          type="button"
          data-activity-view-all
          onClick={() => setViewAll(true)}
          className="text-sm font-medium text-dld-violet hover:underline"
        >
          View all {formatCount(all.length)} →
        </button>
      </div>

      <div className="hs4-glass overflow-hidden">
        <div className="border-b border-gray-200/70 px-4 py-3 dark:border-white/10">{pills}</div>

        {preview.length === 0 ? (
          <p className="px-5 py-6 text-sm text-gray-500 dark:text-gray-400">Nothing of this kind yet.</p>
        ) : (
          <ul className="divide-y divide-gray-200/60 dark:divide-white/[0.07]">
            {preview.map((item) => rowFor(item))}
          </ul>
        )}
      </div>

      <V3ResponsiveModal
        isOpen={viewAll}
        onClose={() => setViewAll(false)}
        title="All activity"
        maxWidth="max-w-2xl"
      >
        <div data-activity-modal className="pb-8">
          <div className="px-6 pb-3">{pills}</div>
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {filtered.map((item) => rowFor(item, "m-"))}
          </ul>
          <p className="px-6 pt-4 text-xs text-gray-400 dark:text-gray-500">
            Showing {filtered.length} of {all.length} recorded events.
          </p>
        </div>
      </V3ResponsiveModal>
    </section>
  );
}
