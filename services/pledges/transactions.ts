import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { podcastPledgeTransactions as tx } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeTransaction, PledgeTransactionStatus, PledgeTransactionType } from "@/interfaces/pledge";
import { iso } from "@/services/discovery/rows";
import { nowIso, pgErrorCode, pgErrorText, snakeRow, UNIQUE_VIOLATION } from "./rows";

/**
 * THE PLEDGE LEDGER (`podcast_pledge_transactions`): one row per Stripe charge or refund, written by
 * the webhook, the reconciler and the admin refund. Keyed on the refund id for a refund, else the
 * payment intent; a redelivered event updates its row instead of adding one.
 */

/**
 * The charge-type rows `idx_podcast_pledge_transactions_payment_intent` covers (partial since
 * `20260812100407`): a refund row records the intent of the charge it refunds, so two rows may
 * share an intent and a read by intent is single-row only inside the index's own predicate.
 */
const CHARGE_TRANSACTION_TYPES: PledgeTransactionType[] = ["send_now_charge", "send_later_charge"];

/**
 * WHICH UNIQUE INDEX A 23505 CAME FROM. The table has two, and a refund row writes both columns;
 * a retry aimed at the wrong index read nothing, updated nothing and threw (an infinite Stripe
 * retry, or a 403 after the money had left). Postgres names the column in DETAIL and the index in
 * MESSAGE/constraint; either identifies the conflict. Unknown provenance rethrows.
 */
const TRANSACTION_CONFLICT_SIGNALS: Record<"stripe_refund_id" | "stripe_payment_intent_id", readonly string[]> = {
  stripe_refund_id: ["stripe_refund_id", "idx_podcast_pledge_transactions_refund"],
  stripe_payment_intent_id: ["stripe_payment_intent_id", "idx_podcast_pledge_transactions_payment_intent"],
};

function conflictIsOn(error: unknown, column: keyof typeof TRANSACTION_CONFLICT_SIGNALS): boolean {
  if (pgErrorCode(error) !== UNIQUE_VIOLATION) return false;
  const haystack = pgErrorText(error);
  return TRANSACTION_CONFLICT_SIGNALS[column].some((signal) => haystack.includes(signal));
}

/** BACKFILL-IF-NULL, never overwrite: a stored intent is what the row was written against. */
function backfillIntent(existingIntent: string | null | undefined, incoming: string | null | undefined): { stripePaymentIntentId?: string } {
  if (!incoming || existingIntent) return {};
  return { stripePaymentIntentId: incoming };
}

export interface PledgeTransactionInput {
  pledgeId: string;
  transactionType: PledgeTransactionType;
  amountCents: number;
  status: PledgeTransactionStatus;
  stripePaymentIntentId?: string | null;
  stripeRefundId?: string | null;
  failureCode?: string | null;
  failureMessage?: string | null;
}

export async function upsertPledgeTransaction(db: Db, input: PledgeTransactionInput): Promise<PledgeTransaction> {
  const matchColumn = input.stripeRefundId ? "stripe_refund_id" : "stripe_payment_intent_id";
  const matchValue = input.stripeRefundId ?? input.stripePaymentIntentId ?? null;
  /** The read and the write by the match column carry the index's predicate, so they stay single-row. */
  const byMatch = (value: string): SQL | undefined =>
    matchColumn === "stripe_refund_id"
      ? eq(tx.stripeRefundId, value)
      : and(eq(tx.stripePaymentIntentId, value), inArray(tx.transactionType, CHARGE_TRANSACTION_TYPES));

  const outcome = {
    transactionType: input.transactionType,
    amountCents: input.amountCents,
    status: input.status,
    failureCode: input.failureCode ?? null,
    failureMessage: input.failureMessage ?? null,
  };

  /** The row by the match column, or null; two rows mean the assumption behind the write is already false. */
  const readByMatch = async (value: string) => {
    const rows = await db.select({ id: tx.id, stripePaymentIntentId: tx.stripePaymentIntentId }).from(tx).where(byMatch(value)).limit(2);
    if (rows.length > 1) throw new Error(`More than one pledge transaction matches ${matchColumn}=${value}`);
    return rows[0] ?? null;
  };

  if (matchValue) {
    const existing = await readByMatch(matchValue);
    if (existing) {
      const [row] = await db
        .update(tx)
        .set({ ...outcome, ...backfillIntent(existing.stripePaymentIntentId, input.stripePaymentIntentId), updatedAt: nowIso() })
        .where(eq(tx.id, existing.id))
        .returning();
      return snakeRow(tx, row) as unknown as PledgeTransaction;
    }
  }

  try {
    const [row] = await db
      .insert(tx)
      .values({
        pledgeId: input.pledgeId,
        ...outcome,
        stripePaymentIntentId: input.stripePaymentIntentId ?? null,
        stripeRefundId: input.stripeRefundId ?? null,
      })
      .returning();
    return snakeRow(tx, row) as unknown as PledgeTransaction;
  } catch (error) {
    // THE READ-THEN-INSERT RACE (R6), resolved only for a conflict on the column being matched:
    // the loser updates the winner's row, under the same scope as the read.
    if (!matchValue || !conflictIsOn(error, matchColumn)) throw error;
    const raced = await readByMatch(matchValue);
    const rows = await db
      .update(tx)
      .set({ ...outcome, ...backfillIntent(raced?.stripePaymentIntentId, input.stripePaymentIntentId), updatedAt: nowIso() })
      .where(byMatch(matchValue))
      .returning();
    if (rows.length !== 1) throw new Error(`The racing pledge transaction for ${matchColumn}=${matchValue} could not be updated`, { cause: error });
    return snakeRow(tx, rows[0]) as unknown as PledgeTransaction;
  }
}

/**
 * WHEN THE CHARGE ON THIS PLEDGE LAST DECLINED, from the ledger (the grace window's anchor;
 * `podcast_pledges.updated_at` moves for every unrelated write). Null when no charge failed.
 */
export async function latestFailedChargeAt(db: Db, pledgeId: string): Promise<string | null> {
  const [row] = await db
    .select({ createdAt: tx.createdAt })
    .from(tx)
    .where(and(eq(tx.pledgeId, pledgeId), eq(tx.transactionType, "send_later_charge"), eq(tx.status, "failed")))
    .orderBy(desc(tx.createdAt))
    .limit(1);
  return row ? iso(row.createdAt) : null;
}
