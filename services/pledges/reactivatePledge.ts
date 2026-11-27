import type { Db } from "@/db/client";
import { buildAffirmedReceiptContext, type PledgeCommunicationOutcome, type PledgeReceiptRow } from "@/lib/pledging/communications";
import { checkReactivatable, computeRenewedExpiry, type RenewabilityRow } from "@/lib/pledging/renewal";
import { getBaseUrl } from "@/utils/url-helpers";
import { cancelPendingPledgeReminders, recordPledgeCommunicationSafely, resolvePledgeRecipient, schedulePledgeWindowCommunications } from "./communications";
import { affirmPledgeConsentAgain, buildConsentMaterialFromPledgeRow, getFirstConsentConfirmedAt, type ConsentSourceRow } from "./consent";
import { pledgeRefusal } from "./refusal";
import { ownPledgeForWrite } from "./writeContext";
import type { PledgeWriteContext } from "./types";

export type ReactivateResponse = {
  reactivated: true;
  expires_at: string;
  capped_by_total_window: boolean;
} & { receipt: { status: PledgeCommunicationOutcome } };

/**
 * REACTIVATE A LAPSED PLEDGE: within the reactivation window and the total-window ceiling, a fresh
 * consent naming a fresh window, the pledge back to `(confirmed, active)`. Its own writer, guarded
 * on `(expired, expired)`: the pair CHECK constrains the resulting pair, not the transition, so
 * without the guard a reactivation could resurrect a pledge revoked microseconds earlier.
 * `renewal_count` is left alone (reactivation is not the renewal the consent offers).
 */
export async function reactivatePledge(db: Db, { profileId, pledgeId, ipAddress, userAgent }: PledgeWriteContext): Promise<ReactivateResponse> {
  const pledge = await ownPledgeForWrite(db, pledgeId, profileId);
  const now = new Date().toISOString();
  const firstConfirmedAt = await getFirstConsentConfirmedAt(db, pledgeId);
  const check = checkReactivatable(pledge as unknown as RenewabilityRow, now, firstConfirmedAt);
  if (!check.reactivatable) throw pledgeRefusal(check.refusal);

  // With no affirmation on record the window is uncapped (a legacy row): the fresh window runs from now.
  const renewed = computeRenewedExpiry({ firstConfirmedAt: firstConfirmedAt ?? now, now });
  const reopenedRow = { ...pledge, expires_at: renewed.expiresAt };
  let material: ReturnType<typeof buildConsentMaterialFromPledgeRow>;
  try {
    material = buildConsentMaterialFromPledgeRow(reopenedRow as ConsentSourceRow);
  } catch (buildError) {
    console.warn("Cannot build reactivation consent text for pledge:", { pledgeId, buildError });
    throw pledgeRefusal("consent_terms_unavailable");
  }

  const { consentId } = await affirmPledgeConsentAgain(db, {
    pledgeId,
    consentText: material.consentText,
    renderSnapshot: material.renderSnapshot,
    ipAddress,
    userAgent,
    // Cleared because the pledge is live again and these describe a settled one.
    pledgeUpdates: { status: "confirmed", conditional_status: "active", expires_at: renewed.expiresAt, cancelled_at: null, latest_error_message: null },
    guard: { eq: { status: "expired", conditional_status: "expired" } },
    event: {
      eventType: "pledge_reactivated",
      description: "Backer restarted the pledge after its window closed.",
      payload: {
        previous_expires_at: pledge.expires_at ?? null,
        expires_at: renewed.expiresAt,
        capped_by_total_window: renewed.cappedByTotalWindow,
        first_confirmed_at: firstConfirmedAt,
        renewal_count: pledge.renewal_count ?? 0,
      },
    },
    refusals: { raceLost: "reactivation_race_lost", notWritten: "reactivation_not_written" },
  });

  // ══ THE REACTIVATION IS ON FILE FROM HERE. NOTHING BELOW MAY FAIL THIS REQUEST. ══
  const recipient = await resolvePledgeRecipient(db, pledge.backer_id as string | null, pledge.customer_email as string | null);
  const managePledgeUrl = `${getBaseUrl()}/pledges`;

  // Any reminder still dormant from the old window names a deadline that is now wrong.
  if ((await cancelPendingPledgeReminders(db, pledgeId, "pledge_reactivated")) === null) {
    console.error("Reactivated a pledge but could not cancel its old reminders:", { pledgeId });
  }

  let scheduleFailures = 0;
  try {
    const scheduled = await schedulePledgeWindowCommunications(db, { pledgeId, consentId, recipient, row: reopenedRow as PledgeReceiptRow, managePledgeUrl, affirmedAt: now });
    scheduleFailures = scheduled.filter((s) => s.outcome === "failed").length;
  } catch (scheduleError) {
    console.error("Reactivated a pledge but could not schedule its window emails:", { pledgeId, consentId, scheduleError });
    scheduleFailures = -1;
  }
  if (scheduleFailures !== 0) console.error("Reactivated a pledge with incomplete window emails:", { pledgeId, scheduleFailures });

  let receiptStatus: PledgeCommunicationOutcome = "failed";
  try {
    receiptStatus = await recordPledgeCommunicationSafely(db, {
      pledgeId,
      consentId,
      recipient,
      render: { kind: "pledge_affirmed", ctx: buildAffirmedReceiptContext(reopenedRow as PledgeReceiptRow, { recipientName: recipient.name, managePledgeUrl }) },
    });
  } catch (receiptError) {
    console.error("Pledge reactivated but its receipt was not recorded:", { pledgeId, consentId, receiptError });
  }
  return { reactivated: true, expires_at: renewed.expiresAt, capped_by_total_window: renewed.cappedByTotalWindow, receipt: { status: receiptStatus } };
}
