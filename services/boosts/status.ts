import { and, eq, sql } from "drizzle-orm";
import { nominationBoosts as nb } from "@/db/schema";
import type { Db } from "@/db/client";
import { pledgeRefusal } from "@/services/pledges/refusal";
import { isUuid } from "@/utils/isUuid";

export type BoostStatus = "pending" | "paid" | "failed" | "expired" | "refunded";

export interface BoostStatusResponse {
  status: BoostStatus;
  amount_cents: number;
}

/**
 * HAS THE WEBHOOK RECORDED THIS BOOST AS PAID? The embedded Checkout completes in the browser
 * while `paid` is written by the webhook alone, so the flow reads this between the two. Public:
 * the row id is an unguessable uuid only its creator holds, scoped by the podcast, and the answer
 * carries nothing about the booster. Caller: the nominate flow's boost action (the
 * `boost-status` route waits in legacy/to-port).
 */
export async function getBoostStatus(db: Db, input: { podcastId: string; boostId: string | null | undefined }): Promise<BoostStatusResponse> {
  if (!input.podcastId || !isUuid(input.boostId)) throw pledgeRefusal("invalid_input", { field: "boost_id" });
  const [row] = await db
    .select({ status: nb.status, amountCents: nb.amountCents })
    .from(nb)
    .where(and(eq(nb.id, input.boostId), eq(nb.podcastId, input.podcastId)))
    .limit(1);
  if (!row) throw pledgeRefusal("boost_not_found");
  return { status: row.status as BoostStatus, amount_cents: row.amountCents };
}

/**
 * Whether `boostId` is the fan's own paid boost on the pair: the fact a step needs before it says
 * "your boost is recorded" (an id in a URL proves nothing on its own).
 */
export async function hasPaidBackerBoost(
  db: Db,
  subject: { profileId: string; boostId: string; podcastId: string; nomineeProfileId: string },
): Promise<boolean> {
  if (!isUuid(subject.boostId)) return false;
  const rows = await db
    .select({ id: nb.id })
    .from(nb)
    .where(
      and(
        eq(nb.id, subject.boostId),
        eq(nb.profileId, subject.profileId),
        eq(nb.podcastId, subject.podcastId),
        eq(nb.nomineeProfileId, subject.nomineeProfileId),
        eq(nb.status, "paid"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export interface PaidBoostFact {
  amount_cents: number;
  /** The name the booster gave at checkout (`metadata.booster_name`), else null. */
  booster_name: string | null;
}

/**
 * The fan's own paid boost by id on the show (and the nominee, when known): the share deck's
 * "you boosted" card after the Checkout hand-off. Null when it is not theirs, not this pair's, or
 * not paid yet.
 */
export async function getBackerPaidBoost(
  db: Db,
  subject: { profileId: string; boostId: string; podcastId: string; nomineeProfileId?: string | null },
): Promise<PaidBoostFact | null> {
  if (!isUuid(subject.boostId)) return null;
  const [row] = await db
    .select({ amountCents: nb.amountCents, boosterName: sql<string | null>`${nb.metadata} ->> 'booster_name'` })
    .from(nb)
    .where(
      and(
        eq(nb.id, subject.boostId),
        eq(nb.profileId, subject.profileId),
        eq(nb.podcastId, subject.podcastId),
        subject.nomineeProfileId ? eq(nb.nomineeProfileId, subject.nomineeProfileId) : undefined,
        eq(nb.status, "paid"),
      ),
    )
    .limit(1);
  return row ? { amount_cents: row.amountCents, booster_name: row.boosterName?.trim() || null } : null;
}
