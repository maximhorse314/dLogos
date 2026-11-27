"use client";

import React from "react";
import { ArrowLeft } from "lucide-react";
import { FaqAccordion } from "./FaqAccordion";
import { formatUsd } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface MoneyFaqViewProps {
  studio: StudioState;
  /** Which entry to open on arrival. Set by whichever info button was clicked. */
  initialOpenId: string | null;
  onBack: () => void;
}

/**
 * A view, not a modal. The host reaches this by asking a question about their
 * own business, and a modal that has to be dismissed to look at the numbers
 * behind it is the wrong shape for that. It replaces the tab body and comes
 * back with one link.
 *
 * The entry the host asked about opens on arrival, so an info icon lands on an
 * answer rather than on a list of questions.
 */
export function MoneyFaqView({ studio, initialOpenId, onBack }: MoneyFaqViewProps) {
  const { pledges } = studio.data;

  return (
    <div data-money-faq className="space-y-6">
      <button
        type="button"
        data-faq-back
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-dld-violet hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to pledges
      </button>

      <div>
        <h2 className="font-author text-2xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
          How the money moves
        </h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          The same answers your fans get, so you and they are reading one document.
        </p>
      </div>

      <FaqAccordion entries={studio.data.moneyFaq} initialOpenId={initialOpenId} name="money" />

      <div className="rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm leading-relaxed text-gray-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300">
        <span className="font-semibold text-gray-900 dark:text-white">Where this show stands today.</span>{" "}
        <span className="tabular-nums">{formatUsd(pledges.committedCents)}</span> pledged and not yet charged,{" "}
        <span className="tabular-nums">{formatUsd(pledges.chargedCents)}</span> of boosts already charged and spent
        on reach, <span className="tabular-nums">{formatUsd(pledges.releasedCents)}</span> distributed to causes.
      </div>
    </div>
  );
}
