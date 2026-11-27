import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { nominationBoosts } from "@/db/schema";
import type { Db } from "@/db/client";
import { isAdmittedPledgeStatePair, type ConditionalPledgeStatus, type PledgeStatus, type PledgeTransactionStatus } from "@/interfaces/pledge";
import { listPledgeTransactions } from "../contract";
import { insertPledgeEvent } from "../events";
import { refreshOrganizationTotals } from "../lifecycle";
import { finalizePledgeStatus } from "../pledgeState";
import { nowIso } from "../rows";
import { upsertPledgeTransaction } from "../transactions";
import { getPledgeByMetadata, getRefundedPledgeState, type StripeEventContext } from "./shared";

/**
 * WHOSE METADATA A REFUND CARRIES. `refund.metadata` is EMPTY for a refund issued from the Stripe
 * dashboard (the only kind of boost refund); the type lives on the PaymentIntent and its Charge.
 * Precedence refund, charge, payment intent. Each Stripe read is best-effort but LOUD: boosts have no
 * anomaly surface, so the log line (search "Could not read a refunded") is how an operator finds an
 * unclassified one; the fix is setting the boost's `status` to `refunded` by hand.
 */
async function resolveRefundContextMetadata(stripe: Stripe, refund: Stripe.Refund, paymentIntentId: string | null): Promise<Record<string, string>> {
  const own = (refund.metadata ?? {}) as Record<string, string>;
  if (own.type) return own;
  const chargeId = typeof refund.charge === "string" ? refund.charge : refund.charge?.id ?? null;
  if (chargeId) {
    try {
      const chargeMetadata = ((await stripe.charges.retrieve(chargeId)).metadata ?? {}) as Record<string, string>;
      if (chargeMetadata.type) return { ...chargeMetadata, ...own };
    } catch (error) {
      console.error("Could not read a refunded charge's metadata:", { refundId: refund.id, chargeId, paymentIntentId, amountCents: refund.amount, error });
    }
  }
  if (paymentIntentId) {
    try {
      const intentMetadata = ((await stripe.paymentIntents.retrieve(paymentIntentId)).metadata ?? {}) as Record<string, string>;
      if (intentMetadata.type) return { ...intentMetadata, ...own };
    } catch (error) {
      console.error("Could not read a refunded payment intent's metadata:", { refundId: refund.id, chargeId, paymentIntentId, amountCents: refund.amount, error });
    }
  }
  console.error("Refund could not be classified from refund, charge or payment intent metadata:", { refundId: refund.id, chargeId, paymentIntentId, amountCents: refund.amount });
  return own;
}

/** Whether this refund returned the ENTIRE captured amount of its charge. Fails CLOSED (an unreadable charge answers false). */
async function refundCoversWholeCharge(stripe: Stripe, refund: Stripe.Refund): Promise<boolean> {
  const chargeId = typeof refund.charge === "string" ? refund.charge : refund.charge?.id ?? null;
  if (!chargeId) return false;
  try {
    const charge = await stripe.charges.retrieve(chargeId);
    // `amount_refunded` is cumulative: two partial refunds that together cover the charge count as full.
    return charge.amount_captured > 0 && charge.amount_refunded >= charge.amount_captured;
  } catch (error) {
    console.error("Could not read a charge to size its refund:", { chargeId, refundId: refund.id, error });
    return false;
  }
}

/**
 * `refund.created` / `refund.updated` / `refund.failed` (R6): ONE LEDGER ROW PER REFUND ID, partial
 * refunds visible, and a pledge transition only when the refunds FOR THAT CHARGE (from our own
 * ledger, scoped by payment intent) equal it.
 *
 * - A boost: marked `refunded` only when the refund SUCCEEDED and covers the WHOLE charge; its write
 *   error throws (boosts have no anomaly surface, so Stripe retrying is the only recovery).
 * - No charge of ours matches: recorded as an anomaly, never dropped.
 * - MONOTONIC: a stale `pending`/`canceled` never downgrades a settled refund (recorded as a benign
 *   duplicate, NOT `ignored`: nothing is wrong); `refund.failed` after settlement is a bank
 *   rejection that reverses a fact, recorded as an anomaly for a human (never walked back
 *   automatically: no admitted pair leaves `refunded`).
 * - The computed pair is checked against the admitted set first: an inadmissible one is recorded
 *   and returns success (a 23514 would make Stripe retry forever over a refund already recorded).
 *   Anomaly rows carry `conflict_stripe_event_id`, never `stripe_event_id` (C3: the dedupe index
 *   would swallow them against the plain refund event).
 */
export async function handleRefundEvent(db: Db, { refund, stripeEventId, stripe }: StripeEventContext & { refund: Stripe.Refund }): Promise<void> {
  const paymentIntentId = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id ?? null;
  if (!paymentIntentId) return;
  const metadata = await resolveRefundContextMetadata(stripe, refund, paymentIntentId);

  if (metadata.type === "nomination_boost" && metadata.boost_id) {
    if (refund.status !== "succeeded") return;
    if (!(await refundCoversWholeCharge(stripe, refund))) {
      console.warn("A boost refund did not cover the whole charge, so the boost was left alone:", { boostId: metadata.boost_id, refundId: refund.id, refundAmountCents: refund.amount });
      return;
    }
    try {
      await db.update(nominationBoosts).set({ status: "refunded", updatedAt: nowIso() }).where(eq(nominationBoosts.id, metadata.boost_id));
    } catch (boostError) {
      console.error("A boost refund succeeded at Stripe and the boost row was not updated:", { boostId: metadata.boost_id, refundId: refund.id, boostError });
      throw boostError;
    }
    return;
  }

  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, paymentIntentId);
  if (!pledge) return;

  const transactions = await listPledgeTransactions(db, pledge.id);
  const refundedCharge = transactions.find((t) => t.status === "succeeded" && t.transaction_type !== "refund" && t.stripe_payment_intent_id === paymentIntentId);
  if (!refundedCharge) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "refund_issued",
      description: "A refund arrived for a payment this pledge has no recorded successful charge for. This pledge needs reconciliation.",
      payload: { ignored: true, reason: "no_matching_succeeded_charge", observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null, stripe_event_id: stripeEventId, stripe_refund_id: refund.id, stripe_payment_intent_id: paymentIntentId, refund_amount_cents: refund.amount },
    });
    return;
  }

  const settled = transactions.find((t) => t.stripe_refund_id === refund.id && t.status === "succeeded");
  const incomingStatus: PledgeTransactionStatus = refund.status === "succeeded" ? "succeeded" : refund.status === "failed" || refund.status === "canceled" ? "failed" : "pending";
  const reversesASettledRefund = settled !== undefined && refund.status === "failed";

  if (settled && incomingStatus !== "succeeded" && !reversesASettledRefund) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "refund_issued",
      description: "Ignored an out-of-order refund event: this refund is already recorded as returned.",
      payload: { benign_duplicate: true, reason: "refund_already_succeeded", observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null, incoming_refund_status: refund.status, stripe_event_id: stripeEventId, stripe_refund_id: refund.id },
    });
    return;
  }

  // ONE row for this refund, keyed by its own id, with its own amount and the intent it refunds.
  await upsertPledgeTransaction(db, {
    pledgeId: pledge.id,
    transactionType: "refund",
    amountCents: refund.amount,
    status: incomingStatus,
    stripeRefundId: refund.id,
    stripePaymentIntentId: paymentIntentId,
    failureCode: refund.failure_reason ?? null,
    failureMessage: refund.failure_reason ? `Refund ${refund.status}: ${refund.failure_reason}` : null,
  });
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "refund_issued",
    description: refund.status === "succeeded" ? `Refund of $${(refund.amount / 100).toLocaleString()} was returned.` : `A refund of $${(refund.amount / 100).toLocaleString()} is ${refund.status}.`,
    payload: { stripe_event_id: stripeEventId, stripe_refund_id: refund.id, stripe_payment_intent_id: paymentIntentId, refund_status: refund.status, refund_amount_cents: refund.amount },
  });

  if (reversesASettledRefund) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "refund_issued",
      description: "A refund that had already been returned was rejected afterwards. The money is back with us and this pledge still reads as refunded. This pledge needs a human.",
      payload: {
        pledge_state_write_skipped: true,
        reason: "settled_refund_reversed",
        observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null,
        incoming_refund_status: refund.status,
        failure_reason: refund.failure_reason ?? null,
        conflict_stripe_event_id: stripeEventId,
        stripe_refund_id: refund.id,
      },
    });
    return;
  }
  // A refund that has not succeeded moves no money and must not move the pledge.
  if (incomingStatus !== "succeeded") return;

  // Cumulative refunds FOR THIS CHARGE, from our ledger, re-read so this refund counts. A legacy refund
  // row with no intent is attributed only when the pledge has exactly one SUCCEEDED charge (M6).
  const afterWrite = await listPledgeTransactions(db, pledge.id);
  const chargeCount = afterWrite.filter((t) => t.transaction_type !== "refund" && t.status === "succeeded").length;
  const refundedTotal = afterWrite
    .filter((t) => t.transaction_type === "refund" && t.status === "succeeded" && (t.stripe_payment_intent_id === paymentIntentId || (!t.stripe_payment_intent_id && chargeCount === 1)))
    .reduce((sum, t) => sum + (t.amount_cents ?? 0), 0);
  // Partially refunded: visible on the timeline and the ledger, NOT called refunded.
  if (refundedTotal < refundedCharge.amount_cents) return;
  if (refundedCharge.transaction_type === "refund") return;

  const nextState = getRefundedPledgeState(
    pledge as unknown as { status: PledgeStatus; conditional_status?: ConditionalPledgeStatus | null; send_later_amount_cents?: number | null; send_now_amount_cents?: number | null },
    refundedCharge.transaction_type,
  );
  if (!isAdmittedPledgeStatePair(nextState.status, nextState.conditionalStatus)) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "refund_issued",
      description: "Refund recorded, but this pledge's status was left unchanged: the state a full refund implies for it is not a legal one. This pledge needs reconciliation.",
      payload: {
        pledge_state_write_skipped: true,
        reason: "refunded_pair_not_admitted",
        attempted_status: nextState.status,
        attempted_conditional_status: nextState.conditionalStatus,
        observed_status: pledge.status ?? null, observed_conditional_status: pledge.conditional_status ?? null,
        conflict_stripe_event_id: stripeEventId,
        stripe_refund_id: refund.id,
      },
    });
    return;
  }
  await finalizePledgeStatus(db, pledge.id, { status: nextState.status, conditionalStatus: nextState.conditionalStatus, refundedAt: nowIso() });
  await refreshOrganizationTotals(db, pledge.recipient_organization_id ? [pledge.recipient_organization_id as string] : null);
}
