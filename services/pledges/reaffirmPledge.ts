import type { Db } from "@/db/client";
import { buildAffirmedReceiptContext, type PledgeCommunicationOutcome, type PledgeReceiptRow } from "@/lib/pledging/communications";
import { getBaseUrl } from "@/utils/url-helpers";
import { recordPledgeCommunicationSafely, resolvePledgeRecipient } from "./communications";
import { affirmPledgeConsentAgain, buildConsentMaterialFromPledgeRow, type ConsentSourceRow } from "./consent";
import { pledgeRefusal } from "./refusal";
import { ownPledgeForWrite } from "./writeContext";
import type { PledgeWriteContext } from "./types";

export type ReaffirmResponse = { reaffirmed: true; expires_at: string | null } & { receipt: { status: PledgeCommunicationOutcome } };

/**
 * RE-AFFIRM A PLEDGE whose card details changed (`reaffirmation_required_at` set by the webhook):
 * a fresh consent to the SAME terms (the window does not move), clearing the flag the charge claim
 * refuses on. Stops when saving does. A pledge with nothing outstanding is refused rather than
 * given an affirmation nobody asked for (it would move `current_consent_id` for no reason); a
 * lapsed one is reactivation's.
 */
export async function reaffirmPledge(db: Db, { profileId, pledgeId, ipAddress, userAgent }: PledgeWriteContext): Promise<ReaffirmResponse> {
  const pledge = await ownPledgeForWrite(db, pledgeId, profileId);
  if (!pledge.reaffirmation_required_at) throw pledgeRefusal("reaffirmation_not_required");
  const expiresAt = pledge.expires_at as string | null;
  if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) throw pledgeRefusal("pledge_window_closed");

  let material: ReturnType<typeof buildConsentMaterialFromPledgeRow>;
  try {
    material = buildConsentMaterialFromPledgeRow(pledge as ConsentSourceRow);
  } catch (buildError) {
    console.warn("Cannot build re-affirmation consent text for pledge:", { pledgeId, buildError });
    throw pledgeRefusal("consent_terms_unavailable");
  }

  const { consentId } = await affirmPledgeConsentAgain(db, {
    pledgeId,
    consentText: material.consentText,
    renderSnapshot: material.renderSnapshot,
    ipAddress,
    userAgent,
    // Cleared TOGETHER: a null timestamp with a stale reason reads "card_brand_changed" on a pledge that is fine.
    pledgeUpdates: { reaffirmation_required_at: null, reaffirmation_reason: null },
    // The flag must still be SET: a concurrent re-affirmation clears it (the second refuses), and a
    // revocation in the meantime fails the status guard instead of having its flag quietly cleared.
    guard: { eq: { status: "confirmed" }, notNull: ["reaffirmation_required_at"] },
    event: {
      eventType: "consent_affirmed",
      description: "Backer confirmed the pledge terms again after a card change.",
      payload: {
        reason: pledge.reaffirmation_reason ?? null,
        required_at: pledge.reaffirmation_required_at,
        expires_at: expiresAt,
        renewal_count: pledge.renewal_count ?? 0,
      },
    },
    refusals: { raceLost: "reaffirmation_race_lost", notWritten: "reaffirmation_flag_not_cleared" },
  });

  // ══ THE RE-AFFIRMATION IS ON FILE FROM HERE. NOTHING BELOW MAY FAIL THIS REQUEST. ══
  const recipient = await resolvePledgeRecipient(db, pledge.backer_id as string | null, pledge.customer_email as string | null);
  let receiptStatus: PledgeCommunicationOutcome = "failed";
  try {
    receiptStatus = await recordPledgeCommunicationSafely(db, {
      pledgeId,
      consentId,
      recipient,
      render: { kind: "pledge_affirmed", ctx: buildAffirmedReceiptContext(pledge as PledgeReceiptRow, { recipientName: recipient.name, managePledgeUrl: `${getBaseUrl()}/pledges` }) },
    });
  } catch (receiptError) {
    console.error("Pledge re-affirmed but its receipt was not recorded:", { pledgeId, consentId, receiptError });
  }
  return { reaffirmed: true, expires_at: expiresAt, receipt: { status: receiptStatus } };
}
