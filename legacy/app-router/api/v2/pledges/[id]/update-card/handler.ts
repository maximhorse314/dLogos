import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getAuthenticatedProfileId } from "@/lib/pledging/http";
import { mapPledgeRowToContract } from "@/lib/pledging/server";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { reserveChargeAttempt } from "@/lib/pledging/attempts";
import {
  PLEDGE_SAVING_DISABLED,
  PLEDGE_SAVING_DISABLED_MESSAGE,
  PLEDGE_GATE_STATUS,
} from "@/lib/pledging/gating";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

/**
 * REPLACE THE CARD BEHIND A PLEDGE. A fresh SetupIntent on the same pledge, terms unchanged.
 *
 * TWO SITUATIONS REACH THIS ROUTE and it must not conflate them:
 *
 *  1. DECLINE RECOVERY (§8.2). The conditional charge failed and the backer has a grace period
 *     to cure it. A new card is the cure.
 *  2. A CARD-BRAND CHANGE (R3). `payment_method.automatically_updated` reported a new brand,
 *     which voids the cardholder agreement for merchant-initiated transactions.
 *
 * NO NEW CONSENT IS WRITTEN, and that is the deliberate line. The hashed consent names
 * amounts, an earmark, a charity and a deadline; it does not name a card. So swapping the
 * instrument leaves every clause the backer agreed to intact, and writing a new consent row
 * would imply the terms changed when they did not.
 *
 * WHAT THAT DOES NOT SETTLE, stated because it is a live counsel question rather than an
 * oversight: whether a new payment method under the SAME hashed consent is sufficient after a
 * brand change, or whether the fan must re-affirm. P4 ships the strict default, and it now ships it
 * across the WHOLE flow rather than only in this route: `reaffirmation_required_at` is cleared by
 * `reaffirm.ts` and by nothing else. The webhook that consumes this route's SetupIntent used to
 * clear it on arrival, which made the sentence below true of this route and false of the flow it
 * starts — a fan replaced a card and the pledge became chargeable with no new consent row.
 *
 * GATED ON SAVING, not charging: this stores an instrument and captures nothing. It is
 * available while charging is paused, which is exactly when a fan should still be able to fix
 * their card.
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

    const { savingEnabled } = await getPledgeGating(supabase);
    if (!savingEnabled) {
      return res
        .status(PLEDGE_GATE_STATUS)
        .json(errorResponse(PLEDGE_SAVING_DISABLED, PLEDGE_SAVING_DISABLED_MESSAGE));
    }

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

    // `can_update_card` is derived from the row in one place, so this route and whatever
    // renders the button agree by construction rather than by two copies of a rule.
    if (!pledge.allowed_actions?.can_update_card) {
      return res.status(409).json(
        errorResponse(
          "pledge_card_not_replaceable",
          "This pledge is not in a state where its card can be replaced. Nothing was charged."
        )
      );
    }

    if (!data.stripe_customer_id) {
      return res
        .status(409)
        .json(
          errorResponse(
            "pledge_missing_customer",
            "This pledge has no payment record to attach a card to. Contact team@dlogos.xyz and we will sort it out."
          )
        );
    }

    /**
     * Reserved with purpose `setup`, which is REPLAY-SAFE by design: a SetupIntent moves no
     * money, so the worst case of a replay under the same key is a duplicate card-setup
     * object. `conditional_charge` is the purpose that refuses a replay, because there the
     * worst case is a second charge.
     */
    const attemptKey = randomUUID();
    await reserveChargeAttempt(supabase, {
      pledgeId: pledge.id,
      purpose: "setup",
      attemptKey,
    });

    const setupIntent = await stripe.setupIntents.create(
      {
        customer: data.stripe_customer_id,
        usage: "off_session",
        payment_method_types: ["card"],
        metadata: {
          type: "podcast_pledge",
          // NOT `flow_phase: "setup"`. The arming handler keys on that phase and refuses
          // anything that is not an unarmed (pending, none) draft; this pledge is already
          // confirmed, so a replacement card must not look like an arming event to it.
          flow_phase: "card_replacement",
          pledge_id: pledge.id,
          attempt_key: attemptKey,
        },
      },
      { idempotencyKey: attemptKey }
    );

    return res.status(200).json(
      successResponse(
        {
          client_secret: setupIntent.client_secret!,
          pledge_id: pledge.id,
          intent_type: "setup",
          /**
           * P5-R7. The contract reports `expires_at` as `string | null` now, and
           * `PreparedPledgeIntent.expires_at` is optional, so an unassigned window is reported as
           * absent rather than coerced into a date. The card-replacement screen renders the row's
           * deadline when there is one and states that there is not one when there is not.
           */
          expires_at: pledge.expires_at ?? undefined,
        },
        "Add the new card to finish. Your pledge terms do not change and nothing is charged now."
      )
    );
  } catch (error) {
    console.error("Failed to prepare a card replacement:", { pledgeId, error });
    return res
      .status(500)
      .json(
        errorResponse(
          "pledge_card_update_failed",
          "We could not start that card update. Nothing was charged. Please try again."
        )
      );
  }
}
