import { randomUUID } from "crypto";
import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { getStripe } from "@/lib/pledging/stripe";
import { computeCureDeadline } from "@/lib/pledging/renewal";
import { PLEDGE_DECLINE_GRACE_DAYS } from "@/lib/pledging/copy";
import { ChargeOutcomeUnknownError, isDefinitiveStripeDecline, markChargeAttemptFailed, recordChargeAttemptIntent, reserveChargeAttempt } from "./attempts";
import { restoreDeclinedPledgeForRetry, takeChargeClaim } from "./charging";
import { pledgeContractOf, readPledgeRow } from "./contract";
import { pledgeRefusal } from "./refusal";
import { nowIso } from "./rows";
import { latestFailedChargeAt } from "./transactions";

/**
 * DECLINE RECOVERY AND CARD REPLACEMENT: the per-pledge Stripe screens' writes
 * (`/pledges/[id]/complete`, `/pledges/[id]/update-card`). Ownership is this service's job: the
 * claim authorizes the CHARGE, not the caller, so the pledge is read by `backer_id` first. Refusals
 * are registry codes; an unexpected failure propagates for `callService` to report.
 */

export interface PledgeRecoveryInput {
  /** The verified backer (`guard` `fanToken`): the fan's Supabase user, never the identity cookie. */
  profileId: string;
  pledgeId: string;
}

async function ownPledge(db: Db, pledgeId: string, profileId: string) {
  const row = await readPledgeRow(db, { pledgeId, backerId: profileId });
  if (!row) throw pledgeRefusal("pledge_not_found");
  return row;
}

/**
 * RETRY A DECLINED CONDITIONAL CHARGE through the one claim: charging switch → ownership → decline
 * recovery (inside the cure deadline, episode still confirmed) → the claim (a fresh key, the pair
 * to `charging`) → an on-session PaymentIntent under that key → the intent bound to its reservation
 * and the pledge. The webhook writes the outcome. A definitive decline settles the reservation and
 * rethrows; any other Stripe failure leaves the outcome OPEN (`charge_outcome_unknown`), because
 * Stripe may have charged.
 */
export async function prepareChargeRetryWith(db: Db, stripe: Stripe, { profileId, pledgeId }: PledgeRecoveryInput): Promise<PreparedPledgeIntent> {
  const { chargingEnabled } = await getPledgeGating(db);
  if (!chargingEnabled) throw pledgeRefusal("pledge_charging_disabled");

  const row = await ownPledge(db, pledgeId, profileId);
  const pledge = pledgeContractOf(row);
  if (pledge.conditional_status === "failed") {
    const declinedAt = await latestFailedChargeAt(db, pledge.id);
    const anchor = declinedAt ?? (row.updated_at as string | null) ?? new Date().toISOString();
    // ONE cure deadline (renewal.ts), the date the decline email told the fan.
    const { deadline } = computeCureDeadline({
      declinedAt: anchor,
      expiresAt: (row.expires_at as string | null) ?? new Date(new Date(anchor).getTime() + PLEDGE_DECLINE_GRACE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    });
    const recovery = await restoreDeclinedPledgeForRetry(db, row as Parameters<typeof restoreDeclinedPledgeForRetry>[1], declinedAt, deadline);
    if (!recovery.restored && recovery.reason === "grace_window_closed") throw pledgeRefusal("pledge_grace_window_closed");
    if (!recovery.restored && recovery.reason === "episode_not_confirmed") throw pledgeRefusal("episode_not_confirmed");
  }

  // Client-independent, minted per request, reserved by the claim before Stripe is called.
  const attemptKey = randomUUID();
  const claim = await takeChargeClaim(db, { pledgeId: pledge.id, attemptKey, consentId: pledge.current_consent_id ?? null });

  let paymentIntent: Stripe.PaymentIntent;
  try {
    paymentIntent = await stripe.paymentIntents.create(
      {
        amount: claim.sendLaterAmountCents,
        currency: claim.currency,
        customer: claim.stripeCustomerId,
        payment_method: claim.stripePaymentMethodId,
        metadata: { type: "podcast_pledge", flow_phase: "conditional_charge_retry", pledge_id: pledge.id, attempt_count: String(claim.attemptNumber), attempt_key: attemptKey },
        payment_method_types: ["card"],
        setup_future_usage: "off_session",
      },
      { idempotencyKey: attemptKey },
    );
  } catch (createError) {
    if (isDefinitiveStripeDecline(createError)) {
      await markChargeAttemptFailed(db, attemptKey);
      throw createError;
    }
    throw pledgeRefusal("charge_outcome_unknown", { attemptKey }, new ChargeOutcomeUnknownError({ attemptKey, reason: "transport", cause: createError }));
  }

  // Never throws by contract: the intent exists at Stripe by now.
  await recordChargeAttemptIntent(db, attemptKey, paymentIntent.id);
  try {
    // The intent id on the pledge for the timeline; the state is the claim's, then the webhook's.
    await db.update(podcastPledges).set({ conditionalPaymentIntentId: paymentIntent.id, updatedAt: nowIso() }).where(eq(podcastPledges.id, pledge.id));
  } catch (error) {
    // No client secret: confirming it would charge a card against a pledge with no record of the attempt.
    throw pledgeRefusal("retry_intent_created_pledge_state_write_failed", { pledgeId: pledge.id, paymentIntentId: paymentIntent.id, attemptKey }, error);
  }
  return { client_secret: paymentIntent.client_secret!, pledge_id: pledge.id, intent_type: "payment" };
}

export async function prepareChargeRetry(db: Db, input: PledgeRecoveryInput): Promise<PreparedPledgeIntent> {
  return prepareChargeRetryWith(db, getStripe(), input);
}

/**
 * REPLACE THE CARD BEHIND A PLEDGE: a fresh SetupIntent on the same pledge, terms unchanged, no new
 * consent (the hashed consent names no card). Gated on SAVING, not charging: a fan can fix their
 * card while charging is paused. Reserved `setup` (replay-safe), `flow_phase: card_replacement` so
 * the arming handler never mistakes it for a draft's setup.
 */
export async function prepareCardUpdateWith(db: Db, stripe: Stripe, { profileId, pledgeId }: PledgeRecoveryInput): Promise<PreparedPledgeIntent> {
  const { savingEnabled } = await getPledgeGating(db);
  if (!savingEnabled) throw pledgeRefusal("pledge_saving_disabled");
  const row = await ownPledge(db, pledgeId, profileId);
  const pledge = pledgeContractOf(row);
  // `can_update_card` is derived from the row in one place, so this and the button agree.
  if (!pledge.allowed_actions?.can_update_card) throw pledgeRefusal("pledge_card_not_replaceable");
  const customerId = row.stripe_customer_id as string | null;
  if (!customerId) throw pledgeRefusal("pledge_missing_customer");

  const attemptKey = randomUUID();
  await reserveChargeAttempt(db, { pledgeId: pledge.id, purpose: "setup", attemptKey });
  const setupIntent = await stripe.setupIntents.create(
    { customer: customerId, usage: "off_session", payment_method_types: ["card"], metadata: { type: "podcast_pledge", flow_phase: "card_replacement", pledge_id: pledge.id, attempt_key: attemptKey } },
    { idempotencyKey: attemptKey },
  );
  // An unassigned window is absent, never coerced into a date (P5-R7).
  return { client_secret: setupIntent.client_secret!, pledge_id: pledge.id, intent_type: "setup", expires_at: pledge.expires_at ?? undefined };
}

export async function prepareCardUpdate(db: Db, input: PledgeRecoveryInput): Promise<PreparedPledgeIntent> {
  return prepareCardUpdateWith(db, getStripe(), input);
}
