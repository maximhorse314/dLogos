import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import type { SponsorBriefSource, SponsorBudgetId } from "../../_lib/brief";

/**
 * How the rest of the page hands the brief form a head start: a tier from a
 * tier card's button, or the whole estimate from the estimator's last step.
 * One window event, so neither side imports the other.
 */

export const BRIEF_PREFILL_EVENT = "sponsors:brief-prefill";

export interface BriefPrefill {
  tier?: SponsorTier | null;
  budget?: SponsorBudgetId | null;
  topics?: string[];
  /** The nomination picked in the estimator. */
  nomination?: { label: string; href: string } | null;
  brand?: string;
  source?: SponsorBriefSource;
}

export function prefillBrief(detail: BriefPrefill) {
  window.dispatchEvent(new CustomEvent<BriefPrefill>(BRIEF_PREFILL_EVENT, { detail }));
}
