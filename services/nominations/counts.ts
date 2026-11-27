import { and, eq, sql } from "drizzle-orm";
import { nominationSignatures } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationCounts, NominationIds, NominationKeys } from "./types";

/**
 * THE SIGNATURE COUNT RULE (builder, `db/bundle.ts`): how many signatures a nomination has, public or
 * not (the same figure the page's core bundle reports), as one `count` column. A bundle reads it as a
 * scalar subquery.
 */
export function signatureCountQuery(db: Db, ids: NominationKeys) {
  return db
    .select({ count: sql<number>`count(*)::int`.as("count") })
    .from(nominationSignatures)
    .where(and(eq(nominationSignatures.podcastId, ids.podcastId), eq(nominationSignatures.nomineeProfileId, ids.nomineeProfileId)));
}

/**
 * The live numbers of one nomination (`signatureCountQuery`): one statement. Read per request, never
 * cached, so the page's count lines are current while the rest of the page is a saved copy. Pledge
 * totals are not here: they are `services/pledges` (`getPublicPledgeStats`).
 */
export async function getNominationCounts(db: Db, ids: NominationIds): Promise<NominationCounts> {
  const [row] = await signatureCountQuery(db, ids);
  return { signatureCount: Number(row?.count ?? 0) };
}
