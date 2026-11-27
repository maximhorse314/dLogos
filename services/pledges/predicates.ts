import { and, eq, exists, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import {
  nominationEpisodeConfirmations as confirmations,
  nominationPledgeClosures as closures,
  podcastNominationMetadata as meta,
  podcastPledges,
  podcastPledgeTransactions,
  podcasts,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { nominationPledgeEnabled, PLEDGE_DEFAULT_ON } from "@/services/nominations/pageShared";

/**
 * The pledge predicates, one each, as SQL fragments over `podcast_pledges` (pillar 5: no read
 * inlines its own). Each mirrors its SQL function verbatim (`supabase/migrations`, latest
 * definition); the parity tests run both on the same rows.
 */

type PledgeColumns = { status: PgColumn; conditionalStatus: PgColumn; isPublic: PgColumn; id: PgColumn };

/** `pledge_counts_publicly`: money a public total may count (private and declined-but-curable included). */
export const COUNTS_PUBLICLY = ["active", "scheduled_for_charge", "charging", "charged", "failed"] as const;
/** `pledge_on_leaderboard`: a pledge that may NAME its backer (public, live or charged). */
export const ON_LEADERBOARD = ["active", "scheduled_for_charge", "charging", "charged"] as const;

export function countsPublicly(p: PledgeColumns = podcastPledges): SQL {
  return and(eq(p.status, "confirmed"), inArray(p.conditionalStatus, [...COUNTS_PUBLICLY]))!;
}

export function onLeaderboard(p: PledgeColumns = podcastPledges): SQL {
  return and(eq(p.isPublic, true), eq(p.status, "confirmed"), inArray(p.conditionalStatus, [...ON_LEADERBOARD]))!;
}

/** `pledge_freezes_beneficiary`: a pledge that pins its cause (live, charged, refunded, or any money moved). */
export function freezesBeneficiary(p: PledgeColumns = podcastPledges): SQL {
  return or(
    and(eq(p.status, "confirmed"), inArray(p.conditionalStatus, ["active", "scheduled_for_charge", "charging", "failed"])),
    inArray(p.conditionalStatus, ["charged", "refunded"]),
    eq(p.status, "refunded"),
    exists(
      sql`(select 1 from ${podcastPledgeTransactions} where ${podcastPledgeTransactions.pledgeId} = ${p.id} and ${podcastPledgeTransactions.status} = 'succeeded')`,
    ),
  )!;
}

/** A nominee column matching a nominee id, where a null id matches only null (the SQL `(x IS NULL AND col IS NULL) OR col = x`). */
export function sameNominee(column: PgColumn, nomineeProfileId: string | null): SQL {
  return nomineeProfileId === null ? isNull(column) : eq(column, nomineeProfileId);
}

/** `nomination_episode_confirmed` as a fragment, for a guarded write's own WHERE. */
export function episodeConfirmedSql(podcastId: string, nomineeProfileId: string | null): SQL {
  return exists(
    sql`(select 1 from ${confirmations} where ${confirmations.podcastId} = ${podcastId} and ${confirmations.revokedAt} is null and ${
      nomineeProfileId === null ? sql`${confirmations.nomineeProfileId} is null` : sql`${confirmations.nomineeProfileId} = ${nomineeProfileId}`
    })`,
  );
}

/** `nomination_episode_confirmed`: an unrevoked episode confirmation for exactly this nominee. THE fact a charge reads. */
export async function isNominationEpisodeConfirmed(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string | null }): Promise<boolean> {
  const rows = await db
    .select({ id: confirmations.id })
    .from(confirmations)
    .where(and(eq(confirmations.podcastId, podcastId), isNull(confirmations.revokedAt), sameNominee(confirmations.nomineeProfileId, nomineeProfileId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * `nomination_pledging_closed`: an unreopened closure for the whole show or for this nominee. A read
 * error propagates (fail closed: no pledge is drafted against a nomination nobody could check).
 */
export async function isNominationPledgingClosed(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string | null }): Promise<boolean> {
  const rows = await db
    .select({ id: closures.id })
    .from(closures)
    .where(
      and(
        eq(closures.podcastId, podcastId),
        isNull(closures.reopenedAt),
        nomineeProfileId === null ? isNull(closures.nomineeProfileId) : or(isNull(closures.nomineeProfileId), eq(closures.nomineeProfileId, nomineeProfileId)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * `nomination_pledge_enabled`: the nomination's own override, else the show's switch when it is a
 * JSON boolean, else `app_configs.pledge_enabled_by_default` (exactly `'true'`). One read.
 */
export async function isNominationPledgeEnabled(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string | null }): Promise<boolean> {
  const override =
    nomineeProfileId === null
      ? sql<boolean | null>`null::boolean`
      : sql<boolean | null>`(select ${meta.pledgeEnabled} from ${meta} where ${meta.podcastId} = ${podcastId} and ${meta.nomineeProfileId} = ${nomineeProfileId} limit 1)`;
  const rows = await db
    .select({ override, podcastConfig: sql<unknown>`(select ${podcasts.pageConfig} from ${podcasts} where ${podcasts.id} = ${podcastId})`, defaultOn: PLEDGE_DEFAULT_ON })
    .from(sql`(select 1) as one`);
  const row = rows[0];
  return nominationPledgeEnabled(row?.override ?? null, row?.podcastConfig ?? null, row?.defaultOn ?? false);
}
