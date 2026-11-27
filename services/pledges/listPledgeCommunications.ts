import { desc, eq } from "drizzle-orm";
import { podcastPledgeCommunications as comms, podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import { iso } from "@/services/discovery/rows";
import { pledgeRefusal } from "./refusal";

/**
 * D10, the half that makes the durability claim checkable: "readable from the
 * dashboard even if email never sends."
 *
 * The outbox row IS the receipt, so this endpoint is how a backer sees what we
 * said we would tell them and whether it left. It answers for every state,
 * including the ones a naive implementation would hide: a row that permanently
 * failed after its retries, and a row suppressed because the account carries no
 * usable address. Both are still receipts.
 *
 * WHAT IT DELIBERATELY DOES NOT RETURN: `body_html`, `body_text`,
 * `render_snapshot` and `content_hash`. The subject plus the status answer the
 * question this surface exists to answer. The bodies are the frozen legal
 * artifact a dispute reads, they are hash-covered, and putting them behind a
 * routine dashboard fetch turns evidence into page furniture. A backer who needs
 * the wording has the email; anyone who needs the stored copy is doing support,
 * which is an admin path.
 *
 * NOT GATED by the pledging kill-switches, for the same reason revocation is not
 * (`cancel-later.ts`): the switches exist to stop new writes and money movement.
 * One that also blindfolded a fan to their own receipts would make the pause
 * itself the failure.
 */

export interface PledgeCommunicationSummary {
  id: string;
  kind: string;
  subject: string;
  status: string;
  attempts: number;
  created_at: string;
  accepted_at: string | null;
  suppression_reason: string | null;
}

/** The backer's receipts for one of their pledges, newest first, every state included. */
export async function listPledgeCommunications(db: Db, { profileId, pledgeId }: { profileId: string; pledgeId: string }): Promise<{ communications: PledgeCommunicationSummary[] }> {
  // Ownership against the PLEDGE first: a filtered read cannot tell "not yours" from "yours, and
  // empty". A missing pledge and someone else's answer identically (no existence oracle).
  const [pledge] = await db.select({ backerId: podcastPledges.backerId }).from(podcastPledges).where(eq(podcastPledges.id, pledgeId)).limit(1);
  if (!pledge || pledge.backerId !== profileId) throw pledgeRefusal("pledge_not_yours");

  // The selected columns ARE the allow-list (no `last_error`: raw provider text never reaches a fan).
  const rows = await db
    .select({
      id: comms.id,
      kind: comms.kind,
      subject: comms.subject,
      status: comms.status,
      attempts: comms.attempts,
      createdAt: comms.createdAt,
      acceptedAt: comms.acceptedAt,
      suppressionReason: comms.suppressionReason,
    })
    .from(comms)
    .where(eq(comms.pledgeId, pledgeId))
    .orderBy(desc(comms.createdAt));
  return {
    communications: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      subject: r.subject,
      status: r.status,
      attempts: r.attempts,
      created_at: iso(r.createdAt) ?? "",
      accepted_at: iso(r.acceptedAt),
      suppression_reason: r.suppressionReason,
    })),
  };
}
