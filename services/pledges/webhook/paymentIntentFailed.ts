import type Stripe from "stripe";
import type { Db } from "@/db/client";
import type { PledgeStatus } from "@/interfaces/pledge";
import { buildRevokedReceiptContext, type PledgeReceiptRow } from "@/lib/pledging/communications";
import { formatConsentMoney } from "@/lib/pledging/shared";
import { getBaseUrl } from "@/utils/url-helpers";
import { recordPledgeCommunicationSafely, resolvePledgeRecipient } from "../communications";
import type { PledgeRowData } from "../contract";
import { activeNominationClosure } from "../episodes";
import { insertPledgeEvent } from "../events";
import { finalizePledgeStatus } from "../pledgeState";
import { revokePledgeRow } from "../revocation";
import { upsertPledgeTransaction } from "../transactions";
import { getPledgeByMetadata, recordChargeOutcomeCommunications, type StripeEventContext } from "./shared";

/**
 * A failure transition applies only from states with a charge in flight (the pair CHECK admits
 * nothing else: a stray or out-of-order event would raise 23514 and Stripe would retry forever). A
 * refusal is RECORDED, under `later_charge_failed` for both legs (the event type union is
 * CHECK-constrained), with the observed pair.
 */
async function recordIgnoredPaymentFailure(db: Db, pledge: PledgeRowData, input: { leg: "initial" | "conditional"; stripeEventId: string; paymentIntentId: string; failureMessage: string }) {
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_charge_failed",
    description: `Ignored a Stripe payment_failed event for the ${input.leg} leg: this pledge is ${pledge.status ?? "unknown"} / ${pledge.conditional_status ?? "none"}, which has no charge in flight.`,
    payload: {
      ignored: true,
      leg: input.leg,
      observed_status: pledge.status ?? null,
      observed_conditional_status: pledge.conditional_status ?? null,
      failure_message: input.failureMessage,
      stripe_event_id: input.stripeEventId,
      stripe_payment_intent_id: input.paymentIntentId,
    },
  });
}

/**
 * The conditional leg fails only from a confirmed row with a charge outstanding. `failed` belongs
 * here: a retry dispatches from (confirmed, failed), so its PaymentIntent failing is recorded here.
 */
const CONDITIONAL_FAILABLE_STATUSES = ["active", "scheduled_for_charge", "charging", "failed"];

/** The in-flight charge declined after the backer revoked: the revocation is applied (nothing moved). */
async function applyRevocationAfterDecline(db: Db, pledge: PledgeRowData, paymentIntent: Stripe.PaymentIntent, stripeEventId: string, failureMessage: string): Promise<boolean> {
  const revocation = await revokePledgeRow(db, { pledgeId: pledge.id, actorType: "admin", reason: "Applied the backer's revocation after the in-flight charge declined." });
  if (revocation.revoked) {
    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_charge_canceled",
      description: "The in-flight charge declined, so the revocation this backer asked for was applied. Nothing was charged.",
      payload: { reason: "revocation_applied_after_decline", revoked: true, failure_message: failureMessage, stripe_event_id: stripeEventId, stripe_payment_intent_id: paymentIntent.id },
    });
    /**
     * The outcome email for this branch is the revocation receipt (a fan who revoked does not need a
     * decline notice), or, when an admin closed the nomination, D9's closure notice (I3): the decline
     * is what makes "revoked, nothing was charged" true, so ONE document says both things.
     */
    try {
      const closure = await activeNominationClosure(db, pledge.podcast_id, (pledge.nominee_profile_id as string | null) ?? null);
      const recipient = await resolvePledgeRecipient(db, (pledge.backer_id as string | null) ?? null, pledge.customer_email as string | null);
      await recordPledgeCommunicationSafely(db, {
        pledgeId: pledge.id,
        recipient,
        render: closure
          ? {
              kind: "pledge_pledging_closed",
              ctx: {
                recipientName: recipient.name,
                podcastName: (pledge.podcast_name_snapshot as string | null) ?? "the show",
                nomineeName: (pledge.guest_name_snapshot as string | null) ?? null,
                managePledgeUrl: `${getBaseUrl()}/pledges`,
                totalLabel: formatConsentMoney((pledge.total_amount_cents as number | null) ?? 0),
                earmarkLabel: formatConsentMoney((pledge.earmark_cents as number | null) ?? 0),
                beneficiaryName: (pledge.recipient_organization_name_snapshot as string | null) ?? "the chosen charity",
                closureReason: closure.reason,
              },
            }
          : {
              kind: "pledge_revoked",
              ctx: buildRevokedReceiptContext(pledge as PledgeReceiptRow, { recipientName: recipient.name, managePledgeUrl: `${getBaseUrl()}/pledges`, revokedAt: new Date().toISOString() }),
            },
      });
    } catch (receiptError) {
      console.error("Revocation applied after a decline but its receipt was not recorded:", { pledgeId: pledge.id, receiptError });
    }
    return true;
  }

  // The refused half is an ANOMALY: listable (gate key + observed pair, the one the decline just wrote)
  // and kept off the dedupe index (`conflict_stripe_event_id`), or it would swallow the decline's own event (C3).
  await insertPledgeEvent(db, {
    pledgeId: pledge.id,
    eventType: "later_charge_failed",
    description: "The in-flight charge declined and the backer's revocation could not be applied. This pledge needs a human.",
    payload: {
      pledge_state_write_skipped: true,
      reason: "revocation_not_applied_after_decline",
      revoked: false,
      refusal_code: revocation.refusalCode,
      observed_status: "confirmed",
      observed_conditional_status: "failed",
      failure_message: failureMessage,
      conflict_stripe_event_id: stripeEventId,
      stripe_payment_intent_id: paymentIntent.id,
    },
  });
  return false;
}

/** `payment_intent.payment_failed` for a pledge: the conditional leg (a decline, or a revocation applied), or the legacy initial leg. */
export async function handlePaymentIntentFailed(db: Db, { paymentIntent, stripeEventId }: StripeEventContext & { paymentIntent: Stripe.PaymentIntent }): Promise<void> {
  const metadata = paymentIntent.metadata || {};
  if (metadata.type !== "podcast_pledge") return;
  const pledge = await getPledgeByMetadata(db, metadata.pledge_id, paymentIntent.id);
  if (!pledge) return;
  const failureMessage = paymentIntent.last_payment_error?.message ?? "Payment failed";
  const failureCode = paymentIntent.last_payment_error?.code ?? null;

  if (metadata.flow_phase === "conditional_charge" || metadata.flow_phase === "conditional_charge_retry") {
    if (pledge.status !== "confirmed" || !CONDITIONAL_FAILABLE_STATUSES.includes((pledge.conditional_status as string | null) ?? "none")) {
      await recordIgnoredPaymentFailure(db, pledge, { leg: "conditional", stripeEventId, paymentIntentId: paymentIntent.id, failureMessage });
      return;
    }
    await upsertPledgeTransaction(db, {
      pledgeId: pledge.id,
      transactionType: "send_later_charge",
      amountCents: (pledge.send_later_amount_cents as number | null) ?? paymentIntent.amount,
      status: "failed",
      stripePaymentIntentId: paymentIntent.id,
      failureCode,
      failureMessage,
    });
    // The decline ends the charge's flight, so the row leaves `charging` FIRST: `revokePledgeRow`
    // refuses a pledge still `charging` (charge_in_flight), which is exactly what this decline settles.
    await finalizePledgeStatus(db, pledge.id, { status: pledge.status as PledgeStatus, conditionalStatus: "failed", conditionalPaymentIntentId: paymentIntent.id, latestErrorMessage: failureMessage });
    // A decline proves no money moved, so a revocation requested in flight is simply applied (failed -> canceled).
    if (pledge.revocation_requested_at && (await applyRevocationAfterDecline(db, pledge, paymentIntent, stripeEventId, failureMessage))) return;

    await insertPledgeEvent(db, {
      pledgeId: pledge.id,
      eventType: "later_charge_failed",
      description: failureMessage,
      payload: { stripe_event_id: stripeEventId, stripe_payment_intent_id: paymentIntent.id },
    });
    // ══ THE DECLINE IS RECORDED. ══ The grace period only helps a backer who knows about it.
    await recordChargeOutcomeCommunications(db, pledge, "failed", { occurredAt: new Date().toISOString(), attemptKey: paymentIntent.metadata?.attempt_key ?? null });
    return;
  }

  // The initial leg fails only out of a draft that never got a card, to (failed, failed) ((failed, none) is not admitted).
  if (pledge.status !== "pending" || ((pledge.conditional_status as string | null) ?? "none") !== "none") {
    await recordIgnoredPaymentFailure(db, pledge, { leg: "initial", stripeEventId, paymentIntentId: paymentIntent.id, failureMessage });
    return;
  }
  await finalizePledgeStatus(db, pledge.id, { status: "failed", conditionalStatus: "failed", immediatePaymentIntentId: paymentIntent.id, latestErrorMessage: failureMessage });
}
