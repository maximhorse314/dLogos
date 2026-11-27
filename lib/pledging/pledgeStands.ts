import {
  ADMITTED_PLEDGE_STATE_PAIRS,
  type ConditionalPledgeStatus,
  type PledgeStatus,
} from "@/interfaces/pledge";

/**
 * DOES THIS FAN'S PLEDGE STILL STAND? (P6a U7, S6, P6-R5.)
 *
 * The one definition three fan-facing surfaces read: the `pledged` checklist step
 * on fan home, its Pledges stat cell, and the drill-down that labels states. One
 * pure function rather than three inline checks, because the failure mode is a
 * checklist that ticks for a pledge the fan has already revoked.
 *
 * ## The rule (P6-R5), and why it is not the counting predicate
 *
 * A pledge STANDS when it is **pending or slot-occupying**: the fan has committed
 * and nothing has ended it. Revoked, expired and refunded do NOT tick, and that
 * is deliberate — **a shrinking checklist is honest**. Re-offering the step after
 * a revocation is an INVITATION, never a claim that the fan failed to do
 * something.
 *
 * It is deliberately NOT `pledge_counts_publicly`'s membership, and the
 * difference is the whole point of having a separate function:
 *   * `pending` STANDS here and does not count publicly. A fan who has just
 *     submitted and is waiting on the webhook has done the thing; telling them
 *     otherwise on their own dashboard, while the public total correctly does not
 *     include them yet, would be describing them by a rule written for strangers.
 *   * `(confirmed, failed)` — a curable declined charge — STANDS, matching P4-R2:
 *     the pledge has not been withdrawn, only the card declined, and the fan has
 *     a grace window to fix it.
 *
 * ## Why it takes the two columns, not a contract
 *
 * So it can be exercised over ALL SIXTEEN admitted pairs without constructing
 * sixteen contracts, and so no caller can pass a shape that smuggles in a third
 * signal. `pledgeContractStands` is the thin convenience over a real row.
 */

/**
 * The conditional legs that mean "this pledge is still in play".
 *
 * Enumerated rather than expressed as "not terminal", because the terminal set is
 * the thing that grows: a new conditional leg added to the lifecycle would be
 * silently treated as STANDING by a negation, and a step that ticks for a state
 * nobody has considered is exactly the false claim this function exists to stop.
 * An unrecognised leg therefore does NOT stand.
 */
const STANDING_CONDITIONAL: ReadonlySet<ConditionalPledgeStatus> = new Set<ConditionalPledgeStatus>([
  // The fan's card is saved and the window is open.
  "active",
  // The episode was confirmed and the charge is queued.
  "scheduled_for_charge",
  // The charge mutex: claimed, Stripe not yet answered.
  "charging",
  // Charged. The pledge stands in the strongest sense.
  "charged",
  // A DECLINED charge, which is curable (P4-R2). The fan has not withdrawn.
  "failed",
]);

export function pledgeStandsNow(
  status: PledgeStatus,
  conditionalStatus: ConditionalPledgeStatus
): boolean {
  // A submitted draft awaiting its webhook. The fan has acted; only Stripe has
  // not answered.
  if (status === "pending") return conditionalStatus === "none";
  if (status !== "confirmed") return false;
  return STANDING_CONDITIONAL.has(conditionalStatus);
}

/** The same rule over a real row. */
export function pledgeContractStands(contract: {
  status: PledgeStatus;
  conditional_status: ConditionalPledgeStatus;
}): boolean {
  return pledgeStandsNow(contract.status, contract.conditional_status);
}

/**
 * Why a pledge no longer stands, for the ONE place a fan may be shown a state
 * (`spec:357`, the fan-home drill-down).
 *
 * `null` when it stands. Every other answer is a labelled state rather than a
 * silently shrinking number: a fan who revoked should read "Revoked", not watch a
 * count drop with no explanation. The labels name what happened to the PLEDGE and
 * carry no date, because charging is off and no date exists to promise.
 */
export function pledgeStateLabel(
  status: PledgeStatus,
  conditionalStatus: ConditionalPledgeStatus
): string | null {
  if (pledgeStandsNow(status, conditionalStatus)) return null;
  if (status === "refunded" || conditionalStatus === "refunded") return "Refunded";
  if (status === "canceled" || conditionalStatus === "canceled") return "Revoked";
  if (status === "expired" || conditionalStatus === "expired") return "Expired";
  if (status === "failed") return "Card declined";
  // Every admitted pair is covered above; an unadmitted one reaches here rather
  // than being described wrongly.
  return "Not active";
}

/**
 * Every admitted pair, exported so a test can exercise the predicate over the
 * real state space instead of a hand-picked sample. Re-exported rather than
 * re-listed: the mirror in `interfaces/pledge.ts` is asserted equal to the
 * migration's CHECK, so a pair added there is exercised here for free.
 */
export const ALL_ADMITTED_PAIRS = ADMITTED_PLEDGE_STATE_PAIRS;
