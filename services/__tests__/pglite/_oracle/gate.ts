// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, eq, sql } from "drizzle-orm";
import { nominationSignatures, podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationGate, NominationPair } from "@/services/nominations/types";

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
