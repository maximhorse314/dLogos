"use client";

import React, { useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { StatCard } from "./StatCard";
import { formatCount, formatUsd, milestoneProgress } from "./studioLogic";
import { MAX_CAUSES } from "./useStudio";
import type { StudioState } from "./useStudio";

interface PledgesTabProps {
  studio: StudioState;
}

const MIN_MILESTONE_DOLLARS = 100;

/**
 * Even split whose parts sum to `total` EXACTLY — the remainder cents go to
 * the first cause. An impact report whose rows don't add up to the amount
 * distributed is worse than no report.
 */
function splitEvenly(total: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, i) => (i === 0 ? base + remainder : base));
}

export function PledgesTab({ studio }: PledgesTabProps) {
  const { pledges } = studio.data;
  const [amount, setAmount] = useState("");
  const [reward, setReward] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ladder = milestoneProgress(pledges.committedCents, studio.milestones);
  const selected = studio.data.causes.filter((c) => studio.selectedCauseIds.includes(c.id));
  const shares = splitEvenly(pledges.releasedCents, selected.length);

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
    studio.addMilestone(Math.round(dollars * 100), reward);
    setAmount("");
    setReward("");
  };

  const inputClass =
    "rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:bg-gray-950 dark:text-white";

  return (
    <div className="space-y-10">
      {/* 1 — Capital summary */}
      <section className="space-y-4">
        <div>
          <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Pledges &amp; causes
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            What your audience has put behind conversations on this show.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Pledged"
            value={formatUsd(pledges.committedCents)}
            note="Charged only if the episode happens."
          />
          <StatCard
            label="Charged boosts"
            value={formatUsd(pledges.chargedCents)}
            note="Already charged, to push campaigns further."
          />
          <StatCard
            label="Distributed to causes"
            value={formatUsd(pledges.releasedCents)}
            note="Sent on after episodes that happened."
          />
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400">
          From <span className="font-semibold tabular-nums">{formatCount(pledges.backers)}</span> backers. dLogos
          collects a 5% platform fee, listed separately on every receipt.
        </p>
      </section>

      {/* 2 — Beneficiaries */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
              Your beneficiaries
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              When an episode happens, its pledges are distributed to the causes you choose here.
            </p>
          </div>
          <span className="font-mono rounded-full border border-gray-200 px-2.5 py-1 text-[11px] tabular-nums text-gray-500 dark:border-white/10 dark:text-gray-400">
            {studio.selectedCauseIds.length} of {MAX_CAUSES} selected
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {studio.data.causes.map((c) => {
            const on = studio.selectedCauseIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                data-cause={c.id}
                onClick={() => studio.toggleCause(c.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  on
                    ? "border-transparent bg-white ring-2 ring-dld-violet dark:bg-gray-900"
                    : "border-gray-200 bg-white hover:border-dld-violet/40 dark:border-white/10 dark:bg-gray-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</span>
                  {on && <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-dld-violet" />}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-gray-500 dark:text-gray-400">{c.mission}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3 — Milestone ladder */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Milestone ladder
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            You decide what each rung unlocks. Fans see it before they pledge.
          </p>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900">
          <div className="font-author text-[32px] font-semibold leading-none tabular-nums text-[#947845] dark:text-[#FFCC5F]">
            {formatUsd(pledges.committedCents)}
          </div>
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">pledged so far</div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10">
            <div
              data-ladder-bar
              className="h-full rounded-full bg-gradient-to-r from-[#947845] via-[#FFCC5F] to-[#E0C995] transition-all duration-700"
              style={{ width: `${ladder.pctToNext}%` }}
            />
          </div>

          <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            {ladder.next ? (
              <>
                next: <span className="text-gray-700 dark:text-gray-200">{ladder.next.reward}</span> at{" "}
                <span className="font-semibold tabular-nums">{formatUsd(ladder.next.thresholdCents)}</span>
              </>
            ) : studio.milestones.length === 0 ? (
              <>No rungs yet. Add the first one below.</>
            ) : (
              <>Every rung crossed. Time to add a bigger one.</>
            )}
          </div>

          <ul className="mt-5 divide-y divide-gray-100 dark:divide-white/5">
            {studio.milestones.map((m) => {
              const crossed = pledges.committedCents >= m.thresholdCents;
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
                    onClick={() => studio.removeMilestone(m.id)}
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
        </div>
      </section>

      {/* 4 — Impact report */}
      <section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Impact report
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Your fans have put {formatUsd(pledges.committedCents + pledges.chargedCents)} behind conversations on{" "}
            {studio.data.podcast.name}.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {selected.map((c, i) => (
            <div
              key={c.id}
              data-impact={c.id}
              className="rounded-xl border border-gray-200 bg-white p-4 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="font-author font-semibold text-gray-900 dark:text-white">{c.name}</div>
              <div className="font-author mt-2 text-[24px] font-semibold tabular-nums text-gray-900 dark:text-white">
                {formatUsd(shares[i] ?? 0)}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">distributed to date</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
