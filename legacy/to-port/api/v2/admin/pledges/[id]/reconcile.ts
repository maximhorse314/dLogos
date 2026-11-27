import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/lib/pledging/http";
import { reconcilePendingPledge } from "@/lib/pledging/service";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

/**
 * RECONCILE A PLEDGE STUCK AT `pending` (S8).
 *
 * The reconciler existed before this route and could only be reached one way: the BACKER
 * loading their own status page. A fan who closed the tab had a pledge whose row said nothing
 * had happened while their card was in fact saved, and no operator had any way to fix it.
 *
 * This is that missing caller. It reads the truth back off Stripe and applies exactly the
 * writes the missing webhook would have applied, including the arm-once guard, so it cannot
 * revive a settled pledge.
 *
 * NOT A CRON, deliberately and per the phase's scope: a sweeper that reconciles unattended is
 * a different risk profile and belongs with the observability work. What exists now is a
 * predicate that surfaces the rows (`pledge_stale_charge_reservations`, P3) and a route an
 * operator can point at one of them.
 *
 * NOT GATED on either kill-switch: reconciling RECORDS what Stripe already did. It captures
 * nothing, and a paused platform is exactly when a stuck row most needs correcting.
 */

const PledgeIdSchema = z.string().uuid("Pledge ID must be a valid UUID");

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const pledgeId = PledgeIdSchema.safeParse(req.query.id);
  if (!pledgeId.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_pledge_id", "We could not tell which pledge this is for."));
  }

  try {
    /**
     * NO BACKER FILTER: an admin is fixing somebody else's row, which is the whole point. The
     * gate above is what authorizes that, and the reconciler treats a null backer as "do not
     * filter" rather than "no owner".
     */
    const reconciled = await reconcilePendingPledge(gate.serviceClient, stripe, {
      pledgeId: pledgeId.data,
      backerProfileId: null,
    });

    if (!reconciled) {
      return res
        .status(404)
        .json(errorResponse("pledge_not_found", "We could not find that pledge."));
    }

    return res.status(200).json(
      successResponse(
        {
          pledge_id: pledgeId.data,
          status: reconciled.status,
          conditional_status: reconciled.conditional_status ?? "none",
        },
        // Says what it did, not what it hoped. A pledge Stripe never charged comes back
        // `pending`, and reporting that plainly is the useful answer.
        `Reconciled against Stripe. This pledge now reads ${reconciled.status} / ${reconciled.conditional_status ?? "none"}.`
      )
    );
  } catch (error) {
    console.error("Failed to reconcile a pledge:", { pledgeId: pledgeId.data, error });
    return res
      .status(500)
      .json(
        errorResponse(
          "pledge_reconcile_failed",
          "We could not reconcile that pledge against Stripe. Nothing was changed."
        )
      );
  }
}
