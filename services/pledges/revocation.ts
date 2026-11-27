import { and, eq, inArray, sql } from "drizzle-orm";
import { podcastPledges as pp } from "@/db/schema";
import type { Db } from "@/db/client";

/**
 * D6's whole-pledge revocation: `revoke_pledge` (20260812100404) on Drizzle, step for step. Both
 * axes go to `canceled` with `cancelled_at` and `revocation_requested_at`, under `FOR UPDATE`.
 * NEVER gated on either switch (a paused platform still lets a backer withdraw).
 *
 * - An already canceled pledge answers success (a double submit never says it failed).
 * - A pledge mid-charge (`charging`) records the request and refuses `charge_in_flight`: money may
 *   already have moved, so the charge-outcome handler finishes the job.
 * - Revocable from `(confirmed, active | scheduled_for_charge | failed)`; anything else refuses
 *   `pledge_not_revocable`.
 * Writes no event and no receipt: the caller owns both, so a bookkeeping failure never rolls the
 * operative write back.
 */

export interface RevokePledgeRowInput {
  pledgeId: string;
  actorType: "user" | "admin";
  /** Required (non-blank) for an admin. */
  reason: string | null;
}

export interface RevokePledgeRowResult {
  revoked: boolean;
  refusalCode: "pledge_not_found" | "pledge_not_revocable" | "charge_in_flight" | null;
  /** Whether this call put the request on the record (true on success too). */
  revocationRequested: boolean;
}

const REVOCABLE = ["active", "scheduled_for_charge", "failed"];

export async function revokePledgeRow(db: Db, input: RevokePledgeRowInput): Promise<RevokePledgeRowResult> {
  if (input.actorType !== "user" && input.actorType !== "admin") {
    throw new Error(`revoke_pledge: p_actor_type must be 'user' or 'admin', got ${String(input.actorType ?? "NULL")}`);
  }
  if (input.actorType === "admin" && (input.reason ?? "").replace(/^ +| +$/g, "") === "") {
    throw new Error("revoke_pledge: an admin revocation must carry a reason");
  }

  return db.transaction(async (tx) => {
    const [pledge] = await tx
      .select({ status: pp.status, conditionalStatus: pp.conditionalStatus })
      .from(pp)
      .where(eq(pp.id, input.pledgeId))
      .for("update");
    if (!pledge) return { revoked: false, refusalCode: "pledge_not_found", revocationRequested: false };

    if (pledge.status === "canceled" && pledge.conditionalStatus === "canceled") {
      return { revoked: true, refusalCode: null, revocationRequested: false };
    }

    if (pledge.conditionalStatus === "charging") {
      await tx
        .update(pp)
        .set({ revocationRequestedAt: sql`coalesce(${pp.revocationRequestedAt}, now())`, updatedAt: sql`now()` })
        .where(eq(pp.id, input.pledgeId));
      return { revoked: false, refusalCode: "charge_in_flight", revocationRequested: true };
    }

    if (!(pledge.status === "confirmed" && REVOCABLE.includes(pledge.conditionalStatus))) {
      return { revoked: false, refusalCode: "pledge_not_revocable", revocationRequested: false };
    }

    const moved = await tx
      .update(pp)
      .set({
        status: "canceled",
        conditionalStatus: "canceled",
        cancelledAt: sql`coalesce(${pp.cancelledAt}, now())`,
        revocationRequestedAt: sql`coalesce(${pp.revocationRequestedAt}, now())`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(pp.id, input.pledgeId), eq(pp.status, "confirmed"), inArray(pp.conditionalStatus, REVOCABLE)))
      .returning({ id: pp.id });
    if (moved.length === 0) {
      console.warn("[pledges] a pledge was revocable under its lock and the transition matched no row; refusing", { pledgeId: input.pledgeId });
      return { revoked: false, refusalCode: "pledge_not_revocable", revocationRequested: false };
    }
    return { revoked: true, refusalCode: null, revocationRequested: true };
  });
}
