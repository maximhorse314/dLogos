// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, count, eq } from "drizzle-orm";
import { nominationSignatures } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationCounts, NominationSubject } from "@/services/nominations/types";

/**
 * The live numbers of one nomination: how many signatures it has, public or not (the same
 * figure the page's core bundle reports). Read per request, never cached, so the page's
 * count lines are current while the rest of the page is a saved copy. Pledge totals are
 * not here: the pledge totals are `services/pledges` (`getPublicPledgeStats`).
 */
export async function getNominationCounts(db: Db, subject: NominationSubject): Promise<NominationCounts> {
  const rows = await db
    .select({ signatureCount: count() })
    .from(nominationSignatures)
    .where(
      and(
        eq(nominationSignatures.podcastId, subject.podcastId),
        eq(nominationSignatures.nomineeProfileId, subject.nomineeProfileId),
      ),
    );
  return { signatureCount: Number(rows[0]?.signatureCount ?? 0) };
}
