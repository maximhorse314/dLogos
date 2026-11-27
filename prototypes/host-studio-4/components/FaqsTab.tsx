"use client";

import React from "react";
import { FaqAccordion } from "./FaqAccordion";
import { TabHeader } from "./TabHeader";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface FaqsTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
}

/**
 * The answers to the questions a host asks about running the room. Split out
 * of Settings so configuration (what a toggle does) and reference (what do I
 * ask) are two different reading intents rather than one long scroll.
 *
 * Two FAQ documents sit here, and they are deliberately separate. "How the
 * money moves" is the FAN-facing answer sheet, reached from every summary card
 * on Pledges and surfaced here too; "Running the studio" is the host's own.
 * Both render through one accordion, so neither is retyped when the other
 * changes.
 */
export function FaqsTab({ studio, onNavigate }: FaqsTabProps) {
  return (
    <div className="space-y-8">
      <TabHeader
        title="FAQs"
        sub="The answers to the questions hosts ask us most."
      />

      <section data-studio-faq className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            Running the studio
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The questions hosts ask in the first week.
          </p>
        </div>
        <FaqAccordion entries={studio.data.studioFaq} name="studio" />
      </section>

      <section data-money-faq-section className="space-y-4">
        <div>
          <h3 className="font-author text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white">
            How the money moves
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            The same answers your fans get, so you and they are reading one document. Every summary card on
            Pledges &amp; causes lands on the matching answer.
          </p>
        </div>
        <FaqAccordion entries={studio.data.moneyFaq} name="money-settings" />
        <button
          type="button"
          data-settings-goto-pledges
          onClick={() => onNavigate("pledges")}
          className="text-sm font-medium text-dld-violet hover:underline"
        >
          See where the money stands →
        </button>
      </section>
    </div>
  );
}
