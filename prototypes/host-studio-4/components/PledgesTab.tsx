"use client";

import React, { useState } from "react";
import { Info } from "lucide-react";
import { BeneficiariesSection } from "./BeneficiariesSection";
import { ImpactReport } from "./ImpactReport";
import { MilestoneLadder } from "./MilestoneLadder";
import { MoneyFaqView } from "./MoneyFaqView";
import { MoneyFlowStrip } from "./MoneyFlowStrip";
import { formatCount, formatUsd } from "./studioLogic";
import type { StudioState } from "./useStudio";

interface PledgesTabProps {
  studio: StudioState;
}

/**
 * The money tab. v1 showed three totals and a ladder; a host reading it could
 * not say what a boost was, where the money went, or which campaign any of it
 * belonged to.
 *
 * v2 answers those in order: the flow first, then who receives it, then the
 * ladder per campaign, then the report they can hand to a sponsor. Every
 * summary card carries an info button that lands on the matching answer in the
 * money FAQ, which is a view rather than a modal because it is a document, not
 * an interruption.
 *
 * The impressions card lives on Overview, not here: what the campaigns bought
 * in attention is a daily read, and this tab is about where the money went.
 */
export function PledgesTab({ studio }: PledgesTabProps) {
  const [faqId, setFaqId] = useState<string | null>(null);
  const [faqOpen, setFaqOpen] = useState(false);
  const { pledges } = studio.data;

  const openFaq = (id: string | null) => {
    setFaqId(id);
    setFaqOpen(true);
  };

  if (faqOpen) {
    return <MoneyFaqView studio={studio} initialOpenId={faqId} onBack={() => setFaqOpen(false)} />;
  }

  // Order tells the story of one dollar: promised, then passed on, and only
  // then the separate thing that boosts are. Boosts sitting in the middle read
  // as a step between the two, which is exactly what they are not.
  const cards: Array<{ id: string; label: string; value: string; note: string; faq: string }> = [
    {
      id: "pledged",
      label: "Pledged",
      value: formatUsd(pledges.committedCents),
      note: "Charged only if the episode happens.",
      faq: "faq-pledge",
    },
    {
      id: "distributed",
      label: "Distributed to causes",
      value: formatUsd(pledges.releasedCents),
      note: "Sent on after episodes that happened.",
      faq: "faq-episode",
    },
    {
      id: "charged",
      label: "Charged boosts",
      value: formatUsd(pledges.chargedCents),
      note: "Already charged, and spent on reach.",
      faq: "faq-boost",
    },
  ];

  return (
    <div className="space-y-10">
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
          {cards.map((c) => (
            <div
              key={c.id}
              data-summary-card={c.id}
              className="rounded-xl border border-gray-200 bg-white p-5 dark:border-white/10 dark:bg-gray-900"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-gray-400">
                  {c.label}
                </span>
                <button
                  type="button"
                  title="How the money moves"
                  aria-label={`How ${c.label.toLowerCase()} works`}
                  data-summary-info={c.id}
                  onClick={() => openFaq(c.faq)}
                  className="-m-1 flex-shrink-0 rounded p-1 text-gray-400 transition-colors hover:text-dld-violet"
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
              <div className="font-author mt-2 text-[28px] font-semibold tracking-[-0.02em] tabular-nums text-gray-900 dark:text-white">
                {c.value}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">{c.note}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400">
          From <span className="font-semibold tabular-nums">{formatCount(pledges.backers)}</span> backers. dLogos
          collects a 5% platform fee, listed separately on every receipt.
        </p>
      </section>

      <MoneyFlowStrip studio={studio} onLearnMore={() => openFaq(null)} />

      <BeneficiariesSection studio={studio} />

      <MilestoneLadder studio={studio} />

      <ImpactReport studio={studio} />
    </div>
  );
}
