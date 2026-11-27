"use client";

import React, { useState } from "react";
import {
  Check, Eye, EyeOff, Sparkles, Star, User,
} from "lucide-react";
import { toast } from "sonner";
import { GoldRingAvatar, V3ResponsiveModal } from "@/components/v3";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { AiSearch } from "./AiSearch";
import { copyText } from "./copyText";
import { initialsOf } from "./initials";
import { MicroCampaign } from "./MicroCampaign";
import { TabHeader } from "./TabHeader";
import { TabStats } from "./TabStats";
import { TopicDrawer } from "./TopicDrawer";
import { ViewToggle } from "./ViewToggle";
import {
  formatCount, groupTopicsByGuest, liveCampaigns, matchesTopicAudience, matchesTopicState,
  searchTopics, TOPIC_AUDIENCE_FILTERS, TOPIC_EXAMPLE_QUERIES, topicTargetLabel,
} from "./studioLogic";
import type { TopicAudienceFilter, TopicGuestGroup, TopicStateFilter } from "./studioLogic";
import type { GuestRequest, TopicRow } from "./types";
import type { StudioState } from "./useStudio";

interface TopicsTabProps {
  studio: StudioState;
}

/**
 * "Unanswered" is new in this pass, and it is the one a host actually asks
 * for: the board's job is telling them what still needs saying.
 */
const FILTERS: Array<{ id: TopicStateFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "unanswered", label: "Unanswered" },
  { id: "question", label: "Questions" },
  { id: "statement", label: "Statements" },
  { id: "featured", label: "Featured" },
  { id: "answered", label: "Answered" },
];

const MAX_VOTER_CHIPS = 3;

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
  const [pill, setPill] = useState<TopicStateFilter>("all");
  const [audience, setAudience] = useState<TopicAudienceFilter>("all");
  // A typed query outranks the pill and the pill row shows the result, the
  // same contract as the guest board and the fan table.
  const filter: TopicStateFilter = studio.topicQuery.filter ?? pill;
  // The open topic lives in useStudio, not here: studio search opens a
  // question from the shell, before this tab is mounted.
  const openId = studio.openTopicId;
  const setOpenId = studio.openTopic;
  const [featuring, setFeaturing] = useState<TopicRow | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const searched = searchTopics(studio.topics, studio.topicQuery.text);
  const rows = searched.filter((t) => matchesTopicState(t, filter) && matchesTopicAudience(t, audience));
  const hiddenCount = studio.topics.filter((t) => t.state === "hidden").length;
  const openTopic = studio.topics.find((t) => t.id === openId) ?? null;
  const guestGroups: TopicGuestGroup[] = groupTopicsByGuest(rows);
  const guestByName = new Map<string, GuestRequest>(studio.guests.map((g) => [g.name, g]));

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

  const pillClass = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      active ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
    }`;

  /** Clicking a pill has to beat a stale interpreted query. */
  const choosePill = (id: TopicStateFilter) => {
    if (studio.topicQuery.filter) studio.setTopicSearch("");
    setPill(id);
  };

  /** Feature / mark answered / hide — the same three verbs on every row,
      in the tree and in the table, so `stopPropagation` only matters where
      the row itself is also a click target (the table). */
  const rowActions = (t: TopicRow, opts?: { stopPropagation?: boolean }) => {
    const guard = (fn: () => void) => (e: React.MouseEvent) => {
      if (opts?.stopPropagation) e.stopPropagation();
      fn();
    };
    const isAnswered = t.state === "answered";
    const isHidden = t.state === "hidden";
    return (
      <div className="flex flex-shrink-0 items-center gap-1">
        <button
          type="button"
          title={t.state === "featured" ? "Take off the page" : "Feature on a page"}
          aria-label={t.state === "featured" ? "Unfeature topic" : "Feature topic"}
          data-topic-feature={t.id}
          onClick={guard(() => {
            if (t.state === "featured") {
              studio.unfeatureTopic(t.id);
              toast.success("Taken off the page");
            } else {
              setFeaturing(t);
            }
          })}
          className={`${iconBtn} ${t.state === "featured" ? "text-[#947845] dark:text-[#FFCC5F]" : ""}`}
        >
          <Star className="h-4 w-4" fill={t.state === "featured" ? "currentColor" : "none"} />
        </button>

        <button
          type="button"
          title={isAnswered ? "Mark unanswered" : "Mark answered"}
          aria-label={isAnswered ? "Mark topic unanswered" : "Mark topic answered"}
          data-topic-answer={t.id}
          onClick={guard(() =>
            isAnswered
              ? setState(t, "normal", "Marked unanswered")
              : setState(t, "answered", "Marked answered")
          )}
          className={`${iconBtn} ${isAnswered ? "text-emerald-500" : ""}`}
        >
          <Check className="h-4 w-4" />
        </button>

        <button
          type="button"
          title={isHidden ? "Unhide" : "Hide from your page"}
          aria-label={isHidden ? "Unhide topic" : "Hide topic"}
          data-topic-hide={t.id}
          onClick={guard(() =>
            isHidden
              ? setState(t, "normal", "Visible again")
              : setState(t, "hidden", "Hidden from your page")
          )}
          className={iconBtn}
        >
          {isHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      </div>
    );
  };

  /**
   * One row in the comment tree. `showGuestChip` is off inside a guest's own
   * group — the group header already names them, repeating it on every row
   * underneath would just be noise.
   */
  const renderTopicRow = (t: TopicRow, showGuestChip: boolean) => {
    const isHidden = t.state === "hidden";
    const isAnswered = t.state === "answered";
    const surface = studio.topicSurfaces[t.id];
    return (
      <li
        key={t.id}
        data-topic-row={t.id}
        data-topic-state={t.state}
        data-topic-target-kind={t.target.kind}
        className={`p-4 transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03] ${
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
                <span data-topic-surface={t.id} className="font-mono text-[11px] text-gray-500 dark:text-gray-400">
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
              {showGuestChip && t.guestName && (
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

          {rowActions(t)}
        </div>
      </li>
    );
  };

  /** A guest's photo, if we know it — the studio's guest board is the only
      source of a real one, a topic row itself carries only a name. */
  const groupAvatar = (guestName: string | null) => {
    if (!guestName) {
      return (
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
          <User className="h-4 w-4" />
        </span>
      );
    }
    const guest = guestByName.get(guestName);
    return (
      <GoldRingAvatar
        name={guestName}
        imageUrl={guest?.imageUrl ? imageUrlOr(guest.imageUrl, "") : null}
        size="sm"
      />
    );
  };

  return (
    <div className="space-y-8">
      <TabHeader
        eyebrow="Topics and questions"
        title="What your audience wants you to cover"
        sub="What your audience wants covered, sorted by who has to answer it."
        right={
          <>
            <TabStats
              stats={[
                { key: "live", label: "Live topics", value: formatCount(visible.length) },
                { key: "upvotes", label: "Upvotes", value: formatCount(totalUpvotes) },
                { key: "comments", label: "Comments", value: formatCount(totalComments) },
              ]}
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="secondary" size="sm" data-topic-summary-open onClick={() => setSummaryOpen(true)}>
                <Sparkles className="mr-1.5 h-3.5 w-3.5" /> AI summary
              </Button>
              <Button variant="secondary" size="sm" data-export-brief onClick={exportBrief}>
                Export for show prep
              </Button>
            </div>
          </>
        }
      />

      <AiSearch
        id="topic-search"
        label="Search topics and questions"
        placeholder="Search a question or a name, or ask in plain words"
        value={studio.topicSearch}
        onChange={studio.setTopicSearch}
        examples={TOPIC_EXAMPLE_QUERIES}
        interpreted={studio.topicQuery.interpreted}
      />

      {/* Filters, with the view switch bottom-right so the Cards/Table pair
          sits directly above the list it drives — same spot on every list tab. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter topics">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === filter}
              data-topic-filter={f.id}
              onClick={() => choosePill(f.id)}
              className={pillClass(f.id === filter)}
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
              onClick={() => choosePill("hidden")}
              className={pillClass(filter === "hidden")}
            >
              Hidden <span className="tabular-nums opacity-60">({hiddenCount})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter by who it is for">
          <span className="mr-1 text-xs uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500">For</span>
          {TOPIC_AUDIENCE_FILTERS.map((f) => {
            const count = visible.filter((t) => matchesTopicAudience(t, f.id)).length;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={f.id === audience}
                data-topic-audience={f.id}
                onClick={() => setAudience(f.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  f.id === audience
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
        <ViewToggle name="topic" value={studio.topicView} onChange={studio.setTopicView} />
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/15">
          Nothing matches that.
        </p>
      ) : studio.topicView === "table" ? (
        <div
          data-topic-table
          className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
        >
          <table className="w-full min-w-[760px] border-collapse">
            <thead className="border-b border-gray-100 dark:border-white/5">
              <tr>
                {["Item", "For", "Votes", "Comments", "State", "Actions"].map((h, i) => (
                  <th
                    key={h}
                    scope="col"
                    className={`px-3 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400 ${
                      i === 2 || i === 3 ? "text-right" : "text-left"
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {rows.map((t) => {
                const isHidden = t.state === "hidden";
                const isAnswered = t.state === "answered";
                return (
                  <tr
                    key={t.id}
                    data-topic-row={t.id}
                    data-topic-state={t.state}
                    data-topic-target-kind={t.target.kind}
                    onClick={() => setOpenId(t.id)}
                    className={`cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-white/[0.03] ${
                      isHidden ? "opacity-50" : ""
                    }`}
                  >
                    <td className="max-w-[380px] px-3 py-3">
                      <div className="flex items-start gap-2">
                        <span
                          aria-hidden
                          className="font-mono mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border border-gray-200 text-[10px] text-gray-500 dark:border-white/10 dark:text-gray-400"
                        >
                          {t.type === "question" ? "?" : "◆"}
                        </span>
                        <span
                          className={`truncate text-sm ${
                            isAnswered ? "text-gray-400 dark:text-gray-500" : "text-gray-800 dark:text-gray-100"
                          }`}
                        >
                          {isAnswered && <Check className="mr-1 inline h-3.5 w-3.5 text-emerald-500" />}
                          {t.text}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        data-topic-target-chip={t.id}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TARGET_CHIP[t.target.kind]}`}
                      >
                        {topicTargetLabel(t)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      {formatCount(t.upvotes)}
                    </td>
                    <td className="px-3 py-3 text-right text-xs tabular-nums text-gray-400 dark:text-gray-500">
                      {t.comments}
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-gray-400 dark:text-gray-500">
                        {t.state}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end">{rowActions(t, { stopPropagation: true })}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div data-topic-groups className="space-y-4">
          {guestGroups.map((group) => (
            <div
              key={group.guestName ?? "host"}
              data-topic-group={group.guestName ?? "host"}
              className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
            >
              <div className="flex items-center gap-2.5 border-b border-gray-100 px-4 py-3 dark:border-white/5">
                {groupAvatar(group.guestName)}
                <div className="min-w-0 flex-1">
                  <div className="font-author font-semibold text-gray-900 dark:text-white">
                    {group.guestName ?? "For you to answer"}
                  </div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-gray-400 dark:text-gray-500">
                    {group.topics.length} {group.topics.length === 1 ? "item" : "items"} ·{" "}
                    {formatCount(group.totalUpvotes)} votes
                  </div>
                </div>
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-white/5">
                {group.topics.map((t) => renderTopicRow(t, group.guestName === null))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <MicroCampaign studio={studio} />

      <TopicDrawer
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
