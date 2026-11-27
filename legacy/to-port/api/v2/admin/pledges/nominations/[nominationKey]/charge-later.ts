import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { chargeLaterPledge, fetchReleaseQueue } from "@/services/pledges";
import { finalizePledgeStatus } from "@/services/pledges/pledgeState";
import { insertPledgeEvent } from "@/services/pledges/events";
import { ERRORS, isAppError } from "@/lib/errors";
import { mapPledgeRowToContract } from "@/lib/pledging/server";
import { isChargeOutcomeUnknownError } from "@/services/pledges/attempts";
import {
  PLEDGE_CHARGING_DISABLED,
  PLEDGE_CHARGING_DISABLED_MESSAGE,
  PLEDGE_GATE_STATUS,
} from "@/lib/pledging/gating";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";
import { getDb } from "@/db/client";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

// The engine (`services/pledges/charging.ts`) refuses with an `AppError`: `pledge_charging_disabled`
// for the switch, the claim ladder's code for a guard that said no (Stripe never called).
const isChargingDisabledError = (error: unknown) => isAppError(error) && error.code === "pledge_charging_disabled";
const isPledgeClaimRefusedError = isAppError;

function isNominationKey(value: string) {
  return value.includes("::");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const nominationKey = req.query.nominationKey as string;
  if (!nominationKey || !isNominationKey(nominationKey)) {
    return res.status(400).json(errorResponse("nomination_key_required", "We could not tell which nomination this is for."));
  }

  try {
    const supabase = gate.serviceClient;
    const db = await getDb();

    // Checked here so a paused system answers once, plainly, instead of walking the
    // queue and reporting a per-pledge failure for every row. `chargeLaterPledge`
    // enforces the same switch itself, so this is the readable half of a pair.
    const { chargingEnabled } = await getPledgeGating(db);
    if (!chargingEnabled) {
      return res
        .status(PLEDGE_GATE_STATUS)
        .json(errorResponse(PLEDGE_CHARGING_DISABLED, PLEDGE_CHARGING_DISABLED_MESSAGE));
    }

    const queue = await fetchReleaseQueue(db);
    const queueItem = queue.find((item) => item.nomination_key === nominationKey);

    if (!queueItem) {
      return res.status(404).json(errorResponse("release_queue_item_not_found", "That nomination is not in the release queue."));
    }

    const { data: rawPledges, error } = await supabase
      .from("podcast_pledges")
      .select("*")
      .in("id", queueItem.pledge_ids);

    if (error) {
      throw error;
    }

    const eligible = (rawPledges ?? []).filter((pledge) => pledge.conditional_status === "scheduled_for_charge");
    const results: Array<{
      pledge_id: string;
      outcome: "charged" | "declined" | "unknown" | "skipped" | "refused";
      payment_intent_id?: string;
      success: boolean;
      error?: string;
      message?: string;
    }> = [];
    let gateClosedMidRun = false;

    for (const rawPledge of eligible) {
      if (gateClosedMidRun) {
        // The switch went off part-way through. Everything after it is reported as
        // skipped rather than attempted, and nothing is written to those pledges.
        results.push({
          pledge_id: rawPledge.id,
          outcome: "skipped",
          success: false,
          error: PLEDGE_CHARGING_DISABLED,
          message: PLEDGE_CHARGING_DISABLED_MESSAGE,
        });
        continue;
      }

      try {
        const pledge = mapPledgeRowToContract(rawPledge);

        await insertPledgeEvent(db, {
          pledgeId: rawPledge.id,
          eventType: "later_charge_attempted",
          description: "Attempting later charge after release verification.",
          actorType: "admin",
          actorId: gate.adminProfileId,
        });

        /**
         * A FRESH KEY PER ROW PER RUN IS NO LONGER THE PROTECTION, and that is this phase's
         * point. It protects the Stripe call for the length of THIS run, and it never
         * protected the pledge: the unknown-outcome branch below deliberately left the row
         * selectable, so the next run minted a new key and charged the card a second time.
         *
         * `claim_pledge_for_charge` is the protection. It moves the row to `charging` before
         * Stripe is called, under a row lock, so a later run cannot select it at all.
         */
        const paymentIntent = await chargeLaterPledge(db, stripe, pledge, randomUUID());
        results.push({
          pledge_id: rawPledge.id,
          outcome: "charged",
          payment_intent_id: paymentIntent.id,
          success: true,
        });
      } catch (chargeError) {
        // A gate refusal is not a failed charge. Marking the pledge `failed` because
        // an admin flipped the switch would tell a backer their card was declined.
        // The run stops here but the results already accumulated are still returned:
        // a bare 503 would discard the record of pledges that DID just get charged.
        if (isChargingDisabledError(chargeError)) {
          gateClosedMidRun = true;
          results.push({
            pledge_id: rawPledge.id,
            outcome: "skipped",
            success: false,
            error: PLEDGE_CHARGING_DISABLED,
            message: PLEDGE_CHARGING_DISABLED_MESSAGE,
          });
          continue;
        }

        /**
         * A CLAIM REFUSAL IS NOT A DECLINE. Nothing reached Stripe, so no failure is written
         * against the pledge. Recording "declined" here would tell a backer their card was
         * refused when the truth is that a guard said no, and each of the fourteen guards
         * carries its own sentence precisely so this branch can be specific about which.
         */
        if (isPledgeClaimRefusedError(chargeError)) {
          await insertPledgeEvent(db, {
            pledgeId: rawPledge.id,
            eventType: "later_charge_attempted",
            description: `Charge not attempted: ${chargeError.code}.`,
            actorType: "admin",
            actorId: gate.adminProfileId,
            payload: { refused: true, refusal_code: chargeError.code },
          });
          results.push({
            pledge_id: rawPledge.id,
            outcome: "refused",
            success: false,
            error: chargeError.code,
            message: chargeError.userMessage ?? ERRORS[chargeError.code].message,
          });
          continue;
        }

        // Outcome unknown: Stripe may have taken the money. Recording this as a
        // decline would be a guess in the direction that reads as "nothing happened", and
        // the operator would then retry a charge that may already have succeeded. So the row
        // is left where the claim put it, `charging`, which no later run can select, and
        // `pledge_stale_charge_reservations()` surfaces it with `human_only = true`.
        if (isChargeOutcomeUnknownError(chargeError)) {
          await insertPledgeEvent(db, {
            pledgeId: rawPledge.id,
            eventType: "later_charge_attempted",
            description:
              "Charge outcome unknown. Reconcile this pledge against Stripe before retrying.",
            actorType: "admin",
            actorId: gate.adminProfileId,
            payload: { attempt_key: chargeError.attemptKey, reason: chargeError.reason },
          });
          results.push({
            pledge_id: rawPledge.id,
            outcome: "unknown",
            success: false,
            error: "charge_outcome_unknown",
            message:
              "We could not confirm whether this charge went through. Check this pledge against Stripe before charging it again.",
          });
          continue;
        }

        await finalizePledgeStatus(db, rawPledge.id, {
          status: rawPledge.status,
          conditionalStatus: "failed",
          latestErrorMessage: chargeError instanceof Error ? chargeError.message : "Charge failed",
        });
        await insertPledgeEvent(db, {
          pledgeId: rawPledge.id,
          eventType: "later_charge_failed",
          description: chargeError instanceof Error ? chargeError.message : "Charge failed",
        });
        results.push({
          pledge_id: rawPledge.id,
          outcome: "declined",
          success: false,
          error: "charge_failed",
          message: "The charge failed. See the pledge history for the reason.",
        });
      }
    }

    return res.status(200).json(
      successResponse({
        results,
        charging_paused_mid_run: gateClosedMidRun,
      })
    );
  } catch (error) {
    console.error("Failed to charge later pledges:", error);
    return res.status(403).json(errorResponse("charge_later_failed", "We could not charge those pledges."));
  }
}
