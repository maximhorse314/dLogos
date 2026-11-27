import { and, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { nominationEpisodeConfirmations as confirmations, nominationPledgeClosures as closures, podcastPledges as pp } from "@/db/schema";
import type { Db } from "@/db/client";
import { parseNominationKey } from "@/lib/pledging/server";
import { cancelPendingPledgeReminders, restorePendingPledgeReminders } from "./communications";
import { insertPledgeEvent } from "./events";
import { stagePledgesForConfirmedEpisode } from "./lifecycle";
import { pledgeRefusal } from "./refusal";
import { iso } from "@/services/discovery/rows";
import { nowIso, pgErrorCode, UNIQUE_VIOLATION } from "./rows";

/**
 * P4: EPISODE CONFIRMATION IS A FACT, NOT A PLEDGE WRITE. `nomination_episode_confirmations` is the
 * attestation and the claim requires THE FACT, never the marker; `scheduled_for_charge` survives as
 * an operator-visible staging marker derived by `stagePledgesForConfirmedEpisode` (idempotent).
 * Closures (R1) are their own table: a prohibition that inherits show-wide.
 */

const nominee = (column: PgColumn, nomineeProfileId: string | null): SQL => (nomineeProfileId === null ? isNull(column) : eq(column, nomineeProfileId));

/** The pledges on one nomination, confirmed and in these conditional states. */
async function pledgesForNomination(db: Db, podcastId: string, nomineeProfileId: string | null, conditionalStatuses: string[]): Promise<string[]> {
  const rows = await db
    .select({ id: pp.id })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.status, "confirmed"), inArray(pp.conditionalStatus, conditionalStatuses), nominee(pp.nomineeProfileId, nomineeProfileId)));
  return rows.map((r) => r.id);
}

export interface EpisodeConfirmationResult {
  confirmationId: string;
  stagedCount: number;
  /** The pledges now carrying the staging marker. */
  pledgeIds: string[];
}

/**
 * Confirm the episode for a nomination. FACT FIRST: the attestation is the authority, so it is
 * written before anything derived from it (a failed staging is fixed by re-running; the reverse
 * order would stage charges nothing attests to). A second live confirmation is a refusal
 * (`episode_already_confirmed`), not a failure. The three derived columns, the events and the
 * retirement of the window emails are bookkeeping after the fact: logged, never thrown.
 */
export async function confirmEpisodeForNomination(db: Db, input: { nominationKey: string; episodeUrl: string; adminProfileId: string | null }): Promise<EpisodeConfirmationResult> {
  const { podcastId, nomineeProfileId } = parseNominationKey(input.nominationKey);
  let confirmationId: string;
  try {
    const [row] = await db.insert(confirmations).values({ podcastId, nomineeProfileId, episodeUrl: input.episodeUrl, confirmedBy: input.adminProfileId }).returning({ id: confirmations.id });
    confirmationId = row.id;
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) throw pledgeRefusal("episode_already_confirmed", { nominationKey: input.nominationKey });
    throw error;
  }

  const stagedCount = await stagePledgesForConfirmedEpisode(db, { podcastId, nomineeProfileId });
  const pledgeIds = await pledgesForNomination(db, podcastId, nomineeProfileId, ["scheduled_for_charge"]);
  if (pledgeIds.length > 0) {
    const verifiedAt = nowIso();
    try {
      await db.update(pp).set({ releaseVerifiedAt: verifiedAt, releaseVerifiedBy: input.adminProfileId, episodeUrl: input.episodeUrl, updatedAt: verifiedAt }).where(inArray(pp.id, pledgeIds));
    } catch (derivedError) {
      console.error("Episode confirmed and pledges staged, but the derived columns were not written:", { nominationKey: input.nominationKey, derivedError });
    }
    for (const pledgeId of pledgeIds) {
      try {
        await insertPledgeEvent(db, {
          pledgeId,
          eventType: "release_verified",
          description: "Episode release was confirmed by an admin.",
          actorType: "admin",
          actorId: input.adminProfileId,
          payload: { episode_url: input.episodeUrl, confirmation_id: confirmationId },
        });
      } catch (eventError) {
        console.error("Episode confirmed but its event was not recorded:", { pledgeId, eventError });
      }
      // The pledge is heading for a charge, not a renewal: its window emails stop being true.
      await cancelPendingPledgeReminders(db, pledgeId, "episode_confirmed");
    }
  }
  return { confirmationId, stagedCount, pledgeIds };
}

/**
 * Withdraw a confirmation (`revoked_at` is the one legal mutation, enforced by a trigger). It does
 * not rewrite pledges out of `scheduled_for_charge`: the claim requires the FACT, so the marker is
 * inert the moment this returns. The counter-event goes on every open pledge, and the window emails
 * the confirmation retired come back (they are true again).
 */
export async function unconfirmEpisodeForNomination(db: Db, input: { nominationKey: string; reason: string; adminProfileId: string | null }) {
  const { podcastId, nomineeProfileId } = parseNominationKey(input.nominationKey);
  const [confirmation] = await db
    .select({ id: confirmations.id })
    .from(confirmations)
    .where(and(eq(confirmations.podcastId, podcastId), isNull(confirmations.revokedAt), nominee(confirmations.nomineeProfileId, nomineeProfileId)))
    .limit(1);
  if (!confirmation) return { revokedConfirmationId: null, stillStagedCount: 0, affectedPledgeIds: [] as string[], restoredReminderCount: 0 };

  const revokedAt = nowIso();
  await db.update(confirmations).set({ revokedAt, revokedBy: input.adminProfileId, revocationReason: input.reason, updatedAt: revokedAt }).where(eq(confirmations.id, confirmation.id));

  let stillStagedCount = 0;
  try {
    const [row] = await db
      .select({ n: count() })
      .from(pp)
      .where(and(eq(pp.podcastId, podcastId), eq(pp.status, "confirmed"), eq(pp.conditionalStatus, "scheduled_for_charge"), nominee(pp.nomineeProfileId, nomineeProfileId)));
    stillStagedCount = Number(row?.n ?? 0);
  } catch (countError) {
    console.error("Episode confirmation withdrawn but the staged count could not be read:", { nominationKey: input.nominationKey, countError });
  }

  const affected = await pledgesForNomination(db, podcastId, nomineeProfileId, ["active", "scheduled_for_charge", "failed"]);
  let restoredReminderCount = 0;
  for (const pledgeId of affected) {
    try {
      await insertPledgeEvent(db, {
        pledgeId,
        eventType: "release_verified",
        description: "An admin withdrew this nomination's episode confirmation.",
        actorType: "admin",
        actorId: input.adminProfileId,
        payload: { withdrawn: true, reason: input.reason, confirmation_id: confirmation.id },
      });
    } catch (eventError) {
      console.error("Episode confirmation withdrawn but its event was not recorded:", { pledgeId, eventError });
    }
    try {
      restoredReminderCount += await restorePendingPledgeReminders(db, pledgeId);
    } catch (restoreError) {
      console.error("Episode confirmation withdrawn but dormant reminders were not restored:", { pledgeId, restoreError });
    }
  }
  return { revokedConfirmationId: confirmation.id, stillStagedCount, affectedPledgeIds: affected, restoredReminderCount };
}

/**
 * The live closure row for a nomination, for the writers that quote its REASON: the nomination's
 * own in preference to the show-wide one (the more specific truth to tell a fan). Null when open.
 */
export async function activeNominationClosure(db: Db, podcastId: string, nomineeProfileId: string | null): Promise<{ id: string; reason: string; closed_at: string; nominee_profile_id: string | null } | null> {
  const rows = await db
    .select({ id: closures.id, reason: closures.reason, closedAt: closures.closedAt, nomineeProfileId: closures.nomineeProfileId })
    .from(closures)
    .where(and(eq(closures.podcastId, podcastId), isNull(closures.reopenedAt)))
    .orderBy(desc(closures.nomineeProfileId));
  const shaped = rows.map((r) => ({ id: r.id, reason: r.reason, closed_at: iso(r.closedAt) ?? r.closedAt, nominee_profile_id: r.nomineeProfileId }));
  return shaped.find((r) => r.nominee_profile_id === nomineeProfileId) ?? shaped.find((r) => r.nominee_profile_id === null) ?? null;
}
