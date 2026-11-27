import { and, eq, inArray, isNotNull, notExists, or, sql, type SQL } from "drizzle-orm";
import {
  podcastPledgeCommunications as comms,
  podcastPledges as pp,
  podcastPledgeTransactions as txns,
  verifiedOrganizations as vo,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { PLEDGE_EXPIRY_WINDOW_DAYS } from "@/lib/pledging/copy";
import { isNominationEpisodeConfirmed, sameNominee } from "./predicates";

/**
 * The pledge lifecycle's bookkeeping writes, each the Drizzle form of the SQL function named on it
 * (the function stays in the database; the app no longer calls it).
 */

/** `default_podcast_pledge_expires_at()`: the draft's window, now + 90 days (the column default keeps the SQL twin). */
export function defaultPledgeExpiresAt(now: Date = new Date()): string {
  return new Date(now.getTime() + PLEDGE_EXPIRY_WINDOW_DAYS * 86_400_000).toISOString();
}

/**
 * `stage_pledges_for_confirmed_episode`: projects a live episode confirmation onto its pledges,
 * `(confirmed, active)` → `(confirmed, scheduled_for_charge)`. An operator-visible marker, never an
 * authorization (the claim reads the confirmation itself). Guarded on the fact and idempotent;
 * 0 when the confirmation is absent or revoked.
 */
export async function stagePledgesForConfirmedEpisode(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string | null }): Promise<number> {
  if (!(await isNominationEpisodeConfirmed(db, { podcastId, nomineeProfileId }))) return 0;
  const staged = await db
    .update(pp)
    .set({ conditionalStatus: "scheduled_for_charge", updatedAt: sql`now()` })
    .where(
      and(
        eq(pp.podcastId, podcastId),
        sameNominee(pp.nomineeProfileId, nomineeProfileId),
        eq(pp.status, "confirmed"),
        eq(pp.conditionalStatus, "active"),
      ),
    )
    .returning({ id: pp.id });
  return staged.length;
}

/**
 * `cancel_pending_pledge_reminders`: THE only producer of `status = 'canceled'` on a
 * communication. Retires a pledge's dormant (pending) reminder rows once their premise stops being
 * true: renewal reminders always; the lapse notice only when the pledge has NOT expired and either
 * went terminal some other way or had its date moved past the notice's own. Never touches a
 * `sending` row (a drainer holds it) or a terminal one.
 */
export async function cancelPendingReminderRows(db: Db, { pledgeId, reason }: { pledgeId: string; reason: string | null }): Promise<number> {
  const trimmed = (reason ?? "").replace(/^ +| +$/g, "");
  const lapseNoticeCancelable: SQL = and(
    eq(comms.kind, "pledge_expired"),
    sql`${pp.status} <> 'expired'`,
    or(
      inArray(pp.status, ["canceled", "refunded"]),
      inArray(pp.conditionalStatus, ["canceled", "charged", "refunded"]),
      and(isNotNull(pp.expiresAt), sql`${comms.nextAttemptAt} < ${pp.expiresAt}`),
    ),
  )!;
  const canceled = await db
    .update(comms)
    .set({ status: "canceled", suppressionReason: trimmed === "" ? "the pledge changed" : trimmed, updatedAt: sql`now()` })
    .from(pp)
    .where(
      and(
        eq(pp.id, comms.pledgeId),
        eq(comms.pledgeId, pledgeId),
        eq(comms.status, "pending"),
        or(eq(comms.kind, "pledge_renewal_reminder"), lapseNoticeCancelable),
      ),
    )
    .returning({ id: comms.id });
  return canceled.length;
}

/**
 * `refresh_verified_organization_totals`: each organization's raised total (succeeded charges, minus
 * succeeded refunds) and distinct charged backers, from the pledge ledger; an organization no pledge
 * names goes to 0. All organizations, or only the ones given.
 */
export async function refreshOrganizationTotals(db: Db, organizationIds?: string[] | null): Promise<void> {
  const only = organizationIds && organizationIds.length > 0 ? organizationIds : null;
  await db.transaction(async (tx) => {
    const ledger = tx
      .select({
        organizationId: sql<string>`${pp.recipientOrganizationId}`.as("ledger_organization_id"),
        totalRaisedCents: sql<number>`sum(case when ${txns.status} <> 'succeeded' then 0 when ${txns.transactionType} = 'refund' then -${txns.amountCents} else ${txns.amountCents} end)::bigint`.as(
          "ledger_raised_cents",
        ),
        totalBackersCount: sql<number>`count(distinct case when ${txns.status} = 'succeeded' and ${txns.transactionType} in ('send_now_charge', 'send_later_charge') then ${pp.backerId} else null end)::integer`.as(
          "ledger_backers_count",
        ),
      })
      .from(pp)
      .leftJoin(txns, eq(txns.pledgeId, pp.id))
      .where(and(isNotNull(pp.recipientOrganizationId), only ? inArray(pp.recipientOrganizationId, only) : undefined))
      .groupBy(pp.recipientOrganizationId)
      .as("ledger");

    await tx
      .update(vo)
      .set({
        totalRaisedCents: sql`coalesce(${ledger.totalRaisedCents}, 0)`,
        totalBackersCount: sql`coalesce(${ledger.totalBackersCount}, 0)`,
        updatedAt: sql`now()`,
      })
      .from(ledger)
      .where(and(eq(vo.id, ledger.organizationId), only ? inArray(vo.id, only) : undefined));

    await tx
      .update(vo)
      .set({ totalRaisedCents: 0, totalBackersCount: 0, updatedAt: sql`now()` })
      .where(
        and(
          only ? inArray(vo.id, only) : undefined,
          notExists(tx.select({ one: sql`1` }).from(pp).where(eq(pp.recipientOrganizationId, vo.id))),
        ),
      );
  });
}
