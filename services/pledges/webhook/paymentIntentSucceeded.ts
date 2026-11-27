import type Stripe from "stripe";
import type { Db } from "@/db/client";
import type { PledgeRowData } from "../contract";
import { activeNominationClosure } from "../episodes";
import { insertPledgeEvent } from "../events";
import { refreshOrganizationTotals } from "../lifecycle";
import { finalizePledgeStatus } from "../pledgeState";
import { upsertPledgeTransaction } from "../transactions";
import { getPledgeByMetadata, hasConditionalPortion, laterActiveDescription, recordChargeOutcomeCommunications, type StripeEventContext } from "./shared";

const orgIds = (pledge: PledgeRowData) => (pledge.recipient_organization_id ? [pledge.recipient_organization_id as string] : null);

/** The legacy send-now leg succeeded (D1 means no new one is created). */
async function initialPaymentSucceeded(db: Db, paymentIntent: Stripe.PaymentIntent, pledge: PledgeRowData, stripeEventId: string) {
  // S7: STRIPE'S FIGURE, not the row's intention: the ledger records what Stripe took.
  await upsertPledgeTransaction(db, { pledgeId: pledge.id, transactionType: "send_now_charge", amountCents: paymentIntent.amount, status: "succeeded", stripePaymentIntentId: paymentIntent.id });

  if (!hasConditionalPortion(pledge)) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "send_now_charge_succeeded",
      description: "Send-now payment succeeded at Stripe, but this pledge has no conditional portion, so its status was left unchanged. This pledge needs reconciliation.",
      payload: {
        pledge_state_write_skipped: true,
        reason: "pure_send_now_shape_has_no_legal_confirmed_pair",
        observed_status: pledge.status ?? null,
        observed_conditional_status: pledge.conditional_status ?? null,
        send_now_amount_cents: pledge.send_now_amount_cents ?? paymentIntent.amount,
        send_later_amount_cents: pledge.send_later_amount_cents ?? 0,
        stripe_event_id: stripeEventId,
        stripe_payment_intent_id: paymentIntent.id,
      },
    });
    return;
  }

  await finalizePledgeStatus(db, pledge.id, {
    status: "confirmed",
    conditionalStatus: "active",
    immediatePaymentIntentId: paymentIntent.id,
    stripePaymentMethodId: typeof paymentIntent.payment_method === "string" ? paymentIntent.payment_method : null,
    latestErrorMessage: null,
  });
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "send_now_charge_succeeded",
    description: `Sent $${(((pledge.send_now_amount_cents as number | null) ?? paymentIntent.amount) / 100).toLocaleString()} now to show support.`,
    payload: { stripe_event_id: stripeEventId, stripe_payment_intent_id: paymentIntent.id },
  });
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_portion_activated",
    description: laterActiveDescription(pledge),
    payload: { stripe_event_id: stripeEventId, stripe_payment_intent_id: paymentIntent.id },
  });
  await refreshOrganizationTotals(db, orgIds(pledge));
}

/** The conditional charge (the batch's off-session one, or a fan's retry) succeeded. */
async function conditionalPaymentSucceeded(db: Db, paymentIntent: Stripe.PaymentIntent, pledge: PledgeRowData, stripeEventId: string) {
  await upsertPledgeTransaction(db, {
    pledgeId: pledge.id,
    transactionType: "send_later_charge",
    amountCents: (pledge.send_later_amount_cents as number | null) ?? paymentIntent.amount,
    status: "succeeded",
    stripePaymentIntentId: paymentIntent.id,
  });
  await finalizePledgeStatus(db, pledge.id, {
    status: "confirmed",
    conditionalStatus: "charged",
    conditionalPaymentIntentId: paymentIntent.id,
    stripePaymentMethodId: typeof paymentIntent.payment_method === "string" ? paymentIntent.payment_method : null,
    latestErrorMessage: null,
  });
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_charge_succeeded",
    description: `Charged $${(((pledge.send_later_amount_cents as number | null) ?? paymentIntent.amount) / 100).toLocaleString()} after release verification.`,
    payload: { stripe_event_id: stripeEventId, stripe_payment_intent_id: paymentIntent.id },
  });

  /**
   * THE BACKER REVOKED WHILE THIS CHARGE WAS IN FLIGHT, AND THE CHARGE WON. The row stays `charged`
   * (the money moved); the CONFLICT is recorded for a human, with the observed CHARGED pair so it
   * self-heals once a refund settles it. No refund is issued here (P7's). The closure notice D9 owes
   * cannot be sent on this side ("nothing was charged" would be false), so it is recorded as owed.
   * The payload carries `conflict_stripe_event_id`, never `stripe_event_id`: the latter would collide
   * with the charge event above on the dedupe index and this row (a refund is owed) would vanish (C3).
   */
  if (pledge.revocation_requested_at) {
    const closure = await activeNominationClosure(db, pledge.podcast_id, (pledge.nominee_profile_id as string | null) ?? null).catch((closureError) => {
      console.error("Could not read a nomination closure while recording a charge conflict:", { pledgeId: pledge.id, closureError });
      return null;
    });
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_charge_succeeded",
      description: closure
        ? "Pledging was closed for this nomination and the charge was already in flight, and it succeeded. The money was taken, the revocation was not applied, and this backer has not been told pledging closed. A refund is owed and this pledge needs a human."
        : "This backer revoked their pledge while the charge was in flight, and the charge succeeded. The money was taken and their revocation was not applied. A refund is owed and this pledge needs a human.",
      payload: {
        pledge_state_write_skipped: true,
        reason: "revocation_not_applied_charge_succeeded",
        pledging_closed: Boolean(closure),
        closure_notice_owed: Boolean(closure),
        closure_reason: closure?.reason ?? null,
        observed_status: "confirmed",
        observed_conditional_status: "charged",
        revocation_requested_at: pledge.revocation_requested_at,
        conflict_stripe_event_id: stripeEventId,
        stripe_payment_intent_id: paymentIntent.id,
      },
    });
  }

  // ══ THE CHARGE IS RECORDED. NOTHING BELOW MAY FAIL THIS HANDLER. ══ The receipt goes out on both sides of the race.
  await recordChargeOutcomeCommunications(db, pledge, "succeeded", { occurredAt: new Date().toISOString(), attemptKey: paymentIntent.metadata?.attempt_key ?? null });
  await refreshOrganizationTotals(db, orgIds(pledge));
}

/** `payment_intent.succeeded` for a pledge: the conditional leg by its flow phase, else the legacy send-now leg. */
export async function handlePaymentIntentSucceeded(db: Db, { paymentIntent, stripeEventId }: StripeEventContext & { paymentIntent: Stripe.PaymentIntent }): Promise<void> {
  const metadata = paymentIntent.metadata || {};
  if (metadata.type !== "podcast_pledge") return;
  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, paymentIntent.id);
  if (!pledge) return;
  if (metadata.flow_phase === "conditional_charge" || metadata.flow_phase === "conditional_charge_retry") {
    await conditionalPaymentSucceeded(db, paymentIntent, pledge, stripeEventId);
    return;
  }
  await initialPaymentSucceeded(db, paymentIntent, pledge, stripeEventId);
}
