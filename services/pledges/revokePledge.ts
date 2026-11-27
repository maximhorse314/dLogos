import type { Db } from "@/db/client";
import type { PledgeContract } from "@/interfaces/pledge";
import { NotificationType } from "@/interfaces/notification";
import { buildRevokedReceiptContext, type PledgeCommunicationOutcome } from "@/lib/pledging/communications";
import { getBaseUrl } from "@/utils/url-helpers";
import { cancelPendingPledgeReminders, recordPledgeCommunicationSafely, resolvePledgeRecipient } from "./communications";
import { pledgeContractOf, readPledgeRow } from "./contract";
import { insertPledgeEvent } from "./events";
import { notifyPledgeBacker } from "./notifications";
import { pledgeRefusal } from "./refusal";
import { revokePledgeRow } from "./revocation";

/**
 * What a revocation did: the canonical row, whether it is revoked or the request was recorded
 * against a charge in flight, and what became of the confirmation email (machine-readable, so a
 * client never parses a sentence to decide whether to offer a copy). The action picks the words.
 */
export interface RevokedPledge {
  pledge: PledgeContract;
  outcome: "revoked" | "revocation_requested";
  receipt: { status: PledgeCommunicationOutcome };
}

/**
 * REVOCATION (D6), the one promise `/terms` §6.4, `/privacy` §5.3 and the hashed consent sentence
 * all make. NOT GATED by either kill-switch (pinned by `ungated-paths.test.ts`): a pause exists to
 * stop money being taken, and one that blocked revocation would be a trap.
 *
 * Ownership first (the row write takes an actor for attribution, not authorization), then
 * `revokePledgeRow` writes both axes under `FOR UPDATE`. A charge in flight records the request
 * (`revocation_requested`) and answers before the receipt: "revoked, nothing was charged" would be
 * a written claim we cannot support yet. Refusals carry the row's state for the action's sentence.
 */
export async function revokePledge(db: Db, { profileId, pledgeId }: { profileId: string; pledgeId: string }): Promise<RevokedPledge> {
  const before = await readPledgeRow(db, { pledgeId, backerId: profileId });
  if (!before) throw pledgeRefusal("pledge_not_found");

  const revocation = await revokePledgeRow(db, { pledgeId, actorType: "user", reason: "Revoked by the backer from the pledges dashboard." });
  if (!revocation.revoked && !revocation.revocationRequested) {
    // The row's own conditional status picks the sentence: a charged pledge is told money moved.
    throw pledgeRefusal("revocation_not_available", { state: (before.conditional_status as string | null) ?? "none" });
  }

  // ══ THE OPERATIVE WRITE IS DONE. NOTHING BELOW MAY FAIL THIS CALL. ══
  if (revocation.revoked) await cancelPendingPledgeReminders(db, pledgeId, "pledge_revoked");
  try {
    await insertPledgeEvent(db, {
      pledgeId,
      eventType: "later_charge_canceled",
      description: revocation.revoked ? "Later charge canceled from the pledges dashboard." : "Revocation requested from the pledges dashboard while a charge was in flight.",
      actorType: "user",
      actorId: profileId,
      payload: revocation.revoked ? undefined : { revocation_requested: true },
    });
  } catch (eventError) {
    console.error("Pledge revocation recorded but its event was not:", { pledgeId, eventError });
  }

  // The row as it now stands; a failed re-read reports the pre-revocation row with the real outcome.
  const after = await readPledgeRow(db, { pledgeId }).catch(() => null);
  const pledge = pledgeContractOf(after ?? before);
  if (!revocation.revoked) return { pledge, outcome: "revocation_requested", receipt: { status: "suppressed" } };

  // The receipt and the in-app row are guarded SEPARATELY: one recoverable cause must not cost both.
  const recipient = await resolvePledgeRecipient(db, profileId);
  let receiptStatus: PledgeCommunicationOutcome = "failed";
  try {
    receiptStatus = await recordPledgeCommunicationSafely(db, {
      pledgeId,
      recipient,
      render: {
        kind: "pledge_revoked",
        ctx: buildRevokedReceiptContext(
          {
            total_amount_cents: pledge.total_amount_cents,
            earmark_cents: pledge.earmark_cents,
            fee_cents: pledge.fee_cents,
            recipient_organization_name_snapshot: pledge.recipient_organization_name,
            podcast_name_snapshot: pledge.podcast_name,
            guest_name_snapshot: pledge.guest_name,
          },
          // The instant stamped on the row, so the confirmation cannot name a different day.
          { recipientName: recipient.name, managePledgeUrl: `${getBaseUrl()}/pledges`, revokedAt: pledge.updated_at ?? new Date().toISOString() },
        ),
      },
    });
  } catch (receiptError) {
    console.error("Pledge revoked but its confirmation was not recorded:", { pledgeId, receiptError });
  }
  await notifyPledgeBacker(db, NotificationType.PLEDGE_REVOKED, {
    id: pledgeId,
    backer_id: profileId,
    podcast_id: pledge.podcast_id,
    podcast_slug_snapshot: pledge.podcast_slug,
    podcast_name_snapshot: pledge.podcast_name,
    guest_name_snapshot: pledge.guest_name ?? null,
    total_amount_cents: pledge.total_amount_cents,
  });
  return { pledge, outcome: "revoked", receipt: { status: receiptStatus } };
}
