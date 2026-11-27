import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { z } from "zod";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { refreshOrganizationTotals } from "@/services/pledges";
import { insertPledgeEvent } from "@/services/pledges/events";
import { upsertPledgeTransaction } from "@/services/pledges/transactions";
import { isAdmittedPledgeStatePair as isRefundPledgeStateWritable } from "@/interfaces/pledge";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";
import { getDb } from "@/db/client";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

const RefundSchema = z.object({
  reason: z.string().min(5, "Refund reason is required"),
});

const PledgeIdSchema = z.string().uuid("Pledge ID must be a valid UUID");

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const pledgeId = PledgeIdSchema.safeParse(req.query.id);
  if (!pledgeId.success) {
    return res.status(400).json(errorResponse("invalid_pledge_id", pledgeId.error.issues.map((issue) => issue.message).join(", ")));
  }

  const validation = RefundSchema.safeParse(req.body);
  if (!validation.success) {
    return res.status(400).json(errorResponse("invalid_refund_request", validation.error.issues.map((issue) => issue.message).join(", ")));
  }

  try {
    const supabase = gate.serviceClient;

    const { data: pledge, error: pledgeError } = await supabase
      .from("podcast_pledges")
      .select("recipient_organization_id, status, conditional_status, send_later_amount_cents, refunded_at")
      .eq("id", pledgeId.data)
      .single();

    if (pledgeError) {
      throw pledgeError;
    }

    const { data: transactions, error } = await supabase
      .from("podcast_pledge_transactions")
      .select("*")
      .eq("pledge_id", pledgeId.data)
      .neq("transaction_type", "refund")
      .eq("status", "succeeded");

    if (error) {
      throw error;
    }

    const results = [];
    let refundedImmediate = false;
    let refundedLater = false;
    const hadSuccessfulImmediate = (transactions ?? []).some(
      (transaction) => transaction.transaction_type === "send_now_charge"
    );

    /**
     * M14: A FAILURE MID-LOOP MUST NOT DISCARD THE REFUNDS THAT ALREADY WENT OUT.
     *
     * `results` is built inside this loop and read in the response below, so a throw on the SECOND
     * leg — a Stripe error, a rejected ledger write — carried the FIRST leg's refund id into the
     * outer catch and out of existence. The operator was told "Failed to refund pledge" about a
     * pledge that had really been partly refunded, with no record of which part.
     *
     * The loop therefore catches its own failure, records what went out and what did not, and lets
     * the response report a partial run. `refunds.create` is called with an idempotency key derived
     * from the transaction, so a retry cannot double-refund the leg that already succeeded.
     */
    let loopFailure: unknown = null;

    for (const transaction of transactions ?? []) {
      if (!transaction.stripe_payment_intent_id) {
        continue;
      }

      try {
        const refund = await stripe.refunds.create({
          payment_intent: transaction.stripe_payment_intent_id,
          reason: "requested_by_customer",
          metadata: {
            pledge_id: pledgeId.data,
            transaction_type: transaction.transaction_type,
            refund_reason: validation.data.reason,
          },
        }, {
          idempotencyKey: `refund_${pledgeId.data}_${transaction.id}`,
        });

        await upsertPledgeTransaction(await getDb(), {
          pledgeId: pledgeId.data,
          transactionType: "refund",
          amountCents: transaction.amount_cents,
          status: refund.status === "failed" ? "failed" : "succeeded",
          stripeRefundId: refund.id,
          /**
           * THE CHARGE THIS REFUND IS AGAINST. Without it the row carries NULL forever, and the
           * webhook's per-charge cumulative comparison cannot attribute it — so on a two-leg pledge,
           * the one shape that scoping exists for, an admin-issued refund is invisible to the total
           * and the pledge never transitions. This route already knows the intent: it is the
           * transaction it just refunded.
           */
          stripePaymentIntentId: transaction.stripe_payment_intent_id,
        });

        if (transaction.transaction_type === "send_now_charge") {
          refundedImmediate = true;
        }
        if (transaction.transaction_type === "send_later_charge") {
          refundedLater = true;
        }

        results.push({ refund_id: refund.id, amount_cents: transaction.amount_cents });
      } catch (legError) {
        console.error("A refund leg failed after earlier legs had already gone out:", {
          pledgeId: pledgeId.data,
          transactionId: transaction.id,
          refundsAlreadyIssued: results.length,
          legError,
        });
        loopFailure = legError;
        break;
      }
    }

    /**
     * A PARTIAL RUN IS REPORTED, NOT COLLAPSED INTO A 500. If money went out and then a leg failed,
     * the refunds that succeeded are the thing the operator has to reconcile against, so they are
     * named in `data` and the failure is recorded as an anomaly on the pledge. Nothing moves the
     * pledge row: a partially refunded pledge is not refunded, and the webhook's cumulative
     * comparison is what decides that once its events arrive.
     */
    if (loopFailure) {
      try {
        await insertPledgeEvent(await getDb(), {
          pledgeId: pledgeId.data,
          eventType: "refund_issued",
          description:
            results.length > 0
              ? "Part of this pledge was refunded and the rest failed. This pledge needs reconciliation."
              : "A refund for this pledge failed before any money moved.",
          actorType: "admin",
          actorId: gate.adminProfileId,
          payload: {
            pledge_state_write_skipped: true,
            reason: "refund_run_incomplete",
            observed_status: pledge.status ?? null,
            observed_conditional_status: pledge.conditional_status ?? null,
            refunds: results,
          },
        });
      } catch (eventError) {
        console.error("Could not record an incomplete refund run:", eventError);
      }

      // Same shape as the money-has-left response below: `success: false` so no caller reads it as
      // clean, `data` still carrying the refunds that really went out.
      return res.status(502).json({
        ...errorResponse(
          "refund_run_incomplete",
          results.length > 0
            ? "Some refunds went out and one failed. The money for the ones that succeeded has been returned. Check this pledge before refunding again."
            : "The refund could not be issued. Nothing was refunded."
        ),
        data: { refunds: results, pledge_state_updated: false },
      });
    }

    const nextStatus =
      refundedImmediate || (!hadSuccessfulImmediate && refundedLater) ? "refunded" : pledge.status;
    const nextConditionalStatus = refundedLater
      ? "refunded"
      : refundedImmediate && (pledge.send_later_amount_cents ?? 0) > 0 && ["active", "scheduled_for_charge", "failed"].includes(pledge.conditional_status ?? "none")
        ? "canceled"
        : (pledge.conditional_status ?? "none");

    /**
     * THE RECORDED-REFUSAL GUARD, producer P-a (the queued item R6's `(refunded, none)` drop is
     * gated on). `20260812100406` names two producers of that pair and this is the narrow one:
     * refunding the send-now leg computes `nextConditionalStatus` as the row's EXISTING
     * conditional_status, so on a row already at `'none'` it writes `(refunded, none)` — a pair the
     * CHECK no longer admits. The UPDATE would raise 23514 AFTER the money has left, and the
     * operator would read a 500 about a refund that succeeded.
     *
     * The refunds and their ledger rows are already written above, so nothing about the money is
     * lost. What is withheld is a transition that cannot land, and it is RECORDED rather than
     * attempted, using the same payload keys `pledge_unactioned_anomalies` matches so the row is
     * listable and self-heals when a human resolves it.
     */
    if (!isRefundPledgeStateWritable(nextStatus, nextConditionalStatus)) {
      try {
        await insertPledgeEvent(await getDb(), {
          pledgeId: pledgeId.data,
          eventType: "refund_issued",
          description:
            "Refund issued at Stripe, and this pledge's status was left unchanged: the state a " +
            "full refund implies for it is not a legal one. This pledge needs reconciliation.",
          actorType: "admin",
          actorId: gate.adminProfileId,
          payload: {
            pledge_state_write_skipped: true,
            reason: "refunded_pair_not_admitted",
            attempted_status: nextStatus,
            attempted_conditional_status: nextConditionalStatus,
            observed_status: pledge.status ?? null,
            observed_conditional_status: pledge.conditional_status ?? null,
            refunds: results,
          },
        });
      } catch (eventError) {
        console.error("Could not record the refund pair-refusal event:", eventError);
      }

      return res.status(200).json(
        successResponse(
          { refunds: results, pledge_state_updated: false },
          "The refund went through at Stripe. This pledge's status could not be updated because " +
            "the state a full refund implies for it is not a legal one, so it needs reconciling by hand."
        )
      );
    }

    // THE MONEY HAS ALREADY LEFT by this point: the Stripe refunds above are done and
    // their transaction rows are written. So this UPDATE is the one write whose failure
    // cannot be papered over. Unchecked, a rejection (e.g. the pair CHECK refusing the
    // computed (status, conditional_status)) left the refund real, the pledge row saying
    // nothing about it, and the response a clean 200 — the operator had no way to know
    // reconciliation was needed.
    const { error: pledgeUpdateError } = await supabase
      .from("podcast_pledges")
      .update({
        status: nextStatus,
        conditional_status: nextConditionalStatus,
        refunded_at: refundedImmediate || refundedLater ? new Date().toISOString() : (pledge.refunded_at ?? null),
        updated_at: new Date().toISOString(),
      })
      .eq("id", pledgeId.data);

    if (pledgeUpdateError) {
      console.error("Refund succeeded at Stripe but the pledge-state write failed:", {
        pledgeId: pledgeId.data,
        attemptedStatus: nextStatus,
        attemptedConditionalStatus: nextConditionalStatus,
        error: pledgeUpdateError,
      });

      // Record what actually happened. Wrapped because this branch's whole purpose is to
      // reach the operator: if the event insert also failed and threw, the outer catch
      // would answer with the generic "Failed to refund pledge", which is the one thing
      // that must not happen when money has moved.
      try {
        await insertPledgeEvent(await getDb(), {
          pledgeId: pledgeId.data,
          eventType: "refund_issued",
          description:
            "Refund issued at Stripe, but the pledge status write was rejected. This pledge needs reconciliation.",
          actorType: "admin",
          actorId: gate.adminProfileId,
          payload: {
            /**
             * I7: THE GATE KEY AND THE OBSERVED PAIR, on what is arguably the most important anomaly
             * in this seam — money returned, pledge row silently disagreeing.
             *
             * `pledge_state_write_failed` is the honest REASON but it is not a key
             * `pledge_unactioned_anomalies` gates on: that predicate reads
             * `pledge_state_write_skipped` or `ignored`, so this row matched nothing and never
             * reached the Reconcile tab. It also carried no observed pair, so even with the gate the
             * predicate would have compared against its `(pending, none)` fallback, which a refunded
             * pledge is not — invisible twice over.
             *
             * The write did not land, so `skipped` is true of it in the sense the predicate means.
             * The sibling branch thirty lines above had both keys right all along, which is what
             * makes this a slip rather than a design.
             */
            pledge_state_write_skipped: true,
            pledge_state_write_failed: true,
            reason: validation.data.reason,
            attempted_status: nextStatus,
            attempted_conditional_status: nextConditionalStatus,
            observed_status: pledge.status ?? null,
            observed_conditional_status: pledge.conditional_status ?? null,
            refunds: results,
          },
        });
      } catch (eventError) {
        console.error("Could not record the refund anomaly event:", eventError);
      }

      // success: false so no caller reads this as clean, but `data` still carries the
      // refunds that really went out — that is what the operator has to reconcile against.
      return res.status(500).json({
        ...errorResponse(
          "refund_succeeded_pledge_state_write_failed",
          "The refund went through at Stripe, but this pledge's status could not be updated. The money has been returned. Reconcile this pledge by hand before refunding again."
        ),
        data: { refunds: results, pledge_state_updated: false },
      });
    }

    await insertPledgeEvent(await getDb(), {
      pledgeId: pledgeId.data,
      eventType: "refund_issued",
      description: "Refund issued by an admin.",
      actorType: "admin",
      actorId: gate.adminProfileId,
      payload: {
        reason: validation.data.reason,
      },
    });

    await refreshOrganizationTotals(await getDb(), pledge?.recipient_organization_id ? [pledge.recipient_organization_id] : undefined);

    return res.status(200).json(successResponse({ refunds: results, pledge_state_updated: true }));
  } catch (error) {
    console.error("Failed to refund pledge:", error);
    return res.status(403).json(errorResponse("refund_failed", "We could not refund that pledge."));
  }
}
