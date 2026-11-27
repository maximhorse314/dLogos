import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";

/**
 * WHAT A PLEDGE'S STATE MEANS TO THE PERSON WHO MADE IT (P5, Track C item 5).
 *
 * Two surfaces used to get this wrong in the same way, and this module is the one answer both now
 * read.
 *
 * `PledgeConfirmedSummary` rendered ONE EMERALD "Pledge confirmed" PANEL from a `PledgeResult` that
 * carries only amounts, ids, splits and an expiry — no `status`, no `conditional_status`. So it said
 * "confirmed" over a pledge that was failed, revoked, expired, refunded, charging or waiting on a
 * re-affirmation. And `/pledges/[id]/complete` handled `(confirmed, failed)` properly and collapsed
 * EVERY OTHER STATE into one sentence: "This pledge no longer needs attention. You can manage it from
 * your pledges dashboard." A fan following a decline email past its cure deadline got that line and no
 * explanation of what happened to their money.
 *
 * THE SEAM THAT MAKES THIS POSSIBLE is `commitPledge`'s return (S6): its `confirmed` outcome carries
 * `status` and `conditionalStatus`, so a surface rendered straight after a commit knows the same facts
 * as one rendered from a fetched contract. Both call `resolvePledgeOutcome` with the pair.
 *
 * WHY IT IS NOT `renewalPanelState`. That function answers "what can this fan DO about the window",
 * and it is allowed to render nothing for a pledge the question does not apply to. This one answers
 * "what HAPPENED", and it must never render nothing: a receipt with no statement of state is how the
 * emerald panel came to sit over a revoked pledge. Every pair resolves, and the exhaustive switch is
 * what enforces that.
 */

export type PledgeOutcomeKind =
  /** Saved and waiting on the episode. The only state the old emerald panel described correctly. */
  | "active"
  /** The card is saved and the webhook has not landed yet. Not a failure, and it must not read as one. */
  | "awaiting_confirmation"
  /** The episode happened. The charge is staged or in flight. */
  | "episode_confirmed"
  /** Charged and released to the beneficiary. */
  | "charged"
  /** A charge was attempted and declined. Curable. */
  | "charge_failed"
  /** The terms need affirming again before anything can be charged (R3). */
  | "needs_reaffirmation"
  /** The fan revoked it, or an admin closed pledging on the nomination. */
  | "revoked"
  /** The window closed without an episode. */
  | "expired"
  /** Charged and refunded. */
  | "refunded"
  /** A draft that was never armed. No card, no authorization. */
  | "draft";

export interface PledgeOutcome {
  kind: PledgeOutcomeKind;
  /**
   * How the panel should read. Green is reserved for the states where that is honest.
   *
   * A `moneyMoved` boolean USED TO SIT BESIDE THIS AND IS DELETED (F10). Its docstring claimed it drove
   * the "nothing was charged" reassurance, and nothing read it: the reassurance is IN the sentences,
   * where a test asserts every state takes one of three honest money positions. A second source for the
   * same fact could only ever agree or drift, and a field no surface reads cannot be caught drifting.
   */
  tone: "positive" | "pending" | "attention" | "settled";
}

const OUTCOME: Record<PledgeOutcomeKind, Omit<PledgeOutcome, "kind">> = {
  active: { tone: "positive" },
  awaiting_confirmation: { tone: "pending" },
  episode_confirmed: { tone: "positive" },
  charged: { tone: "positive" },
  charge_failed: { tone: "attention" },
  needs_reaffirmation: { tone: "attention" },
  revoked: { tone: "settled" },
  expired: { tone: "settled" },
  refunded: { tone: "settled" },
  draft: { tone: "pending" },
};

/**
 * The state pair, resolved. ORDER IS THE CONTRACT, and it mirrors `renewalPanelState`'s for the same
 * reasons: terminal facts first, because nothing after them is true of the pledge any more, and the
 * re-affirmation ahead of the ordinary live state, because a pledge that cannot be charged should not
 * be described as simply waiting.
 */
export function resolvePledgeOutcome(input: {
  status: PledgeStatus;
  conditionalStatus: ConditionalPledgeStatus;
  reaffirmationRequiredAt?: string | null;
}): PledgeOutcome {
  const kind = resolveKind(input);
  return { kind, ...OUTCOME[kind] };
}

function resolveKind(input: {
  status: PledgeStatus;
  conditionalStatus: ConditionalPledgeStatus;
  reaffirmationRequiredAt?: string | null;
}): PledgeOutcomeKind {
  const { status, conditionalStatus } = input;

  // Terminal money facts first. A refund is reported as a refund even though the row also carries the
  // charge that preceded it, because the refund is the later truth.
  if (status === "refunded" || conditionalStatus === "refunded") return "refunded";
  if (status === "canceled" || conditionalStatus === "canceled") return "revoked";
  if (conditionalStatus === "charged") return "charged";
  if (status === "expired" || conditionalStatus === "expired") return "expired";

  // The episode happened. Reported before the re-affirmation check, because a staged or in-flight
  // charge is an operator's problem at that point rather than a fan's task.
  if (conditionalStatus === "scheduled_for_charge" || conditionalStatus === "charging") {
    return "episode_confirmed";
  }

  if (conditionalStatus === "failed") return "charge_failed";

  /**
   * R3 outranks "active". A pledge whose terms need affirming again cannot be charged, so describing
   * it as saved and waiting would be the emerald-panel mistake in a new place.
   */
  if (input.reaffirmationRequiredAt) return "needs_reaffirmation";

  if (status === "confirmed") return "active";

  /**
   * A PENDING PLEDGE IS NOT A FAILURE, and the distinction is the timeout defect in miniature. A card
   * that has been saved while the webhook is still in flight sits at `(pending, none)`, which the old
   * flow rendered as a failed pledge offering the same submit button — after Stripe had already
   * accepted the card. `commitPledge`'s `pending` outcome is the same fact from the other side.
   *
   * A `failed` STATUS (as opposed to a failed conditional status) means the arming itself never
   * completed, so there is no authorization at all: that is a draft, not a pledge waiting on a webhook.
   */
  if (status === "pending") return "awaiting_confirmation";

  return "draft";
}

/**
 * The sentences. Kept beside the resolver rather than in the components, so the summary and the
 * completion page cannot describe the same state differently.
 *
 * Every one of them states whether money moved, because that is the first thing a fan wants to know
 * and the thing a vague sentence leaves them guessing about. d7: no em dashes, no exclamation marks,
 * "released to" rather than "we donate", and no percentages.
 */
export const PLEDGE_OUTCOME_COPY: Record<PledgeOutcomeKind, { headline: string; detail: string }> = {
  active: {
    headline: "Pledge confirmed",
    detail: "Your card is on file and nothing has been charged. It is charged only if the episode is published.",
  },
  awaiting_confirmation: {
    headline: "Card saved, confirming",
    detail:
      "Your card is saved and we are finishing the last step. Nothing has been charged. You do not need to enter it again.",
  },
  episode_confirmed: {
    headline: "The episode is published",
    detail: "The condition your pledge named has been met, so the charge is being prepared. We will email you a receipt.",
  },
  charged: {
    headline: "Charged and released",
    detail: "Your pledge was charged and the earmarked amount was released to the beneficiary.",
  },
  charge_failed: {
    headline: "The charge did not go through",
    detail:
      "Nothing was charged. Putting a new card on file lets us try once more before this pledge closes.",
  },
  needs_reaffirmation: {
    headline: "These terms need confirming",
    detail:
      "Nothing has been charged. This pledge cannot be charged until you confirm its terms again.",
  },
  revoked: {
    headline: "Pledge revoked",
    detail: "This pledge is closed and nothing was charged.",
  },
  expired: {
    headline: "The window closed",
    detail: "This pledge closed without the episode being published, and nothing was charged.",
  },
  refunded: {
    headline: "Pledge refunded",
    detail: "This pledge was charged and then refunded in full.",
  },
  draft: {
    headline: "Pledge not finished",
    detail: "This pledge was never completed, so there is no card on file and nothing was charged.",
  },
};
