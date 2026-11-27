import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/lib/pledging/http";
import { unconfirmEpisodeForNomination } from "@/lib/pledging/service";

/**
 * WITHDRAW AN EPISODE CONFIRMATION.
 *
 * `revoked_at` is the ONE legal mutation on `nomination_episode_confirmations`: a trigger
 * raises `PLD04` for any other column and refuses to move `revoked_at` back to NULL, so a
 * withdrawal cannot be un-withdrawn and re-confirming inserts a new row. That is the shape the
 * communications content-freeze already uses, and it keeps "one live confirmation per
 * nomination" a trivial query.
 *
 * NOT GATED on either kill-switch, deliberately: this STOPS a charge from being authorized.
 * A pause that also blocked the withdrawal would leave an operator unable to correct a
 * confirmation while the system is paused, which is the one time they most need to.
 *
 * WHAT IT DOES NOT DO is walk the staged pledges back to `active`. The claim requires the
 * FACT, so withdrawing it stops every charge immediately and the marker is inert. The count
 * of pledges still carrying the marker is reported instead of silently rewritten, because
 * adding a `scheduled_for_charge -> active` writer would extend a transition fixpoint
 * computed without it, for no gain in safety.
 */

const UnconfirmEpisodeSchema = z.object({
  reason: z.string().trim().min(5, "A reason is required").max(500),
});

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

  const validation = UnconfirmEpisodeSchema.safeParse(req.body);
  if (!validation.success) {
    console.warn("Rejected an episode withdrawal:", {
      nominationKey,
      issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    });
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_unconfirm_episode_request",
          "Say why this confirmation is being withdrawn, in at least a few words."
        )
      );
  }

  try {
    const result = await unconfirmEpisodeForNomination(gate.serviceClient, {
      nominationKey,
      reason: validation.data.reason,
      adminProfileId: gate.adminProfileId,
    });

    // Nothing to withdraw is a deterministic answer, not a failure. Its own code, so the
    // admin UI can say "there was no confirmation" rather than "that did not work".
    if (!result.revokedConfirmationId) {
      return res
        .status(404)
        .json(
          errorResponse(
            "episode_not_confirmed",
            "This nomination has no confirmed episode, so there is nothing to withdraw."
          )
        );
    }

    return res.status(200).json(
      successResponse(
        {
          revoked_confirmation_id: result.revokedConfirmationId,
          still_staged_count: result.stillStagedCount,
          affected_pledge_count: result.affectedPledgeIds.length,
          restored_reminder_count: result.restoredReminderCount,
        },
        [
          "Confirmation withdrawn. Nothing can be charged for this nomination now.",
          result.stillStagedCount > 0
            ? `${result.stillStagedCount} pledge${result.stillStagedCount === 1 ? "" : "s"} still show as staged in the queue until the episode is confirmed again.`
            : null,
          result.restoredReminderCount > 0
            ? `${result.restoredReminderCount} scheduled backer email${result.restoredReminderCount === 1 ? "" : "s"} put back.`
            : null,
        ]
          .filter(Boolean)
          .join(" ")
      )
    );
  } catch (error) {
    console.error("Failed to withdraw an episode confirmation:", { nominationKey, error });
    return res
      .status(500)
      .json(
        errorResponse(
          "unconfirm_episode_failed",
          "We could not withdraw that confirmation. Nothing was charged."
        )
      );
  }
}
