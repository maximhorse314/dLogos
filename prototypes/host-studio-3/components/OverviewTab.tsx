"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronUp, Clock } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { ActivityFeedV2 } from "./ActivityFeedV2";
import { copyText } from "./copyText";
import { EngagementTierCard } from "./EngagementTierCard";
import { GetSetUpSection } from "./GetSetUpSection";
import { ImpressionsCard } from "./ImpressionsCard";
import { NeedsAttention } from "./NeedsAttention";
import { ReachGuestsCard } from "./ReachGuestsCard";
import { StatRail } from "./StatRail";
import { formatCount, overviewBlocks, rankZeitgeist, ZEITGEIST_KIND_LABEL } from "./studioLogic";
import type { OverviewBlock, StudioFocusMode } from "./studioLogic";
import type { StatPeriod, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface OverviewTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
  onReplayOnboarding: () => void;
}

const PERIODS: StatPeriod[] = ["7d", "30d", "90d"];
const PERIOD_LABEL: Record<StatPeriod, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days" };

const MODES: Array<{ id: StudioFocusMode; label: string }> = [
  { id: "default", label: "Full read" },
  { id: "smaller", label: "Smaller show" },
];

/** How many zeitgeist rows fit on Overview before it stops being a summary. */
const ZEITGEIST_PREVIEW = 3;

/** The top of the zeitgeist board, for a show that needs something to respond to. */
function ZeitgeistBand({ studio, onNavigate }: { studio: StudioState; onNavigate: (t: StudioTabId) => void }) {
  const items = rankZeitgeist(studio.data.zeitgeist).slice(0, ZEITGEIST_PREVIEW);
  return (
    <section
      data-overview-zeitgeist
      className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4 dark:border-white/5">
        <h3 className="font-author text-base font-semibold text-gray-900 dark:text-white">
          Worth responding to
        </h3>
        <button
          type="button"
          data-overview-zeitgeist-all
          onClick={() => onNavigate("zeitgeist")}
          className="text-sm font-medium text-dld-violet hover:underline"
        >
          See all {formatCount(studio.data.zeitgeist.length)}
        </button>
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-white/5">
        {items.map((z) => (
          <li key={z.id} data-overview-zeitgeist-row={z.id} className="flex items-start gap-3 px-5 py-3">
            <span className="mt-0.5 flex-shrink-0 rounded-full bg-dld-violet/10 px-2 py-0.5 text-[10px] font-medium text-dld-violet dark:bg-dld-violet/20 dark:text-violet-300">
              {ZEITGEIST_KIND_LABEL[z.kind]}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium leading-snug text-gray-900 dark:text-white">{z.headline}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
                <span className="font-mono tabular-nums">{z.relevance} relevance</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden className="h-3 w-3" />
                  {z.timeliness}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-gray-100 px-5 py-3 text-[11px] text-gray-400 dark:border-white/5 dark:text-gray-500">
        Demo scenarios written for this prototype. The studio reads no news feed.
      </p>
    </section>
  );
}

/**
 * Overview v2, in two weightings.
 *
 * The daily read sits at the top (stats, what needs you, what happened, how
 * engaged the audience is); the one-time setup arc folds away at the bottom
 * rather than occupying a tab of its own.
 *
 * "Smaller show" reorders the same blocks rather than showing different data:
 * a show without much overnight activity gains more from who it could reach
 * and what it could respond to, so those take the lead and the live feed drops
 * below them, folded. The order comes from overviewBlocks(), which is pure and
 * tested, so what the toggle promises is the thing that renders.
 */
export function OverviewTab({ studio, onNavigate, onReplayOnboarding }: OverviewTabProps) {
  const [activityOpen, setActivityOpen] = useState(false);
  const stats = studio.data.stats[studio.period];
  const periodWord = `vs previous ${PERIOD_LABEL[studio.period]}`;
  const publicUrl = `https://dlogos.xyz/podcasts/${studio.data.podcast.slug}`;
  const smaller = studio.focusMode === "smaller";

  const sidebar = (
    <div className="space-y-4">
      <NeedsAttention studio={studio} onNavigate={onNavigate} />
      <EngagementTierCard studio={studio} />
    </div>
  );

  const render = (block: OverviewBlock): React.ReactNode => {
    switch (block) {
      case "stats":
        return <StatRail stats={stats} periodWord={periodWord} />;
      case "impressions":
        return <ImpressionsCard studio={studio} />;
      case "focus":
        return (
          <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
            {smaller ? <ReachGuestsCard studio={studio} onNavigate={onNavigate} /> : <ActivityFeedV2 studio={studio} />}
            {sidebar}
          </div>
        );
      case "zeitgeist":
        return <ZeitgeistBand studio={studio} onNavigate={onNavigate} />;
      case "activity":
        // Folded, not dropped. A quiet feed is still the record of who showed
        // up, and hiding it outright would make the toggle look like it deleted
        // something.
        return (
          <div
            data-activity-collapsible
            data-activity-collapsed={activityOpen ? "false" : "true"}
            className="rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
          >
            <button
              type="button"
              aria-expanded={activityOpen}
              data-activity-expand
              onClick={() => setActivityOpen((v) => !v)}
              className="flex w-full items-center gap-3 px-5 py-4 text-left"
            >
              <span className="font-author min-w-0 flex-1 font-semibold text-gray-900 dark:text-white">
                Live activity
              </span>
              <span className="font-mono text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                {formatCount(studio.data.activity.length)} events
              </span>
              {activityOpen ? (
                <ChevronUp className="h-4 w-4 flex-shrink-0 text-gray-400" />
              ) : (
                <ChevronDown className="h-4 w-4 flex-shrink-0 text-gray-400" />
              )}
            </button>
            {activityOpen && (
              <div className="px-2 pb-2">
                <ActivityFeedV2 studio={studio} />
              </div>
            )}
          </div>
        );
      case "setup":
        return (
          <GetSetUpSection studio={studio} onReplayOnboarding={onReplayOnboarding} onNavigate={onNavigate} />
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="font-mono hs3-eyebrow hs3-eyebrow-rule">Momentum</span>
          <h2 className="font-author hs3-h-sec mt-2 text-gray-900 dark:text-white">Your show at a glance</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1" role="tablist" aria-label="Overview weighting">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={m.id === studio.focusMode}
                data-focus-mode={m.id}
                onClick={() => studio.setFocusMode(m.id)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  m.id === studio.focusMode
                    ? "bg-dld-violet text-white"
                    : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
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
      </div>

      {smaller && (
        <p data-focus-note className="text-sm text-gray-500 dark:text-gray-400">
          Set for a smaller show: names worth a campaign and what to respond to lead, live activity is folded
          away. Same numbers, different order.
        </p>
      )}

      {overviewBlocks(studio.focusMode).map((block) => (
        <div key={block} data-overview-block={block}>
          {render(block)}
        </div>
      ))}

      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void copyText(publicUrl, "Page link copied", "Drop it in your bio and show notes.")}
        >
          Copy page link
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
