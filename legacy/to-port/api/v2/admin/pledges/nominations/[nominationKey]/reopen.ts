import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { parseNominationKey } from "@/lib/pledging/server";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { getDb } from "@/db/client";

/**
 * RE-OPEN PLEDGING FOR A NOMINATION — the inverse of close.ts, and the last step of the
 * only beneficiary-correction path production has.
 *
 * ## What this exists for
 *
 * An admin files the wrong charity on a nomination, fans pledge, and the D9 freeze
 * (20260812100202, rewritten in 20260817120000) refuses to move the assignment — correctly,
 * because a standing consent names that charity by legal name and EIN. The ruled recovery is:
 *
 *   admin-close (revoke every pledge, email every backer the reason)
 *     -> the freeze lifts, because every pledge is now canceled and none was ever charged
 *     -> assign the right beneficiary
 *     -> RE-OPEN, here, so pledging can resume.
 *
 * Without this route the third step had no counterpart: the closure fact refuses new drafts
 * prospectively and forever, so a corrected nomination stayed shut with no way back that was
 * not a hand-written UPDATE.
 *
 * ## What it changes, and what it deliberately does not
 *
 * IT ENDS THE CLOSURE FACT AND NOTHING ELSE. `nomination_pledge_closures` allows exactly one
 * mutation — stamping `reopened_at` — and refuses DELETE outright, so re-opening is a
 * retraction written onto the same row rather than the removal of a compliance-adjacent
 * record. `nomination_pledging_closed` stops matching it, and
 * `createOrUpdatePendingPledgeDraft`'s chokepoint starts accepting drafts again.
 *
 * REVOKED PLEDGES STAY REVOKED. Every one of them was canceled under a reason its backer was
 * emailed; un-revoking them would re-arm a saved card against a consent the fan was told was
 * over, and (after a re-assignment) would point it at a charity they never agreed to. Fans
 * pledge again if they want to, which is a fresh consent naming the new organization — which
 * is the whole point.
 *
 * ## Gating
 *
 * NOT gated on either kill switch, for close.ts's reason: this moves no money. Note that
 * re-opened pledging still needs `pledge_saving_enabled` to actually accept a pledge, so the
 * response reports that switch rather than letting an operator conclude from a successful
 * re-open that fans can pledge.
 *
 * ## The show-wide case
 *
 * A closure with a NULL nominee closes the WHOLE SHOW, and `nomination_pledging_closed`
 * inherits it down to every nomination. Re-opening one nomination cannot lift it, and
 * pretending otherwise would answer "re-opened" to an operator whose fans still cannot pledge.
 * So this route re-opens the closure for the EXACT pairing it was given, and when only a
 * show-wide closure covers the nomination it refuses and says which key to re-open instead.
 */

const ReopenSchema = z.object({
  /**
   * Optional, unlike close's. A closure reason travels into every revoked pledge's event and
   * into a mandatory email, so it cannot be blank; a reopen reason is read by whoever audits
   * the closure row later and nothing else, so requiring one would only produce filler.
   */
  reason: z.string().trim().min(1).max(500).optional().nullable(),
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

  const validation = ReopenSchema.safeParse(req.body ?? {});
  if (!validation.success) {
    console.warn("Rejected a pledging re-open:", {
      nominationKey,
      issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    });
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_reopen_request",
          "That re-open was not valid. A reason is optional, but it cannot be longer than 500 characters."
        )
      );
  }

  const supabase = gate.serviceClient;
  const reason = validation.data.reason?.trim() || null;
  const { podcastId, nomineeProfileId } = parseNominationKey(nominationKey);

  try {
    /**
     * Every ACTIVE closure on the podcast, read in one go rather than as a filtered lookup for
     * this pairing: the show-wide row is the case that has to be reported differently, and a
     * query narrowed to the nomination could not see it.
     */
    const { data: closureRows, error: readError } = await supabase
      .from("nomination_pledge_closures")
      .select("id, nominee_profile_id, reason, closed_at")
      .eq("podcast_id", podcastId)
      .is("reopened_at", null);

    if (readError) throw readError;

    const closures = (closureRows ?? []) as Array<{
      id: string;
      nominee_profile_id: string | null;
      reason: string;
      closed_at: string;
    }>;

    const exact = closures.find(
      (row) => (row.nominee_profile_id ?? null) === nomineeProfileId
    );
    const showWide = closures.find((row) => row.nominee_profile_id === null);

    if (!exact) {
      if (showWide && nomineeProfileId !== null) {
        return res.status(409).json(
          errorResponse(
            "pledging_closed_show_wide",
            "This nomination is covered by a closure on the whole show, so re-opening it alone would change nothing. Re-open the show-wide closure instead."
          )
        );
      }

      /**
       * IDEMPOTENT, and it answers 200. Re-opening an already-open nomination is the state
       * the operator wanted; reporting it as an error would send them looking for a closure
       * that is not there. This mirrors close.ts absorbing its own 23505 as "already closed".
       */
      return res.status(200).json(
        successResponse(
          { nomination_key: nominationKey, closure: "already_open", closure_id: null },
          "Pledging was already open for this nomination."
        )
      );
    }

    const { error: updateError } = await supabase
      .from("nomination_pledge_closures")
      .update({
        reopened_at: new Date().toISOString(),
        // Attribution mirrors close's `closed_by`. Nullable, and null when the profile id
        // could not be re-derived: the gate has already established WHO this is by email.
        reopened_by: gate.adminProfileId,
        reopen_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", exact.id)
      // The row was active when it was read; if another admin re-opened it in between, this
      // matches nothing rather than fighting the immutability trigger for the reopening.
      .is("reopened_at", null);

    if (updateError) {
      // PLD04 is the fact table's "an attestation cannot be rewritten, only retracted", which
      // here means the row already carries a reopening. Reported as the benign race it is.
      if ((updateError as { code?: string }).code === "PLD04") {
        return res.status(200).json(
          successResponse(
            { nomination_key: nominationKey, closure: "already_open", closure_id: exact.id },
            "Pledging was already re-opened for this nomination."
          )
        );
      }
      throw updateError;
    }

    /**
     * Reported, not enforced. Re-opening removes the per-nomination refusal; the global saving
     * switch is a separate answer, and an operator who reads "re-opened" while pledging is
     * paused platform-wide would otherwise wait for pledges that cannot arrive.
     */
    const gating = await getPledgeGating(await getDb());

    const message = [
      "Pledging is re-opened for this nomination.",
      "The pledges revoked when it closed stay revoked — backers pledge again if they want to.",
      gating.savingEnabled
        ? null
        : "Note that pledge saving is switched off platform-wide, so no pledge can land until that is turned back on in Settings.",
    ]
      .filter(Boolean)
      .join(" ");

    return res.status(200).json(
      successResponse(
        {
          nomination_key: nominationKey,
          closure: "reopened",
          closure_id: exact.id,
          closed_at: exact.closed_at,
          closure_reason: exact.reason,
          reopened_by: gate.adminProfileId,
          reopen_reason: reason,
          pledge_saving_enabled: gating.savingEnabled,
        },
        message
      )
    );
  } catch (error) {
    console.error("Failed to re-open pledging for a nomination:", { nominationKey, error });
    return res
      .status(500)
      .json(
        errorResponse(
          "reopen_pledging_failed",
          "We could not re-open pledging for that nomination. Check its closure before retrying."
        )
      );
  }
}
