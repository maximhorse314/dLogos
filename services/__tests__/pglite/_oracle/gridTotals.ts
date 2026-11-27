// FROZEN ORACLE (2026-10-21): the grids' money rows as they were read before their builders
// (`listNominationPledgeTotals`, `listPaidBoostRows` at c5fd003dc). See gridTotals.pglite.ts.
import { and, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nominationBoosts as nb, podcastPledges as pp, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { countsPublicly } from "@/services/pledges/predicates";

const num = (value: unknown) => Number(value ?? 0);

export async function listNominationPledgeTotals(db: Db, { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] }) {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const nominee = alias(profiles, "nom");
  const rows = await db
    .select({
      podcastId: pp.podcastId,
      nomineeProfileId: pp.nomineeProfileId,
      nomineeSlug: sql<string | null>`max(${nominee.slug})`,
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .where(
      and(
        countsPublicly(),
        podcastIds.length > 0 ? inArray(pp.podcastId, podcastIds) : undefined,
        nomineeProfileIds.length > 0 ? inArray(pp.nomineeProfileId, nomineeProfileIds) : undefined,
      ),
    )
    .groupBy(pp.podcastId, pp.nomineeProfileId);
  return rows.map((r) => ({
    podcast_id: r.podcastId,
    nominee_profile_id: r.nomineeProfileId,
    nominee_slug: r.nomineeSlug,
    total_amount_cents: num(r.total),
    backer_count: num(r.backers),
  }));
}

export async function listPaidBoostRows(db: Db, { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] }) {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const rows = await db
    .select({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, profileId: nb.profileId })
    .from(nb)
    .where(and(eq(nb.status, "paid"), podcastIds.length > 0 ? inArray(nb.podcastId, podcastIds) : inArray(nb.nomineeProfileId, nomineeProfileIds)))
    .limit(5000);
  return rows.map((r) => ({ podcast_id: r.podcastId, nominee_profile_id: r.nomineeProfileId, x_handle: r.xHandle, amount_cents: r.amountCents, profile_id: r.profileId }));
}
