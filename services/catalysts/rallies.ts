import { and, count, eq, sql } from "drizzle-orm";
import { runBundle } from "@/db/bundle";
import type { Db } from "@/db/client";
import { nominationCatalystRallies as rallies, nominationCatalysts as nc } from "@/db/schema";
import { AppError } from "@/lib/errors";

/**
 * RALLIES: a fan's anonymous "I'm with them" behind a nomination's Key Catalyst, one per browser
 * (`dedupeKey`). The catalyst must belong to the podcast the page names (defense in depth).
 */

async function assertCatalyst(db: Db, podcastId: string, catalystId: string): Promise<void> {
  const [row] = await db.select({ id: nc.id }).from(nc).where(and(eq(nc.id, catalystId), eq(nc.podcastId, podcastId))).limit(1);
  if (!row) throw new AppError("catalyst_not_found");
}

const countOf = async (db: Db, catalystId: string) => (await db.select({ n: count() }).from(rallies).where(eq(rallies.catalystId, catalystId)))[0]?.n ?? 0;

/** The catalyst's rally count. */
export async function getRallyCount(db: Db, input: { podcastId: string; catalystId: string }): Promise<{ rallyCount: number }> {
  await assertCatalyst(db, input.podcastId, input.catalystId);
  return { rallyCount: await countOf(db, input.catalystId) };
}

/**
 * One rally, and the new count, in ONE statement: the catalyst checked against the page's podcast,
 * the rally inserted only behind it (`on conflict do nothing`: the same browser again is a no-op, not
 * an error), and the count. The count's subquery reads the statement's snapshot, from before the
 * insert, so a new rally adds itself.
 */
export async function recordRally(db: Db, input: { podcastId: string; catalystId: string; dedupeKey: string }): Promise<{ rallyCount: number; isNew: boolean }> {
  const catalyst = db.$with("catalyst").as(db.select({ id: nc.id }).from(nc).where(and(eq(nc.id, input.catalystId), eq(nc.podcastId, input.podcastId))));
  const added = db.$with("added").as(
    db
      .insert(rallies)
      // Every column, in the table's order (an insert … select): the id and the time are the table's defaults.
      .select((qb) => qb.select({ id: sql`gen_random_uuid()`.as("id"), catalystId: catalyst.id, dedupeKey: sql`${input.dedupeKey}::text`.as("dedupe_key"), createdAt: sql`now()`.as("created_at") }).from(catalyst))
      .onConflictDoNothing({ target: [rallies.catalystId, rallies.dedupeKey] })
      .returning({ id: rallies.id }),
  );
  const row = await runBundle(
    db,
    {
      found: sql<boolean>`exists (select 1 from ${catalyst})`,
      added: sql<number>`(select count(*)::int from ${added})`,
      before: sql<number>`(select count(*)::int from ${rallies} where ${rallies.catalystId} = ${input.catalystId})`,
    },
    [catalyst, added],
  );
  if (!row?.found) throw new AppError("catalyst_not_found");
  return { rallyCount: Number(row.before) + Number(row.added), isNew: Number(row.added) > 0 };
}
