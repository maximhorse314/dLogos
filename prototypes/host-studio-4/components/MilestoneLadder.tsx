"use client";

import React, { useState } from "react";
import { Check, Copy, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { copyText } from "./copyText";
import {
  committedForLadder, findCampaign, formatUsd, liveCampaigns, milestoneProgress, milestonesFor,
  suggestedRungThresholds,
} from "./studioLogic";
import type { StudioState } from "./useStudio";

interface MilestoneLadderProps {
  studio: StudioState;
}

const MIN_MILESTONE_DOLLARS = 100;

/** "Show-wide" or a campaign, plus the pseudo-view that lists every campaign. */
type LadderView = { kind: "ladder"; nominationId: string | null } | { kind: "live" };

interface LastEdit {
  verb: "added" | "removed";
  thresholdCents: number;
  reward: string;
  ladderLabel: string;
}

/**
 * Ladders are per campaign, because a $75,000 rung on a request sitting at
 * $900 is not a goal, it is a joke the host is telling their audience. The
 * show-wide ladder stays, and each nomination can carry its own.
 *
 * Progress is always measured against the money that ladder can actually see
 * (committedForLadder), so a rung is never marked crossed by other campaigns'
 * backers.
 */
export function MilestoneLadder({ studio }: MilestoneLadderProps) {
  const [view, setView] = useState<LadderView>({ kind: "ladder", nominationId: null });
  const [amount, setAmount] = useState("");
  const [reward, setReward] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lastEdit, setLastEdit] = useState<LastEdit | null>(null);

  const { campaigns, podcast, pledges } = studio.data;
  const live = liveCampaigns(campaigns, studio.guests);
  const liveCommitted = live.reduce((n, c) => n + c.committedCents, 0);
  const restCommitted = pledges.committedCents - liveCommitted;
  const restNames = campaigns.filter((c) => !live.includes(c)).map((c) => c.guestName);

  const nominationId = view.kind === "ladder" ? view.nominationId : null;
  const campaign = findCampaign(campaigns, nominationId);
  const ladderLabel = campaign ? campaign.guestName : "the whole show";
  const rungs = milestonesFor(studio.milestones, nominationId);
  const committed = committedForLadder(nominationId, campaigns, pledges.committedCents);
  const progress = milestoneProgress(committed, rungs);
  const suggestedThresholds = suggestedRungThresholds(
    committed, rungs, studio.data.suggestedMilestones.length
  );

  const inputClass =
    "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white";

  const handleAdd = () => {
    const dollars = Number(amount);
    if (!Number.isFinite(dollars) || dollars < MIN_MILESTONE_DOLLARS) {
      setError(`Set a threshold of at least $${MIN_MILESTONE_DOLLARS}.`);
      return;
    }
    if (!reward.trim()) {
      setError("Say what you'll do when they get there.");
      return;
    }
    setError(null);
    const cents = Math.round(dollars * 100);
    studio.addMilestone(cents, reward, nominationId);
    setLastEdit({ verb: "added", thresholdCents: cents, reward: reward.trim(), ladderLabel });
    setAmount("");
    setReward("");
  };

  const acceptSuggestion = (thresholdCents: number, suggestedReward: string) => {
    studio.addMilestone(thresholdCents, suggestedReward, nominationId);
    setLastEdit({ verb: "added", thresholdCents, reward: suggestedReward, ladderLabel });
  };

  const tweet = lastEdit
    ? [
        lastEdit.verb === "added" ? "New rung on the board." : "Ladder updated.",
        `At ${formatUsd(lastEdit.thresholdCents)} pledged to ${lastEdit.ladderLabel}, ${lowerFirst(lastEdit.reward)}.`,
        `Vote and pledge: dlogos.xyz/podcasts/${podcast.slug}`,
      ].join(" ")
    : "";

  const pill = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium transition-colors ${
      active ? "bg-dld-violet text-white" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <section className="space-y-4">
      <div>
        <span className="font-mono hs4-eyebrow hs4-eyebrow-rule">Milestone ladder</span>
        <h3 className="font-author hs4-h-sec mt-2 text-gray-900 dark:text-white">
          You decide what each rung unlocks
        </h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          You decide what each rung unlocks. Every campaign can have its own, because they are not at the same
          place.
        </p>
      </div>

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Choose a ladder">
        <button
          type="button"
          role="tab"
          aria-selected={view.kind === "ladder" && view.nominationId === null}
          data-ladder-pill="show"
          onClick={() => setView({ kind: "ladder", nominationId: null })}
          className={pill(view.kind === "ladder" && view.nominationId === null)}
        >
          Show-wide
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view.kind === "live"}
          data-ladder-pill="live"
          onClick={() => setView({ kind: "live" })}
          className={pill(view.kind === "live")}
        >
          Live nominations <span className="tabular-nums opacity-60">{live.length}</span>
        </button>
        {live.map((c) => (
          <button
            key={c.guestId}
            type="button"
            role="tab"
            aria-selected={view.kind === "ladder" && view.nominationId === c.guestId}
            data-ladder-pill={c.guestId}
            onClick={() => setView({ kind: "ladder", nominationId: c.guestId })}
            className={pill(view.kind === "ladder" && view.nominationId === c.guestId)}
          >
            {c.guestName}
          </button>
        ))}
      </div>

      {view.kind === "live" ? (
        <div
          data-ladder-live
          className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/10 dark:bg-gray-900"
        >
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {live.map((c) => {
              const own = milestonesFor(studio.milestones, c.guestId);
              const next = milestoneProgress(c.committedCents, own).next;
              return (
                <li key={c.guestId} data-live-row={c.guestId} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-gray-900 dark:text-white">{c.guestName}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">
                      {own.length === 0
                        ? "No rungs yet"
                        : next
                          ? `Next: ${next.reward} at ${formatUsd(next.thresholdCents)}`
                          : "Every rung crossed"}
                    </span>
                  </span>
                  <span className="font-mono flex-shrink-0 text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(c.committedCents)}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    data-live-open={c.guestId}
                    onClick={() => setView({ kind: "ladder", nominationId: c.guestId })}
                  >
                    {own.length === 0 ? "Add a rung" : "Open ladder"}
                  </Button>
                </li>
              );
            })}
          </ul>
          <p data-live-total className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500 dark:border-white/5 dark:text-gray-400">
            Live nominations hold <span className="font-semibold tabular-nums">{formatUsd(liveCommitted)}</span> of
            the <span className="tabular-nums">{formatUsd(pledges.committedCents)}</span> pledged. The remaining{" "}
            <span className="tabular-nums">{formatUsd(restCommitted)}</span> sits with{" "}
            {restNames.join(", ") || "no one"}, whose episode has happened.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
          <div
            data-ladder-committed
            className="font-author text-[32px] font-semibold leading-none tabular-nums text-[#947845] dark:text-[#FFCC5F]"
          >
            {formatUsd(committed)}
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            pledged to {ladderLabel}
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div
              data-ladder-bar
              className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995] transition-all duration-700"
              style={{ width: `${progress.pctToNext}%` }}
            />
          </div>

          <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            {progress.next ? (
              <>
                next: <span className="text-gray-700 dark:text-gray-200">{progress.next.reward}</span> at{" "}
                <span className="font-semibold tabular-nums">{formatUsd(progress.next.thresholdCents)}</span>
              </>
            ) : rungs.length === 0 ? (
              <>No rungs on this ladder yet. Add the first one below.</>
            ) : (
              <>Every rung crossed. Time to add a bigger one.</>
            )}
          </div>

          <ul className="mt-5 divide-y divide-gray-100 dark:divide-white/5">
            {rungs.map((m) => {
              const crossed = committed >= m.thresholdCents;
              return (
                <li key={m.id} data-milestone={m.id} className="flex items-start gap-3 py-3">
                  <span className="font-mono w-16 flex-shrink-0 pt-0.5 text-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                    {formatUsd(m.thresholdCents)}
                  </span>
                  {crossed ? (
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" aria-label="crossed" />
                  ) : (
                    <span aria-hidden className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-gray-300 dark:bg-gray-600" />
                  )}
                  <span className="min-w-0 flex-1 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
                    {m.reward}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove milestone at ${formatUsd(m.thresholdCents)}`}
                    data-remove-milestone={m.id}
                    onClick={() => {
                      studio.removeMilestone(m.id);
                      setLastEdit({
                        verb: "removed", thresholdCents: m.thresholdCents, reward: m.reward, ladderLabel,
                      });
                    }}
                    className="flex-shrink-0 rounded p-1 text-gray-400 transition-colors hover:text-rose-500"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-5 border-t border-gray-100 pt-5 dark:border-white/5">
            {/* `relative`: .sr-only is position:absolute with no offsets, so it
                needs a positioned ancestor or it anchors to the document and
                inflates its scrollHeight (see the note in PageTab.tsx). */}
            <div className="relative flex flex-wrap items-start gap-2">
              <label className="sr-only" htmlFor="milestone-amount">
                Threshold in dollars
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">
                  $
                </span>
                <input
                  id="milestone-amount"
                  data-milestone-amount
                  type="number"
                  min={MIN_MILESTONE_DOLLARS}
                  step={50}
                  inputMode="numeric"
                  placeholder="2,000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`${inputClass} w-32 pl-6 tabular-nums`}
                />
              </div>
              <label className="sr-only" htmlFor="milestone-reward">
                What you&rsquo;ll do
              </label>
              <input
                id="milestone-reward"
                data-milestone-reward
                type="text"
                placeholder="I'll…"
                value={reward}
                onChange={(e) => setReward(e.target.value)}
                className={`${inputClass} min-w-0 flex-1`}
              />
              <Button size="sm" data-add-milestone onClick={handleAdd}>
                Add milestone
              </Button>
            </div>
            {error && (
              <p data-milestone-error className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          {/* Suggestions */}
          <div className="mt-5 border-t border-gray-100 pt-5 dark:border-white/5">
            <div className="flex items-center gap-2">
              <Sparkles aria-hidden className="h-4 w-4 text-dld-violet" />
              <span className="text-sm font-medium text-gray-900 dark:text-white">Rungs dLogos would set</span>
              <span className="font-mono text-[9px] uppercase tracking-widest text-gray-400">demo</span>
            </div>
            <ul className="mt-3 space-y-2">
              {studio.data.suggestedMilestones.map((s, i) => {
                const threshold = suggestedThresholds[i] ?? 0;
                return (
                  <li
                    key={s.id}
                    data-suggested-milestone={s.id}
                    className="flex flex-wrap items-start gap-3 rounded-lg border border-gray-200 p-3 dark:border-white/10"
                  >
                    <span
                      data-suggested-milestone-amount={s.id}
                      className="font-mono w-16 flex-shrink-0 text-sm font-semibold tabular-nums text-gray-900 dark:text-white"
                    >
                      {formatUsd(threshold)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-gray-700 dark:text-gray-200">{s.reward}</span>
                      <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">{s.rationale}</span>
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      data-suggested-milestone-add={s.id}
                      onClick={() => acceptSuggestion(threshold, s.reward)}
                    >
                      Use this
                    </Button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">
              Amounts are set above this ladder&rsquo;s own pledged total, not the show&rsquo;s.
            </p>
          </div>

          {/* Post-edit template */}
          {lastEdit && (
            <div
              data-ladder-tweet
              className="mt-5 rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
                Tell them you changed it
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">{tweet}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  data-ladder-tweet-copy
                  onClick={() => void copyText(tweet, "Post copied", "Paste it into X, or hand it to your producer.")}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy post
                </Button>
                <button
                  type="button"
                  data-ladder-tweet-dismiss
                  onClick={() => setLastEdit(null)}
                  className="text-xs font-medium text-gray-500 hover:text-gray-900 dark:hover:text-white"
                >
                  Not now
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** "I'll record…" reads wrong mid-sentence; the pronoun keeps its capital. */
function lowerFirst(s: string): string {
  if (!s) return s;
  if (s.startsWith("I")) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}
