import { eq } from "drizzle-orm";
import { podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ConditionalPledgeStatus, PledgeStatus } from "@/interfaces/pledge";
import type { PledgeRowData } from "./contract";
import { nowIso, snakeRow } from "./rows";

export interface PledgeStatusWrite {
  status?: PledgeStatus;
  conditionalStatus?: ConditionalPledgeStatus;
  immediatePaymentIntentId?: string | null;
  conditionalPaymentIntentId?: string | null;
  stripeSetupIntentId?: string | null;
  stripePaymentMethodId?: string | null;
  latestErrorMessage?: string | null;
  refundedAt?: string | null;
}

/**
 * Move a pledge's lifecycle (the webhook, the reconciler, refunds). OMITTED IS NOT NULL: a key the
 * caller leaves out is not written (Drizzle drops `undefined`), so a caller that wants a column
 * cleared passes an explicit `null`; nobody silently clears `refunded_at` or the error message
 * (the pair CHECK names "coalescing refunded_at back to null" as half of the revival hazard).
 * The row as written, or a throw when the pledge does not exist.
 */
export async function finalizePledgeStatus(db: Db, pledgeId: string, input: PledgeStatusWrite): Promise<PledgeRowData> {
  const [row] = await db
    .update(podcastPledges)
    .set({
      status: input.status,
      conditionalStatus: input.conditionalStatus,
      immediatePaymentIntentId: input.immediatePaymentIntentId,
      conditionalPaymentIntentId: input.conditionalPaymentIntentId,
      stripeSetupIntentId: input.stripeSetupIntentId,
      stripePaymentMethodId: input.stripePaymentMethodId,
      ...("latestErrorMessage" in input ? { latestErrorMessage: input.latestErrorMessage ?? null } : {}),
      ...("refundedAt" in input ? { refundedAt: input.refundedAt ?? null } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(podcastPledges.id, pledgeId))
    .returning();
  if (!row) throw new Error(`Pledge ${pledgeId} was not found to update its status`);
  return snakeRow(podcastPledges, row) as PledgeRowData;
}

/**
 * Record why a pledge was NOT armed, without moving its lifecycle (O2): the pledge stays an
 * unarmed (pending, none) draft that a different card could still arm.
 */
export async function recordPledgeArmingRefusal(db: Db, pledgeId: string, message: string): Promise<void> {
  await db.update(podcastPledges).set({ latestErrorMessage: message, updatedAt: nowIso() }).where(eq(podcastPledges.id, pledgeId));
}

/** Bind a SetupIntent to the draft written before it existed (S5); it cannot move the lifecycle. */
export async function attachSetupIntentToDraft(db: Db, pledgeId: string, setupIntentId: string): Promise<void> {
  await db.update(podcastPledges).set({ stripeSetupIntentId: setupIntentId, updatedAt: nowIso() }).where(eq(podcastPledges.id, pledgeId));
}
