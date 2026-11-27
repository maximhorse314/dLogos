import type Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ConditionalPledgeStatus, PledgeContract, PledgeStatus } from "@/interfaces/pledge";
import type { ErrorCode } from "@/lib/errors";
import { PLEDGE_CONSENT_VERSION } from "@/lib/pledging/server";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { ChargeOutcomeUnknownError, isDefinitiveStripeDecline, markChargeAttemptFailed, recordChargeAttemptIntent } from "./attempts";
import { claimPledgeForCharge } from "./charge";
import { isNominationEpisodeConfirmed } from "./predicates";
import { pledgeRefusal } from "./refusal";
import { nowIso } from "./rows";

/**
 * THE CLAIM IS THE ONLY THING THAT AUTHORIZES MONEY (`charge.ts` `claimPledgeForCharge`: one
 * transaction, the pledge `FOR UPDATE`, the refusal ladder, the attempt key reserved, the pair moved
 * to `charging`). This module turns its answer into what callers act on and owns the Stripe call.
 */

/**
 * The refusals, one per guard, in the order `claim_pledge_for_charge` evaluates them: ORDER IS PART
 * OF THE CONTRACT (a row failing three guards always reports the same one).
 * `claimRefusalLadder.test.ts` extracts the order from the migration and fails on any disagreement.
 */
export const PLEDGE_CLAIM_REFUSAL_CODES = [
  "pledge_not_found",
  "charging_disabled",
  "charge_already_settled",
  "charge_outcome_unknown",
  "revocation_requested",
  "reaffirmation_required",
  "consent_missing",
  "consent_superseded",
  "consent_version_mismatch",
  "consent_terms_mismatch",
  "pledge_state_not_chargeable",
  "pledge_window_closed",
  "episode_not_confirmed",
  "attempt_budget_exhausted",
  "attempt_key_conflict",
] as const;

export type PledgeClaimRefusalCode = (typeof PLEDGE_CLAIM_REFUSAL_CODES)[number];

export function isPledgeClaimRefusalCode(value: unknown): value is PledgeClaimRefusalCode {
  return typeof value === "string" && (PLEDGE_CLAIM_REFUSAL_CODES as readonly string[]).includes(value);
}

/** A claim refusal's registry code: the ladder's own (the switch under its pledging name); an unknown one is `charge_refused`. */
export function claimRefusalCode(refusal: string): ErrorCode {
  if (refusal === "charging_disabled") return "pledge_charging_disabled";
  return isPledgeClaimRefusalCode(refusal) ? (refusal as Exclude<PledgeClaimRefusalCode, "charging_disabled">) : "charge_refused";
}

export interface PledgeChargeClaim {
  attemptNumber: number;
  sendLaterAmountCents: number;
  currency: string;
  stripeCustomerId: string;
  stripePaymentMethodId: string;
}

/**
 * Take the claim, or throw its refusal (an `AppError` whose code is the ladder's; Stripe was never
 * called). A claim that succeeded but cannot fund a charge is a contradiction and throws: the row is
 * `charging` by then, where no automated path touches it and `pledge_stale_charge_reservations()`
 * surfaces it for a human. The claim RETURNS what the Stripe call needs: re-reading after the lock is
 * released would reopen the window the lock closes.
 */
export async function takeChargeClaim(db: Db, input: { pledgeId: string; attemptKey: string; consentId: string | null }): Promise<PledgeChargeClaim> {
  const claim = await claimPledgeForCharge(db, { ...input, consentTextVersion: PLEDGE_CONSENT_VERSION });
  if (!claim.claimed) throw pledgeRefusal(claimRefusalCode(claim.refusalCode), { claim: claim.refusalCode, attemptKey: input.attemptKey });
  if (!claim.stripeCustomerId || !claim.stripePaymentMethodId || !claim.sendLaterAmountCents || claim.sendLaterAmountCents <= 0) {
    throw new Error("The charge claim succeeded but the pledge has no usable payment details. The pledge is now charging and needs reconciliation.");
  }
  return {
    attemptNumber: claim.attemptNumber ?? 1,
    sendLaterAmountCents: claim.sendLaterAmountCents,
    currency: claim.currency ?? "usd",
    stripeCustomerId: claim.stripeCustomerId,
    stripePaymentMethodId: claim.stripePaymentMethodId,
  };
}

export type DeclineRecoveryOutcome =
  | { restored: true }
  | { restored: false; reason: "pledge_not_declined" | "grace_window_closed" | "episode_not_confirmed" | "lost_race" };

/**
 * DECLINE RECOVERY (§8.2): `(confirmed, failed) -> (confirmed, scheduled_for_charge)`, the staging
 * marker a confirmed episode already justifies; the claim then checks everything else. Inside the
 * cure deadline (supplied by `renewal.ts` `computeCureDeadline`, the date the decline email told
 * the fan), with the episode fact still live (refusing AFTER this write would leave a marker no
 * confirmation backs), and the pair re-asserted in the write's own WHERE (two retries cannot both
 * restore). Zero rows is a lost race, not an error: the claim reports the real state.
 */
export async function restoreDeclinedPledgeForRetry(
  db: Db,
  pledge: { id: string; podcast_id: string; nominee_profile_id?: string | null; status: PledgeStatus | string; conditional_status?: ConditionalPledgeStatus | string | null; updated_at?: string | null },
  declinedAt: string | null,
  cureDeadline: string,
): Promise<DeclineRecoveryOutcome> {
  if (pledge.status !== "confirmed" || (pledge.conditional_status ?? "none") !== "failed") return { restored: false, reason: "pledge_not_declined" };
  if (!Number.isFinite(new Date(declinedAt ?? pledge.updated_at ?? 0).getTime())) return { restored: false, reason: "grace_window_closed" };
  if (Date.now() > new Date(cureDeadline).getTime()) return { restored: false, reason: "grace_window_closed" };
  if (!(await isNominationEpisodeConfirmed(db, { podcastId: pledge.podcast_id, nomineeProfileId: pledge.nominee_profile_id ?? null }))) {
    return { restored: false, reason: "episode_not_confirmed" };
  }
  const rows = await db
    .update(podcastPledges)
    .set({ conditionalStatus: "scheduled_for_charge", updatedAt: nowIso() })
    .where(and(eq(podcastPledges.id, pledge.id), eq(podcastPledges.status, "confirmed"), eq(podcastPledges.conditionalStatus, "failed")))
    .returning({ id: podcastPledges.id });
  return rows.length > 0 ? { restored: true } : { restored: false, reason: "lost_race" };
}

/**
 * CHARGE A STORED CARD for the conditional portion (the admin batch, off-session). The charging
 * switch is enforced here AS WELL as inside the claim, so any future caller inherits the refusal.
 * Only a definitive decline proves no money moved (the reservation is marked failed and the error
 * rethrown); anything else leaves the reservation `reserved` with no intent and the pledge
 * `charging`, where no second run can select it (`ChargeOutcomeUnknownError`).
 */
export async function chargeLaterPledge(db: Db, stripe: Stripe, pledge: Pick<PledgeContract, "id" | "current_consent_id">, attemptKey: string): Promise<Stripe.PaymentIntent> {
  const { chargingEnabled } = await getPledgeGating(db);
  if (!chargingEnabled) throw pledgeRefusal("pledge_charging_disabled");
  if (!attemptKey) throw new Error("An attempt key is required to charge a pledge");

  const claim = await takeChargeClaim(db, { pledgeId: pledge.id, attemptKey, consentId: pledge.current_consent_id ?? null });
  let paymentIntent: Stripe.PaymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.create(
      {
        amount: claim.sendLaterAmountCents,
        currency: claim.currency,
        customer: claim.stripeCustomerId,
        payment_method: claim.stripePaymentMethodId,
        off_session: true,
        confirm: true,
        metadata: { type: "podcast_pledge", flow_phase: "conditional_charge", pledge_id: pledge.id, attempt_count: String(claim.attemptNumber), attempt_key: attemptKey },
      },
      { idempotencyKey: attemptKey },
    );
  } catch (chargeError) {
    if (isDefinitiveStripeDecline(chargeError)) {
      await markChargeAttemptFailed(db, attemptKey);
      throw chargeError;
    }
    throw new ChargeOutcomeUnknownError({ attemptKey, reason: "transport", cause: chargeError });
  }
  await recordChargeAttemptIntent(db, attemptKey, paymentIntent.id);
  return paymentIntent;
}
