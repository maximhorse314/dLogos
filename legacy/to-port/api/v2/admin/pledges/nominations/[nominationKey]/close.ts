import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requirePledgeAdmin } from "@/admin-legacy/lib/pledging/http";
import { revokePledgeRow, type RevokePledgeRowResult } from "@/services/pledges";
import { insertPledgeEvent } from "@/services/pledges/events";
import { parseNominationKey } from "@/lib/pledging/server";
import { LIVE_PLEDGE_CONDITIONAL_STATUSES } from "@/lib/pledging/beneficiaryFreeze";
import {
  cancelPendingPledgeReminders,
  recordPledgeCommunicationSafely,
  resolvePledgeRecipient,
} from "@/services/pledges/communications";
import { notifyPledgingClosed, resolveRecipientAuthId } from "@/services/pledges/notifications";
import { formatConsentMoney } from "@/lib/pledging/shared";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import { getBaseUrl } from "@/utils/url-helpers";
import { getDb } from "@/db/client";

/**
 * CLOSE PLEDGING FOR A NOMINATION (D9, R1). Admin-close is REVOKE-ALL.
 *
 * Every open pledge goes to `(canceled, canceled)` through the SAME RPC a fan's own
 * revocation uses, with `actor_type = 'admin'` and the closure reason carried into each
 * pledge's event. The alternative reading (freeze: leave the pledges counting publicly and
 * let them lapse at their own `expires_at`) was rejected because it leaves a saved card
 * attached to an administratively abandoned nomination for up to 90 days and forces the
 * mandatory email to describe a pot that is neither live nor closed.
 *
 * THE EMAIL IS MANDATORY (D9) AND IT REPLACES THE ORDINARY REVOCATION RECEIPT.
 * `pledge_pledging_closed` says both things in one document: pledging is closed AND your
 * pledge is revoked. Two emails about one event reads as a mistake, and either alone leaves a
 * question open. So this route does NOT call the revocation receipt, and the suppression is
 * the point rather than an omission.
 *
 * NOT GATED on either kill-switch: closing stops money, it does not move it.
 *
 * PARTIAL FAILURE IS REPORTED PER PLEDGE, not as a single 500. A run that revoked nine of ten
 * pledges has done nine real things, and collapsing that into one failure would invite an
 * operator to re-run it while telling them nothing about which nine.
 *
 * CLOSING IS PROSPECTIVE AS WELL AS RETROSPECTIVE (R1, I1). The FACT is written to
 * `nomination_pledge_closures` BEFORE the sweep, and `createOrUpdatePendingPledgeDraft` refuses
 * against it, so a new pledge cannot land on this pairing while the closure is active. Fact first is
 * deliberate: the reverse order leaves a window in which a fan mints a pledge the sweep has already
 * walked past, and that pledge would survive a "successful" close.
 *
 * The previous version of this paragraph said no column existed and pointed at a tech-debt entry
 * that was never written. Both halves are now false, which is why it is gone rather than reworded.
 *
 * A CLOSE ON A NOMINATION WITH NO OPEN PLEDGES IS NO LONGER A NO-OP. It writes the closure row and
 * answers honestly, which is the case where the record matters most: nothing to revoke, everything
 * to prevent.
 */

const CloseSchema = z.object({
  reason: z.string().trim().min(5, "A reason is required").max(500),
});

type PledgeRevocationRefusalCode = NonNullable<RevokePledgeRowResult["refusalCode"]>;

function isNominationKey(value: string) {
  return value.includes("::");
}

/**
 * The states a pledge can be closed OUT of.
 *
 * `charging` IS ONE OF THEM (I2). It is admitted by the pair CHECK and it is by definition not
 * settled — it is the mutex a pledge sits in between the claim and Stripe answering. Excluding it
 * meant a pledge already charging when close ran was not selected at all: not revoked, no
 * `revocation_requested_at` stamped, no closure event, no email, no notification, and ABSENT FROM
 * `results`, so the operator was told nothing about it. It then charged.
 *
 * Including it hands the case to `revoke_pledge`'s own `charge_in_flight` branch, which is what that
 * branch was built for: it stamps the request, refuses the terminal transition while money may be
 * moving, and the charge-outcome handler resolves it. Before this, that branch was reachable only
 * through a race between this route's SELECT and its own `revokePledge` call a few lines later.
 *
 * THE LIST ITSELF NOW LIVES IN `lib/pledging/beneficiaryFreeze.ts`, beside the beneficiary
 * freeze's own definition of a LIVE pledge — because they are the same set. A pledge that
 * close does not revoke is a pledge that keeps the nomination's beneficiary frozen
 * (`public.pledge_freezes_beneficiary`, 20260817120000), so a close that missed one would
 * report success and leave the admin unable to re-assign the charity, which is the dead end
 * this whole recovery path exists to remove. `beneficiaryFreezeAgreement.test.ts` parses the
 * migration and fails if the two memberships drift.
 */
const OPEN_CONDITIONAL_STATUSES: string[] = [...LIVE_PLEDGE_CONDITIONAL_STATUSES];

interface CloseResult {
  pledge_id: string;
  outcome: "revoked" | "revocation_requested" | "refused";
  refusal_code?: PledgeRevocationRefusalCode | null;
  /**
   * `suppressed` is a deliberate withholding, not a failure: the closure notice claims the pledge
   * is revoked and nothing was charged, and neither is established until an in-flight charge
   * resolves. The charge-outcome handler sends the right document then.
   */
  email: "recorded" | "not_recorded" | "not_attempted" | "suppressed";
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

  const validation = CloseSchema.safeParse(req.body);
  if (!validation.success) {
    console.warn("Rejected a pledging closure:", {
      nominationKey,
      issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    });
    return res
      .status(400)
      .json(
        errorResponse(
          "invalid_close_request",
          "Say why pledging is closing for this nomination. Backers are told this reason."
        )
      );
  }

  const supabase = gate.serviceClient;
  const db = await getDb();
  const reason = validation.data.reason;
  const { podcastId, nomineeProfileId } = parseNominationKey(nominationKey);

  try {
    /**
     * ══ THE FACT FIRST. ══
     *
     * The closure row is what makes this close mean anything after the revocations are done: the
     * draft chokepoint reads it, so from this instant no new pledge can land on this pairing. Written
     * before the sweep because the reverse order leaves a window where a fan mints a pledge the sweep
     * has already walked past.
     *
     * A SECOND CLOSE IS NOT AN ERROR. Track A's partial unique index allows one ACTIVE closure per
     * pairing, so re-running raises 23505 — and re-running is a reasonable thing for an operator to
     * do, because the first run may have left pledges unresolved. So the conflict is absorbed, the
     * response says the closure was already on file, and the sweep runs again to mop up.
     */
    let closure: "recorded" | "already_closed" | "not_recorded" = "not_recorded";
    const { error: closureError } = await supabase.from("nomination_pledge_closures").insert({
      podcast_id: podcastId,
      nominee_profile_id: nomineeProfileId,
      reason,
      closed_by: gate.adminProfileId,
    });

    if (!closureError) {
      closure = "recorded";
    } else if ((closureError as { code?: string }).code === "23505") {
      closure = "already_closed";
    } else {
      /**
       * THE ONE FAILURE HERE THAT MUST STOP THE RUN. Everything below this point is best-effort
       * because it happens AFTER a real revocation, but without the closure row a "successful" close
       * does not prevent the next pledge — and revoking every backer while leaving the nomination
       * open is worse than refusing, because the operator would be told it worked.
       */
      throw closureError;
    }

    let open = supabase
      .from("podcast_pledges")
      .select(
        // `customer_email` is the fallback for a pledge whose backer profile carries no address, and
        // it was missing from BOTH this select and the resolver call below — on the one document D9
        // calls mandatory. Every other mandatory-email path (renew, reactivate, reaffirm) passes it.
        "id, backer_id, customer_email, total_amount_cents, earmark_cents, " +
          "recipient_organization_name_snapshot, podcast_name_snapshot, podcast_slug_snapshot, " +
          "guest_name_snapshot"
      )
      .eq("podcast_id", podcastId)
      .eq("status", "confirmed")
      .in("conditional_status", OPEN_CONDITIONAL_STATUSES);

    open =
      nomineeProfileId === null
        ? open.is("nominee_profile_id", null)
        : open.eq("nominee_profile_id", nomineeProfileId);

    const { data: pledgeRows, error: readError } = await open;
    if (readError) {
      throw readError;
    }

    // Cast because supabase-js infers `GenericStringError` for a select string without
    // generated DB types. Asserted by this route's test rather than by inference.
    const pledges = (pledgeRows ?? []) as unknown as Array<{
      id: string;
      backer_id: string | null;
      customer_email: string | null;
      total_amount_cents: number | null;
      earmark_cents: number | null;
      recipient_organization_name_snapshot: string | null;
      podcast_name_snapshot: string | null;
      podcast_slug_snapshot: string | null;
      guest_name_snapshot: string | null;
    }>;

    const results: CloseResult[] = [];

    for (const pledge of pledges) {
      const pledgeId = pledge.id;
      let outcome: CloseResult["outcome"] = "refused";
      let refusalCode: PledgeRevocationRefusalCode | null = null;

      try {
        const revocation = await revokePledgeRow(db, {
          pledgeId,
          actorType: "admin",
          reason,
        });

        /**
         * `revoked` IS TESTED FIRST AND THE ORDER IS LOAD-BEARING (M4).
         *
         * `revoke_pledge` returns `revocation_requested = true` on its SUCCESS path as well
         * (`20260812100404:394` — the request is recorded whether or not the terminal transition
         * landed), so the two flags are not mutually exclusive and only `revoked` distinguishes the
         * outcomes. Reversing this ternary would label every successful revocation `in-flight`,
         * which suppresses D9's mandatory email for every backer on the run.
         */
        outcome = revocation.revoked
          ? "revoked"
          : revocation.revocationRequested
            ? "revocation_requested"
            : "refused";
        refusalCode = revocation.refusalCode;
      } catch (revokeError) {
        // A refusal is an answer; this is a failure. Recorded per pledge so the operator
        // knows which rows still need doing, and the loop continues: one bad row must not
        // strand the other nine backers without their mandatory email.
        console.error("Pledging closure could not revoke a pledge:", { pledgeId, revokeError });
        // `not_attempted`, not `not_recorded` (M5): the revocation threw, so no email was ever tried.
        // `not_recorded` means attempted and failed, and conflating them tells the operator to chase
        // a delivery that never started instead of the revocation that did not happen.
        results.push({ pledge_id: pledgeId, outcome: "refused", refusal_code: null, email: "not_attempted" });
        continue;
      }

      /**
       * ══ THE REVOCATION IS DONE FOR THIS PLEDGE. NOTHING BELOW MAY FAIL THE RUN. ══
       *
       * The closure event is the durable record of WHY, and it is separate from the
       * revocation's own event so the two halves of an admin-close read apart on the
       * timeline. The email is the second half of D9 and is best-effort by contract.
       */
      try {
        await insertPledgeEvent(db, {
          pledgeId,
          eventType: "pledge_closed_by_admin",
          description: "Pledging was closed for this nomination by an admin.",
          actorType: "admin",
          actorId: gate.adminProfileId,
          payload: { reason, nomination_key: nominationKey, revocation_outcome: outcome },
        });
      } catch (eventError) {
        console.error("Pledge closed but its closure event was not recorded:", { pledgeId, eventError });
      }

      /**
       * THE IN-APP ROW, and it is suppressed on the same rule as the email. `notifyPledgingClosed`
       * says both things at once — pledging is closed AND this pledge is revoked — so on a
       * charge-in-flight outcome it would claim something not yet established. The ordinary
       * `PLEDGE_REVOKED` row is deliberately NOT written on this path either: two rows about one
       * event reads as a mistake, and this one says more.
       *
       * Cheaper and more reliable than the email, so it does not depend on the email having worked.
       */
      if (outcome === "revoked") {
        try {
          if (pledge.backer_id) {
            const recipientAuthId = await resolveRecipientAuthId(db, pledge.backer_id);
            await notifyPledgingClosed(db, {
              pledgeId,
              recipientAuthId,
              podcastId,
              podcastSlug: pledge.podcast_slug_snapshot ?? "",
              podcastName: pledge.podcast_name_snapshot ?? "the show",
              nomineeName: pledge.guest_name_snapshot ?? null,
              totalAmountCents: pledge.total_amount_cents ?? 0,
            });
          }
        } catch (notificationError) {
          console.error("Pledge closed but the in-app notification failed:", {
            pledgeId,
            notificationError,
          });
        }
      }

      /**
       * I2: THE CLOSURE EMAIL IS ONLY SENT WHEN THE REVOCATION LANDED.
       *
       * `pledge_pledging_closed` says both things in one document: pledging is closed AND your
       * pledge is revoked, nothing was charged. On a `charge_in_flight` outcome the second half is
       * not known yet — money may be moving — and on a refusal it is false. Sending it anyway
       * would put a written claim about somebody's money in front of them that we cannot support,
       * which is the same reason `cancel-later` suppresses the revocation receipt and answers 202.
       *
       * The suppression is not silence: the charge-outcome handler emails when the race resolves
       * (the revocation receipt if it declined, the charge receipt if it went through), and the
       * per-pledge result below reports `suppressed` so the operator can see which backers have
       * not been told yet.
       */
      let email: CloseResult["email"] = "not_recorded";
      if (outcome !== "revoked") {
        email = "suppressed";
      } else try {
        const recipient = await resolvePledgeRecipient(
          db,
          pledge.backer_id ?? null,
          pledge.customer_email
        );
        const status = await recordPledgeCommunicationSafely(db, {
          pledgeId,
          recipient,
          render: {
            kind: "pledge_pledging_closed",
            ctx: {
              recipientName: recipient.name,
              podcastName: pledge.podcast_name_snapshot ?? "the show",
              nomineeName: pledge.guest_name_snapshot ?? null,
              managePledgeUrl: `${getBaseUrl()}/pledges`,
              totalLabel: formatConsentMoney(pledge.total_amount_cents ?? 0),
              earmarkLabel: formatConsentMoney(pledge.earmark_cents ?? 0),
              beneficiaryName: pledge.recipient_organization_name_snapshot ?? "the chosen charity",
              // Admin free text, escaped by the layout like every other interpolation.
              closureReason: reason,
            },
          },
        });
        if (status !== "failed") email = "recorded";
      } catch (emailError) {
        console.error("Pledge closed but its closure email was not recorded:", { pledgeId, emailError });
      }

      // The dormant renewal reminders are now false: there is nothing left to renew.
      try {
        await cancelPendingPledgeReminders(db, pledgeId, "pledging_closed");
      } catch (cancelError) {
        console.error("Pledge closed but dormant reminders were not canceled:", { pledgeId, cancelError });
      }

      results.push({ pledge_id: pledgeId, outcome, refusal_code: refusalCode, email });
    }

    const revoked = results.filter((row) => row.outcome === "revoked").length;
    // Scoped to the pledges that were actually REVOKED. Counting `suppressed` here would report a
    // deliberate withholding as a delivery problem, and counting the in-flight ones would say a
    // notice failed for a backer whose notice is not due yet.
    const emailsMissing = results.filter(
      (row) => row.outcome === "revoked" && row.email === "not_recorded"
    ).length;
    /**
     * I4: `suppressed` HAS TWO CAUSES AND THEY NEED DIFFERENT SENTENCES.
     *
     * `email` is set to `"suppressed"` for any outcome that is not `revoked`, which covers both a
     * charge in flight AND a flat refusal. The message used to describe all of them as "not notified
     * yet because a charge was already in progress. They are emailed when it resolves." For a refusal
     * both halves are false: no charge is in progress and nothing will email them.
     */
    const awaitingCharge = results.filter((row) => row.outcome === "revocation_requested").length;
    const refused = results.filter((row) => row.outcome === "refused").length;

    /**
     * AND "NOTHING WAS CHARGED" WAS ASSERTED UNCONDITIONALLY, one clause before admitting a charge
     * might be in progress. It is only true of the pledges this run actually revoked, so it is
     * attached to that count and dropped when the count is zero.
     */
    const message = [
      closure === "already_closed"
        ? "Pledging was already closed for this nomination."
        : "Pledging is closed for this nomination.",
      revoked > 0
        ? `${revoked} pledge${revoked === 1 ? "" : "s"} revoked and nothing was charged for ${revoked === 1 ? "it" : "them"}.`
        : "No open pledges needed revoking.",
      awaitingCharge > 0
        ? `${awaitingCharge} backer${awaitingCharge === 1 ? " has a charge" : "s have charges"} already in progress. Their revocation is on file and they are emailed when it resolves.`
        : null,
      refused > 0
        ? `${refused} could not be revoked and need checking. Those backers have not been notified.`
        : null,
      emailsMissing > 0
        ? `${emailsMissing} backer notice${emailsMissing === 1 ? "" : "s"} could not be recorded. Follow up with them from ${PLEDGE_CONTACT_EMAIL}.`
        : null,
    ]
      .filter(Boolean)
      .join(" ");

    return res.status(200).json(
      successResponse(
        { nomination_key: nominationKey, closure, closed_count: revoked, results },
        message
      )
    );
  } catch (error) {
    console.error("Failed to close pledging for a nomination:", { nominationKey, error });
    /**
     * NO "NOTHING WAS CHARGED" HERE (I4). This catch covers a failure at ANY point, including after
     * some pledges were revoked and, in the worst case, while a charge that was already in flight
     * when the run started resolves on its own. Asserting nothing was charged would be a claim about
     * somebody's money made by the code that just admitted it does not know what happened.
     */
    return res
      .status(500)
      .json(
        errorResponse(
          "close_pledging_failed",
          "We could not finish closing pledging for that nomination. Check its pledges before retrying."
        )
      );
  }
}
