import {
  PLEDGE_TAKEOVER_COPY,
  PLEDGE_TAKEOVER_LINES,
} from "@/lib/nominate/pledgeLogic";

/**
 * THE LEGACY FLOW'S PLEDGE COPY, frozen (2026-10-07).
 *
 * This Pages-era flow (`NominateFlow`, mounted by `components/nominate/NominateModal` and
 * the preview-gated `pages/pages/nominate.tsx`) still has the two-screen pledge: a
 * One-time / Monthly row, a "Continue to payment" button, a review screen, and a public
 * checkbox that means SHOW. The App Router step dropped all of those on 2026-10-07 and
 * inverted its checkbox to "Don't show my name", so the shared register no longer carries
 * the strings this flow renders. Reading the shared one here would have put "Don't show my
 * name" on a box whose checked state still means public.
 *
 * So the keys whose wording or meaning changed are pinned to their last shared value, and
 * everything else still reads the shared register. Retire this file with the flow.
 */
export const LEGACY_PLEDGE_COPY = {
  ...PLEDGE_TAKEOVER_COPY,
  cadenceHeading: "How often",
  cadenceOnce: "One-time pledge",
  cadenceMonthly: "Monthly pledge",
  cadenceMonthlyBadge: "Coming soon",
  cadenceMonthlyNote: "Monthly pledges are not live yet. Every pledge today is one-time.",
  amountEmpty: "Choose an amount to continue.",
  identityIncomplete: "Add your name and email to continue.",
  publicToggleLabel: "Show my name publicly",
  amountContinue: "Continue to payment",
  identityVerificationNote: "Continue to payment opens as soon as the code is verified.",
  payTitle: "Review your pledge.",
  paySubmit: "Confirm pledge",
  payBack: "Back",
  payConsentMissing:
    "We could not load the terms for this pledge. Nothing was saved. Please try again in a moment.",
  refusedRetry: "Try again",
} as const;

export const LEGACY_PLEDGE_LINES = {
  ...PLEDGE_TAKEOVER_LINES,
  payLead: (totalLabel: string, earmarkLabel: string, organizationName: string) =>
    `Of your ${totalLabel} pledge, ${earmarkLabel} is earmarked for ${organizationName}. The balance is the dLogos platform fee.`,
  payLeadNoBeneficiary: (totalLabel: string) =>
    `${totalLabel} total. The beneficiary for this nomination has not loaded, so there is nothing to confirm yet.`,
} as const;
