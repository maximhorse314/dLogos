"use client";

import React from "react";
import NextLink from "next/link";
import { Check, Megaphone, Radio } from "lucide-react";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import s from "@/components/explore-delphi/explore.module.css";
import { HOW_IT_WORKS_STEPS } from "@/prototypes/delphi-landing/components/HowItWorks";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";

/**
 * The zero-state launchpad: a fan with no campaigns yet. No dead counters, no
 * empty panels apologizing for themselves — the page's one job collapses to
 * explaining the loop and getting them into it.
 *
 * TWO CTAs, because there are two ways in and the copy promises both. The
 * primary opens the REAL create-a-nomination flow (the same engage modal the
 * navbar and the browse pages' "Nominate a guest" buttons use) — the page said
 * "Nominate a guest for a show you love" while offering only a link to browse,
 * which is a promise it could not keep. The secondary is browse, for a fan who
 * would rather back something that already exists. The suggestions band below
 * carries its own Vote buttons, so the third path is covered too.
 */
/**
 * THE STEP COPY IS THE LANDING PAGE'S, IMPORTED (not restated).
 *
 * This panel used to describe the loop in its own words -- "Vote / Rally / It airs" against the
 * signed-out landing's "Nominate / Rally / Dialogue" -- so the first thing a fan saw after
 * signing up contradicted the page that had just sold them on it. Importing the array means the
 * two can never drift again; only the ARTWORK differs, because the landing's glyphs are ~2.5MB
 * bitmaps sized for a full-width band and these are small cards.
 */
const STEP_ICONS = [Check, Megaphone, Radio] as const;

export function EmptyState() {
  const engage = useNominateFlow();
  // deferAuthUntilSubmit matches every other entry point: let them build the
  // pairing first and ask for auth at the moment it is written.
  const startNomination = () =>
    engage.open({ intent: ENGAGE_INTENTS.START_CAMPAIGN, deferAuthUntilSubmit: true });

  return (
    <section aria-labelledby="empty-h" className={x.emptyPanel}>
      <div className={`${x.eyebrowRule} ${x.eyebrowCentered}`}>
        <span className={x.eyebrow}>Start here</span>
      </div>
      <h2 id="empty-h" className={s.sectionTitle}>
        Back your first campaign.
      </h2>
      <p className={x.emptyLead}>
        Nominate a guest for a show you love. This page turns into the record of what your voice moved.
      </p>

      <div className={x.emptySteps}>
        {HOW_IT_WORKS_STEPS.map((step, i) => {
          const Icon = STEP_ICONS[i] ?? Check;
          return (
          <div key={step.title} className={x.emptyStep}>
            <div className={x.emptyStepHead}>
              <span className={x.micro}>{step.number}</span>
              <Icon className={x.emptyStepIcon} aria-hidden="true" />
              <span className={x.emptyStepTitle}>{step.title}</span>
            </div>
            <p className={x.emptyStepBody}>{step.body}</p>
          </div>
          );
        })}
      </div>

      <div className={x.emptyCta}>
        <button
          type="button"
          onClick={startNomination}
          className={s.btnPrimary}
          data-empty-cta="start"
          aria-label="Start a nomination: pick a guest and a show"
        >
          Start a nomination
        </button>
        <NextLink
          href="/explore"
          className={s.btnSecondary}
          data-empty-cta="explore"
          aria-label="Explore nominations and cast your first vote"
        >
          Explore nominations
        </NextLink>
      </div>
      {engage.modal}
    </section>
  );
}
