import type { Db } from "@/db/client";
import { buildAffirmedReceiptContext, type PledgeCommunicationOutcome, type PledgeReceiptRow } from "@/lib/pledging/communications";
import { checkRenewable, computeRenewedExpiry, type RenewabilityRow } from "@/lib/pledging/renewal";
import { getBaseUrl } from "@/utils/url-helpers";
import { cancelPendingPledgeReminders, recordPledgeCommunicationSafely, resolvePledgeRecipient, schedulePledgeWindowCommunications } from "./communications";
import { affirmPledgeConsentAgain, buildConsentMaterialFromPledgeRow, getFirstConsentConfirmedAt, type ConsentSourceRow } from "./consent";
import { notifyPledgeBacker } from "./notifications";
import { pledgeRefusal } from "./refusal";
import { ownPledgeForWrite } from "./writeContext";
import type { PledgeWriteContext } from "./types";
import { NotificationType } from "@/interfaces/notification";

export type RenewResponse = {
  renewed: true;
  expires_at: string;
  renewal_count: number;
  capped_by_total_window: boolean;
} & { receipt: { status: PledgeCommunicationOutcome } };

/**
 * RENEW A PLEDGE'S WINDOW (§6, R3, R4): once, measured from the FIRST affirmation and capped by the
 * total window, with a fresh consent naming the new deadline (re-derived server-side, never taken
 * from the client). A renewal that adds no time is refused rather than written. Stops when saving
 * does; never gated on charging (nothing here moves money).
 */
export async function renewPledge(db: Db, { profileId, pledgeId, ipAddress, userAgent }: PledgeWriteContext): Promise<RenewResponse> {
  const pledge = await ownPledgeForWrite(db, pledgeId, profileId);
  const now = new Date().toISOString();

  const renewable = checkRenewable(pledge as unknown as RenewabilityRow, now);
  if (!renewable.renewable) throw pledgeRefusal(renewable.refusal);

  // R4's anchor: with no affirmation on record there is nothing to extend, so a missing one refuses.
  const firstConfirmedAt = await getFirstConsentConfirmedAt(db, pledgeId);
  if (!firstConfirmedAt) throw pledgeRefusal("first_affirmation_missing");

  const renewed = computeRenewedExpiry({ firstConfirmedAt, now });
  const previousExpiresAt = (pledge.expires_at as string | null) ?? null;
  if (previousExpiresAt && new Date(renewed.expiresAt).getTime() <= new Date(previousExpiresAt).getTime()) {
    throw pledgeRefusal("renewal_would_not_extend");
  }

  // The new window is inside the hashed preimage, so the text is derived from the row AS RENEWED.
  const renewedRow = { ...pledge, expires_at: renewed.expiresAt };
  let material: ReturnType<typeof buildConsentMaterialFromPledgeRow>;
  try {
    material = buildConsentMaterialFromPledgeRow(renewedRow as ConsentSourceRow);
  } catch (buildError) {
    console.warn("Cannot build renewal consent text for pledge:", { pledgeId, buildError });
    throw pledgeRefusal("consent_terms_unavailable");
  }

  const renewalCount = (pledge.renewal_count as number | null) ?? 0;
  const nextRenewalCount = renewalCount + 1;
  const { consentId } = await affirmPledgeConsentAgain(db, {
    pledgeId,
    consentText: material.consentText,
    renderSnapshot: material.renderSnapshot,
    ipAddress,
    userAgent,
    pledgeUpdates: { expires_at: renewed.expiresAt, renewal_count: nextRenewalCount },
    // `renewal_count` is load-bearing: `BETWEEN 0 AND 1` admits both racers of a double renewal,
    // so naming the observed count makes the second writer match no row and refuse.
    guard: { eq: { status: "confirmed", conditional_status: "active", renewal_count: renewalCount } },
    event: {
      eventType: "pledge_renewed",
      description: "Backer renewed the pledge window.",
      payload: {
        previous_expires_at: previousExpiresAt,
        expires_at: renewed.expiresAt,
        renewal_count: nextRenewalCount,
        capped_by_total_window: renewed.cappedByTotalWindow,
        first_confirmed_at: firstConfirmedAt,
      },
    },
    refusals: { raceLost: "renewal_race_lost", notWritten: "renewal_window_not_written" },
  });

  // ══ THE RENEWAL IS ON FILE FROM HERE. NOTHING BELOW MAY FAIL THIS REQUEST. ══ Each step alone.
  const recipient = await resolvePledgeRecipient(db, pledge.backer_id as string | null, pledge.customer_email as string | null);
  const managePledgeUrl = `${getBaseUrl()}/pledges`;

  // 1. Retire the dormant rows naming the OLD deadline before the new set can become due.
  if ((await cancelPendingPledgeReminders(db, pledgeId, "pledge_renewed")) === null) {
    console.error("Renewed a pledge but could not cancel its old reminders:", { pledgeId });
  }

  // 2. The fresh set, dated against the new window, keyed by the new consent.
  let scheduleFailures = 0;
  try {
    const scheduled = await schedulePledgeWindowCommunications(db, { pledgeId, consentId, recipient, row: renewedRow as PledgeReceiptRow, managePledgeUrl, affirmedAt: now });
    scheduleFailures = scheduled.filter((s) => s.outcome === "failed").length;
  } catch (scheduleError) {
    console.error("Renewed a pledge but could not schedule its window emails:", { pledgeId, consentId, scheduleError });
    scheduleFailures = -1;
  }

  // 3. The receipt for THIS affirmation (keyed by consent id: the renewal earns its own).
  let receiptStatus: PledgeCommunicationOutcome = "failed";
  try {
    receiptStatus = await recordPledgeCommunicationSafely(db, {
      pledgeId,
      consentId,
      recipient,
      render: { kind: "pledge_affirmed", ctx: buildAffirmedReceiptContext(renewedRow as PledgeReceiptRow, { recipientName: recipient.name, managePledgeUrl }) },
    });
  } catch (receiptError) {
    console.error("Pledge renewed but its receipt was not recorded:", { pledgeId, consentId, receiptError });
  }

  // 4. The in-app row, independent of the email.
  await notifyPledgeBacker(db, NotificationType.PLEDGE_RENEWED, pledge);

  if (scheduleFailures !== 0) console.error("Pledge renewed with incomplete window emails:", { pledgeId, scheduleFailures });
  return { renewed: true, expires_at: renewed.expiresAt, renewal_count: nextRenewalCount, capped_by_total_window: renewed.cappedByTotalWindow, receipt: { status: receiptStatus } };
}
