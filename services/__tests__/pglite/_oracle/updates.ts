// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, count, desc, eq } from "drizzle-orm";
import { nominationUpdates as nu } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationSubject, NominationUpdate, NominationUpdatesPage } from "@/services/nominations/types";

const COLUMNS = { id: nu.id, podcastId: nu.podcastId, title: nu.title, content: nu.content, createdAt: nu.createdAt, updatedAt: nu.updatedAt };

const inPair = (pair: NominationSubject) => and(eq(nu.podcastId, pair.podcastId), eq(nu.nomineeProfileId, pair.nomineeProfileId));

function toUpdate(row: { id: string; podcastId: string; title: string | null; content: string; createdAt: string | null; updatedAt: string | null }): NominationUpdate {
  return { id: row.id, podcast_id: row.podcastId, title: row.title ?? "", content: row.content, created_at: row.createdAt ?? "", updated_at: row.updatedAt ?? "" };
}

const MAX_LIMIT = 250;

/** A nomination's updates, newest first: the first `limit` (at most 250) and how many there are. */
export async function listNominationUpdates(db: Db, input: { pair: NominationSubject; limit?: number }): Promise<NominationUpdatesPage> {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? MAX_LIMIT)), MAX_LIMIT);
  const [rows, [total]] = await Promise.all([
    db.select(COLUMNS).from(nu).where(inPair(input.pair)).orderBy(desc(nu.createdAt), desc(nu.id)).limit(limit),
    db.select({ n: count() }).from(nu).where(inPair(input.pair)),
  ]);
  return { updates: rows.map(toUpdate), total: Number(total?.n ?? 0) };
}
