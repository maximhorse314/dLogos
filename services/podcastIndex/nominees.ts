import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures } from "@/db/schema";

const RECENT_SIGNATURES = 1000;
export const TOP_NOMINEES = 25;

/**
 * The people fans vote onto a show, most-voted first over its most recent signatures: Deepgram's
 * keyterms and the speaker candidates both start from them.
 */
export async function topNomineeIds(db: Db, { podcastId }: { podcastId: string }): Promise<string[]> {
  const rows = await db
    .select({ nominee: nominationSignatures.nomineeProfileId })
    .from(nominationSignatures)
    .where(eq(nominationSignatures.podcastId, podcastId))
    .orderBy(desc(nominationSignatures.createdAt))
    .limit(RECENT_SIGNATURES);
  const counts = new Map<string, number>();
  for (const { nominee } of rows) if (nominee) counts.set(nominee, (counts.get(nominee) ?? 0) + 1);
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_NOMINEES)
    .map(([id]) => id);
}
