import { and, eq, sql } from "drizzle-orm";
import { nominationSignatures, podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields } from "@/db/bundle";
import type { PgColumn } from "drizzle-orm/pg-core";
import { jsonFlag, nominationPledgeEnabled, PLEDGE_DEFAULT_ON } from "./pageShared";
import type { NominationGate, NominationIds, NominationKeys, NominationPair, PairGate } from "./types";

/**
 * The nomination behind a (podcast slug, nominee slug) pair, in one round trip: both slugs, the
 * signature count and the page's hidden flag. `null` is a genuine 404 (an unknown slug, or
 * no signature for the pair), which is exactly when the page's core bundle is null too.
 */
export async function getNominationGate(db: Db, pair: NominationPair): Promise<NominationGate | null> {
  const rows = await db
    .select({
      podcastId: podcasts.id,
      podcastName: podcasts.name,
      nomineeProfileId: profiles.id,
      nomineeFirstName: profiles.firstName,
      nomineeLastName: profiles.lastName,
      nomineeXHandle: profiles.xHandle,
      signatureCount: sql<number>`(select count(*)::int from ${nominationSignatures} where ${and(
        eq(nominationSignatures.podcastId, podcasts.id),
        eq(nominationSignatures.nomineeProfileId, profiles.id),
      )})`,
      pageConfig: sql<{ hidden?: boolean } | null>`(select ${podcastNominationMetadata.pageConfig} from ${podcastNominationMetadata} where ${and(
        eq(podcastNominationMetadata.podcastId, podcasts.id),
        eq(podcastNominationMetadata.nomineeProfileId, profiles.id),
      )} limit 1)`,
    })
    .from(podcasts)
    .innerJoin(profiles, eq(profiles.slug, pair.nomineeSlug))
    .where(eq(podcasts.slug, pair.podcastSlug))
    .limit(1);

  const row = rows[0];
  if (!row || Number(row.signatureCount) === 0) return null;
  return {
    podcastId: row.podcastId,
    nomineeProfileId: row.nomineeProfileId,
    hidden: row.pageConfig?.hidden === true,
    podcastName: row.podcastName ?? null,
    nomineeFirstName: row.nomineeFirstName ?? null,
    nomineeLastName: row.nomineeLastName ?? null,
    nomineeXHandle: row.nomineeXHandle ?? null,
    signatureCount: Number(row.signatureCount),
  };
}

/**
 * THE PAIR'S GATE BY IDS (builder, `db/bundle.ts`): one row when the pair has a nomination (a
 * signature), with what a swap re-decides on the server: the page's hidden flag and the show's money
 * switches. A Server Action that holds the page's ids adds it as a `jsonOne` column of its own list
 * statement (`services/nominations/swaps.ts`), so the gate costs no round trip of its own.
 */
export function pairGateQuery(db: Db, ids: NominationKeys) {
  const pair = (podcastId: PgColumn, nomineeId: PgColumn) =>
    and(eq(podcastId, ids.podcastId), eq(nomineeId, ids.nomineeProfileId));
  return db
    .select(
      jsonFields({
        podcastId: podcasts.id,
        nomineeProfileId: sql`${ids.nomineeProfileId}::uuid`,
        podcastConfig: podcasts.pageConfig,
        pageConfig: podcastNominationMetadata.pageConfig,
        pledgeOverride: podcastNominationMetadata.pledgeEnabled,
        pledgeDefaultOn: PLEDGE_DEFAULT_ON,
      }),
    )
    .from(podcasts)
    .leftJoin(podcastNominationMetadata, pair(podcastNominationMetadata.podcastId, podcastNominationMetadata.nomineeProfileId))
    .where(and(eq(podcasts.id, ids.podcastId), sql`exists (select 1 from ${nominationSignatures} where ${pair(nominationSignatures.podcastId, nominationSignatures.nomineeProfileId)})`))
    .limit(1);
}

export type PairGateRaw = { podcastId: string; nomineeProfileId: string; podcastConfig: unknown; pageConfig: unknown; pledgeOverride: unknown; pledgeDefaultOn: unknown };

/** A gate row (awaited, or a `jsonOne` column) as the swap decides from it; null: no nomination for the pair. */
export function toPairGate(raw: Partial<PairGateRaw> | null | undefined): PairGate | null {
  if (!raw) return null;
  const config = (raw.podcastConfig ?? null) as { boost_enabled?: unknown } | null;
  return {
    ids: { podcastId: raw.podcastId as string, nomineeProfileId: raw.nomineeProfileId as string },
    hidden: (raw.pageConfig as { hidden?: unknown } | null)?.hidden === true,
    podcastConfig: config,
    pageConfig: raw.pageConfig ?? null,
    moneyFlagGates: { boosted: jsonFlag(config?.boost_enabled) !== false, pledged: nominationPledgeEnabled(raw.pledgeOverride, raw.podcastConfig, raw.pledgeDefaultOn) },
  };
}

/** The pair's gate alone (`pairGateQuery`): one statement. */
export async function getPairGate(db: Db, ids: NominationIds): Promise<PairGate | null> {
  const [raw] = await pairGateQuery(db, ids);
  return toPairGate(raw as PairGateRaw);
}
