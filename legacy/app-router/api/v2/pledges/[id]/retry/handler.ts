import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { mapPledgeRowToContract, PLEDGE_CONSENT_VERSION } from "@/lib/pledging/server";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import {
  claimPledgeForCharge,
  fetchLatestFailedChargeAt,
  isPledgeClaimRefusedError,
  restoreDeclinedPledgeForRetry,
} from "@/lib/pledging/service";
import {
  ChargeOutcomeUnknownError,
  isChargeOutcomeUnknownError,
  isDefinitiveStripeDecline,
  markChargeAttemptFailed,
  recordChargeAttemptIntent,
} from "@/lib/pledging/attempts";
import {
  PLEDGE_CHARGING_DISABLED,
  PLEDGE_CHARGING_DISABLED_MESSAGE,
  PLEDGE_GATE_STATUS,
} from "@/lib/pledging/gating";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";
import { computeCureDeadline } from "@/lib/pledging/renewal";
import { PLEDGE_DECLINE_GRACE_DAYS } from "@/lib/pledging/copy";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

/**
 * RETRY A DECLINED CONDITIONAL CHARGE, through the same claim the batch charge uses.
 *
 * WHAT THIS REPLACES. The old route derived its idempotency key as
 * `conditional_retry_${pledgeId}_${nextAttempt}` from a counter it incremented itself, which is
 * the exact anti-pattern P0 removed from `chargeLaterPledge`: a key derived from mutable state
 * is not an idempotency key. Two overlapping retries computed the SAME key while a crash
 * between the increment and the Stripe call burnt a key nobody could reuse, so the next attempt
 * got a fresh one and Stripe's idempotency protected nothing. It also bypassed
 * `podcast_pledge_charge_attempts` entirely, so nothing recorded that an attempt existed, and
 * it checked its preconditions in memory with no row lock.
 *
 * Now: the claim reserves the attempt, transitions the pair to `charging`, and returns what
 * Stripe needs, all in one transaction. The exposure was always smaller here than in the batch
 * path (this leg is ON-SESSION: the client confirms the intent, so a duplicate needs a human to
 * confirm it twice) but the shape was the same, and one claim for both legs means one set of
 * guards to keep true.
 *
 * STILL GATED ON CHARGING. A retry creates a confirmable PaymentIntent against a saved card,
 * which is money moving; the claim refuses on the same switch a second time.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<PreparedPledgeIntent | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: true,
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("method_not_allowed", "That request is not supported here."));
  }

  const pledgeId = req.query.id as string;
  if (!pledgeId) {
    return res.status(400).json(errorResponse("pledge_id_required", "We could not tell which pledge this is for."));
  }

  try {
    const profileId = await getAuthenticatedProfileId(req);
    const supabase = createBackendServiceRoleClient();

    const { chargingEnabled } = await getPledgeGating(supabase);
    if (!chargingEnabled) {
      return res
        .status(PLEDGE_GATE_STATUS)
        .json(errorResponse(PLEDGE_CHARGING_DISABLED, PLEDGE_CHARGING_DISABLED_MESSAGE));
    }

    // OWNERSHIP FIRST, and it is this route's own job. The claim is service-role and
    // authorizes the CHARGE, not the caller; without this read a signed-in fan could retry a
    // stranger's pledge and be handed a client secret for it.
    const { data, error } = await supabase
      .from("podcast_pledges")
      .select("*")
      .eq("id", pledgeId)
      .eq("backer_id", profileId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return res.status(404).json(errorResponse("pledge_not_found", "We could not find that pledge."));
    }

    const pledge = mapPledgeRowToContract(data);

    /**
     * DECLINE RECOVERY (§8.2, C2). A retry is by definition an attempt on a pledge whose charge
     * FAILED, and the claim's guard 3 admits only `(confirmed, active | scheduled_for_charge)`.
     * Without this the route could never succeed: it would read a `(confirmed, failed)` row, claim,
     * and be refused `pledge_state_not_chargeable` every single time. The grace period, the
     * update-card route and the decline email all led here and stopped.
     *
     * The restore is guarded on the grace window, the row's own expiry and the episode fact, and
     * re-asserts the pair in its own WHERE. It GRANTS nothing: the claim still runs afterwards and
     * still refuses a pledge whose consent moved, whose window closed, or whose budget is spent.
     *
     * `declinedAt` comes from the failed charge's own transaction row rather than the pledge's
     * `updated_at`, because any later write to the pledge would otherwise extend the grace window
     * silently.
     */
    if (pledge.conditional_status === "failed") {
      const declinedAt = await fetchLatestFailedChargeAt(supabase, pledge.id);
      /**
       * ONE IMPLEMENTATION OF THE CURE DEADLINE (Imp-1). The same call the decline email makes, so
       * the date enforced here and the date the fan was told are the same by construction. Computed
       * HERE rather than inside the service function because `renewal.ts` imports that module and
       * importing back is a cycle; a page has no such problem.
       */
      const { deadline } = computeCureDeadline({
        declinedAt: declinedAt ?? data.updated_at ?? new Date().toISOString(),
        // A row with no expiry cannot bound the grace window, so the grace end stands alone: passing
        // it as the expiry makes `computeCureDeadline` return it unchanged.
        expiresAt:
          data.expires_at ??
          new Date(
            new Date(declinedAt ?? data.updated_at ?? Date.now()).getTime() +
              PLEDGE_DECLINE_GRACE_DAYS * 24 * 60 * 60 * 1000
          ).toISOString(),
      });

      const recovery = await restoreDeclinedPledgeForRetry(supabase, data, declinedAt, deadline);

      if (!recovery.restored && recovery.reason === "grace_window_closed") {
        return res.status(409).json(
          errorResponse(
            "pledge_grace_window_closed",
            "The window to fix the card on this pledge has closed, so it can no longer be charged. Nothing was charged."
          )
        );
      }

      if (!recovery.restored && recovery.reason === "episode_not_confirmed") {
        return res.status(409).json(
          errorResponse(
            "episode_not_confirmed",
            "The episode for this nomination is not confirmed, so there is nothing to charge yet. Nothing was charged."
          )
        );
      }
    }

    /**
     * The attempt key is CLIENT-INDEPENDENT and minted per request, then reserved by the claim
     * before Stripe is called. It is a fresh UUID rather than anything derived from the row,
     * because what stops a second charge is the pledge-level mutex the claim takes, not the
     * shape of the key.
     */
    const attemptKey = randomUUID();

    let claim;
    try {
      claim = await claimPledgeForCharge(supabase, {
        pledgeId: pledge.id,
        attemptKey,
        consentId: pledge.current_consent_id ?? null,
        consentTextVersion: PLEDGE_CONSENT_VERSION,
      });
    } catch (claimError) {
      /**
       * Each refusal carries its own sentence, and every one of them is true BEFORE Stripe is
       * called, so all of them may say nothing was charged. 409 rather than 400: the request
       * was well-formed and the pledge's state is what refused it.
       */
      if (isPledgeClaimRefusedError(claimError)) {
        return res
          .status(claimError.refusalCode === "pledge_not_found" ? 404 : 409)
          .json(errorResponse(claimError.refusalCode, claimError.userMessage));
      }
      throw claimError;
    }

    let paymentIntent: Stripe.PaymentIntent;
    try {
      paymentIntent = await stripe.paymentIntents.create(
        {
          amount: claim.sendLaterAmountCents,
          currency: claim.currency,
          customer: claim.stripeCustomerId,
          payment_method: claim.stripePaymentMethodId,
          metadata: {
            type: "podcast_pledge",
            flow_phase: "conditional_charge_retry",
            pledge_id: pledge.id,
            attempt_count: String(claim.attemptNumber),
            attempt_key: attemptKey,
          },
          payment_method_types: ["card"],
          setup_future_usage: "off_session",
        },
        { idempotencyKey: attemptKey }
      );
    } catch (createError) {
      /**
       * THE SPLIT IS THE POINT, and the first version of this branch settled the reservation
       * unconditionally while its own comment described doing the opposite.
       *
       * Only a definitive decline proves no money moved. A timeout or a 5xx leaves the outcome
       * OPEN: Stripe may have created and confirmed the intent. Marking the reservation `failed`
       * there asserts a fact nobody has, and it also hides the row from
       * `pledge_stale_charge_reservations()`, whose whole predicate is `status = 'reserved' AND
       * stripe_intent_id IS NULL` — so the one surface that lists charges needing a human would
       * never show it, and the 409 below would be dead code.
       *
       * The pledge stays `charging` on both branches, because the claim put it there. That is what
       * stops any later run selecting it.
       */
      if (isDefinitiveStripeDecline(createError)) {
        await markChargeAttemptFailed(supabase, attemptKey);
        throw createError;
      }

      throw new ChargeOutcomeUnknownError({
        attemptKey,
        reason: "transport",
        cause: createError,
      });
    }

    // Binds the intent to its reservation. Never throws by contract: the intent exists at
    // Stripe by now, and losing the caller's reference to it would be worse than a degraded
    // idempotency record.
    await recordChargeAttemptIntent(supabase, attemptKey, paymentIntent.id);

    /**
     * The retry's intent id is recorded on the pledge for the timeline. The row's own state is
     * NOT written here: the claim already moved it to `charging`, and the outcome
     * (`charged` or `failed`) is the webhook's to write when Stripe answers. That is a change
     * from the old route, which cleared `latest_error_message` optimistically before the
     * charge had happened.
     */
    const { error: retryUpdateError } = await supabase
      .from("podcast_pledges")
      .update({
        conditional_payment_intent_id: paymentIntent.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", pledge.id);

    if (retryUpdateError) {
      console.error("Retry intent created but the pledge-state write failed:", {
        pledgeId: pledge.id,
        paymentIntentId: paymentIntent.id,
        attemptKey,
        error: retryUpdateError,
      });

      // No client secret is returned: confirming it would charge a card against a pledge whose
      // row has no record of the attempt. The attempt row DOES have one, which is what an
      // operator reconciles from.
      return res.status(500).json(
        errorResponse(
          "retry_intent_created_pledge_state_write_failed",
          "We prepared the retry but could not record it against your pledge. Nothing has been charged. Please contact support before trying again."
        )
      );
    }

    return res.status(200).json(
      successResponse(
        {
          client_secret: paymentIntent.client_secret!,
          pledge_id: pledge.id,
          intent_type: "payment",
        },
        "Confirm the payment to complete your pledge."
      )
    );
  } catch (error) {
    // An unknown charge outcome is its own answer: a human reconciles against Stripe, and the
    // backer must not be invited to retry something that may already have gone through.
    if (isChargeOutcomeUnknownError(error)) {
      console.error("Pledge retry outcome unknown:", { pledgeId, attemptKey: error.attemptKey });
      return res.status(409).json(
        errorResponse(
          "charge_outcome_unknown",
          "We could not confirm whether that charge went through. Do not try again yet. We are checking it and will email you."
        )
      );
    }

    console.error("Failed to prepare pledge retry:", error);
    return res
      .status(500)
      .json(errorResponse("pledge_retry_failed", "We could not retry that pledge. Please try again."));
  }
}
