import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { confirmEpisodeForNomination } from "@/services/pledges";
import { isAppError } from "@/lib/errors";
import { parseNominationKey } from "@/lib/pledging/server";
import {
  PLEDGE_CHARGING_DISABLED,
  PLEDGE_CHARGING_DISABLED_MESSAGE,
  PLEDGE_GATE_STATUS,
} from "@/lib/pledging/gating";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { recordPledgeCommunicationSafely, resolvePledgeRecipient } from "@/services/pledges/communications";
import { formatConsentMoney } from "@/lib/pledging/shared";
import { getBaseUrl } from "@/utils/url-helpers";
import { getDb } from "@/db/client";

/**
 * CONFIRM AN EPISODE (P4). Replaces `verify-release`, which wrote the confirmation ONTO every
 * pledge row and therefore had no place to record the fact itself.
 *
 * What changes for a caller: the route writes an attestation into
 * `nomination_episode_confirmations`, then derives the staging marker from it. The claim that
 * authorizes money requires THE FACT, never the marker, so a revocation racing this
 * confirmation is resolved by a row lock rather than by whichever write landed first.
 *
 * GATED ON CHARGING, matching what `verify-release` already did and for the same reason: this
 * route moves no money, but it stages the charge. Arming the trigger while charging is paused
 * would leave a queue that fires the moment somebody flips the other switch.
 */

const ConfirmEpisodeSchema = z.object({
  episode_url: z.string().url("Episode URL must be a valid URL"),
});

/** The engine refuses a second live confirmation with this code (`services/pledges/episodes.ts`). */
const isEpisodeConfirmationConflict = (error: unknown) => isAppError(error) && error.code === "episode_already_confirmed";

function isNominationKey(value: string) {
  return value.includes("::");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requirePledgeAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const nominationKey = req.query.nominationKey as string;
  if (!nominationKey || !isNominationKey(nominationKey)) {
    return res
      .status(400)
      .json(errorResponse("nomination_key_required", "We could not tell which nomination this is for."));
  }

  const validation = ConfirmEpisodeSchema.safeParse(req.body);
  if (!validation.success) {
    // The zod issue list stays in the log; `message` is written for whoever is reading.
    console.warn("Rejected an episode confirmation:", {
      nominationKey,
      issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    });
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_confirm_episode_request",
          "That episode link was not a valid URL. Check it and try again."
        )
      );
  }

  const supabase = gate.serviceClient;
  const db = await getDb();

  const { chargingEnabled } = await getPledgeGating(db);
  if (!chargingEnabled) {
    return res
      .status(PLEDGE_GATE_STATUS)
      .json(errorResponse(PLEDGE_CHARGING_DISABLED, PLEDGE_CHARGING_DISABLED_MESSAGE));
  }

  try {
    const result = await confirmEpisodeForNomination(db, {
      nominationKey,
      episodeUrl: validation.data.episode_url,
      adminProfileId: gate.adminProfileId,
    });

    /**
     * ══ THE CONFIRMATION AND THE STAGING ARE DONE. NOTHING BELOW MAY FAIL THIS REQUEST. ══
     *
     * The pre-charge notice is what §8.2 owes a backer before their card is touched, and
     * India's 24h pre-debit duty would be satisfied by the same row if that market ever
     * opens. It is an outbox row first and an email second (D10), so a delivery problem is
     * still a readable receipt.
     *
     * Its context is built INSIDE the per-pledge guard: a throw while building it (a pledge
     * with no beneficiary snapshot, say) must cost that one notice, not the whole loop and
     * certainly not the confirmation.
     */
    let noticesRecorded = 0;
    for (const pledgeId of result.pledgeIds) {
      try {
        const { data: pledgeRow } = await supabase
          .from("podcast_pledges")
          .select(
            /**
             * `customer_email` IS THE FALLBACK, and this is the path where its absence bites hardest
             * (I5). This notice tells a backer their card is about to be charged, so a pledge whose
             * backer profile carries no address silently got no warning at all — the money moved
             * first. `renew.ts`, `reactivate.ts` and `reaffirm.ts` all passed it; the two paths the
             * review called mandatory, this one and the closure notice, were the two that did not.
             */
            "backer_id, customer_email, total_amount_cents, earmark_cents, fee_cents, " +
              "recipient_organization_name_snapshot, podcast_name_snapshot, guest_name_snapshot"
          )
          .eq("id", pledgeId)
          .maybeSingle();

        if (!pledgeRow) continue;

        // Cast because supabase-js infers `GenericStringError` for a select string without
        // generated DB types. The shape is asserted by this route's test, not by inference.
        const pledge = pledgeRow as unknown as {
          backer_id: string | null;
          customer_email: string | null;
          total_amount_cents: number | null;
          earmark_cents: number | null;
          fee_cents: number | null;
          recipient_organization_name_snapshot: string | null;
          podcast_name_snapshot: string | null;
          guest_name_snapshot: string | null;
        };

        const recipient = await resolvePledgeRecipient(
          db,
          pledge.backer_id ?? null,
          pledge.customer_email
        );
        const outcome = await recordPledgeCommunicationSafely(db, {
          pledgeId,
          recipient,
          render: {
            kind: "pledge_pre_charge_notice",
            ctx: {
              recipientName: recipient.name,
              podcastName: pledge.podcast_name_snapshot ?? "the show",
              nomineeName: pledge.guest_name_snapshot ?? null,
              managePledgeUrl: `${getBaseUrl()}/pledges`,
              totalLabel: formatConsentMoney(pledge.total_amount_cents ?? 0),
              earmarkLabel: formatConsentMoney(pledge.earmark_cents ?? 0),
              feeLabel: formatConsentMoney(pledge.fee_cents ?? 0),
              beneficiaryName: pledge.recipient_organization_name_snapshot ?? "the chosen charity",
            },
          },
        });
        if (outcome !== "failed") noticesRecorded += 1;
      } catch (noticeError) {
        console.error("Episode confirmed but a pre-charge notice was not recorded:", {
          pledgeId,
          noticeError,
        });
      }
    }

    const { podcastId, nomineeProfileId } = parseNominationKey(nominationKey);

    return res.status(200).json(
      successResponse(
        {
          confirmation_id: result.confirmationId,
          podcast_id: podcastId,
          nominee_profile_id: nomineeProfileId,
          staged_count: result.stagedCount,
          // Kept for the admin UI, which reported `updated_count` from the old route.
          updated_count: result.pledgeIds.length,
          pre_charge_notices_recorded: noticesRecorded,
        },
        `Episode confirmed. ${result.pledgeIds.length} pledge${result.pledgeIds.length === 1 ? "" : "s"} staged for charge.`
      )
    );
  } catch (error) {
    // A repeat confirmation is an operator repeating themselves, not a failure, and it has
    // its own sentence: the partial unique index admits one LIVE confirmation per nomination.
    if (isEpisodeConfirmationConflict(error)) {
      return res
        .status(409)
        .json(
          errorResponse(
            "episode_already_confirmed",
            "This nomination already has a confirmed episode. Withdraw that confirmation first if it was wrong."
          )
        );
    }

    console.error("Failed to confirm an episode:", { nominationKey, error });
    return res
      .status(500)
      .json(
        errorResponse(
          "confirm_episode_failed",
          "We could not confirm that episode. Nothing was charged."
        )
      );
  }
}
