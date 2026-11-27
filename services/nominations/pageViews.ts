import { sql } from "drizzle-orm";
import { podcastNominationMetadata as meta } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationSubject } from "./types";

/**
 * One more view of a nomination page (`podcast_nomination_metadata.page_views_count`), creating
 * the metadata row on the first. Keyed on the pair's ids, so an X-less nominee's page counts too
 * (the retired `increment_nomination_page_views` RPC keyed on the handle). Returns the new count.
 */
export async function recordPageView(db: Db, input: { pair: NominationSubject }): Promise<{ count: number }> {
  const [row] = await db
    .insert(meta)
    .values({ podcastId: input.pair.podcastId, nomineeProfileId: input.pair.nomineeProfileId, pageViewsCount: 1 })
    .onConflictDoUpdate({
      target: [meta.podcastId, meta.nomineeProfileId],
      set: { pageViewsCount: sql`${meta.pageViewsCount} + 1`, updatedAt: sql`now()` },
    })
    .returning({ count: meta.pageViewsCount });
  return { count: Number(row?.count ?? 1) };
}
