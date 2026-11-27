import { and, eq, gt, sql } from "drizzle-orm";
import { webPeopleSearches } from "@/db/schema";
import type { Db } from "@/db/client";
import type { CachedWebPerson, WebSearchProvider } from "./types";

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The cache key: lowercased, trimmed, no leading `@`, single spaces. */
export function normalizeQuery(q: string): string {
  return q.toLowerCase().trim().replace(/^@/, "").replace(/\s+/g, " ");
}

export interface CacheRow {
  id: string;
  query_normalized: string;
  provider: WebSearchProvider;
  results: CachedWebPerson[];
  expires_at: string;
}

const columns = {
  id: webPeopleSearches.id,
  query_normalized: webPeopleSearches.queryNormalized,
  provider: webPeopleSearches.provider,
  results: webPeopleSearches.results,
  expires_at: webPeopleSearches.expiresAt,
};

/** An unexpired cached result for the query, its hit counted (best-effort: a failed count never fails the read). */
export async function readCache(db: Db, qn: string): Promise<CacheRow | null> {
  const [row] = await db
    .select(columns)
    .from(webPeopleSearches)
    .where(and(eq(webPeopleSearches.queryNormalized, qn), gt(webPeopleSearches.expiresAt, sql`now()`)))
    .limit(1);
  if (!row) return null;
  await db
    .update(webPeopleSearches)
    .set({ hitCount: sql`${webPeopleSearches.hitCount} + 1`, lastHitAt: sql`now()` })
    .where(eq(webPeopleSearches.id, row.id))
    .catch(() => undefined);
  return row as CacheRow;
}

/** One cached search by id (a pick re-reads the search it came from), expired or not. */
export async function readSearch(db: Db, id: string): Promise<CacheRow | null> {
  const [row] = await db.select(columns).from(webPeopleSearches).where(eq(webPeopleSearches.id, id)).limit(1);
  return (row as CacheRow | undefined) ?? null;
}

/**
 * Upsert on query_normalized. created_at is ALWAYS re-stamped: it means "when this result set was
 * generated", which makes rows-created-today the daily LLM-call meter (spec §9).
 */
export async function writeCache(db: Db, qn: string, provider: WebSearchProvider, results: CachedWebPerson[]): Promise<CacheRow> {
  const now = new Date();
  const values = { provider, results, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + CACHE_TTL_MS).toISOString() };
  const [row] = await db
    .insert(webPeopleSearches)
    .values({ queryNormalized: qn, ...values })
    .onConflictDoUpdate({ target: webPeopleSearches.queryNormalized, set: values })
    .returning(columns);
  return row as CacheRow;
}
