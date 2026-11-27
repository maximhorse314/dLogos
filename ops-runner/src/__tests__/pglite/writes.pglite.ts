// The Admin Write API's executor (services/writes/execute.ts) against real SQL: DEMO_MODE makes
// `getDb()` the app's PGlite database. Each action as PostgREST ran it: insert, upsert (merge or
// ignore duplicates, on a named conflict target), update and delete by match, the page_config
// merge, and a database error reported in the result, never thrown.
process.env.DEMO_MODE = "1";
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { nominationCatalysts, podcasts, profiles } from "@/db/schema";
import { getDb } from "../../db";
import { executeOperation } from "../../services/writes/execute";

const SHOW = "00000000-0000-4000-9700-000000000001";
const GUEST = "00000000-0000-4000-9700-000000000002";

async function seed() {
  const db = await getDb();
  await db.insert(podcasts).values({ id: SHOW, name: "Writes Show", slug: "writes-show-ws0001", pageConfig: { keep: 1, similar_pods: [] } }).onConflictDoNothing();
  await db.insert(profiles).values({ id: GUEST, slug: "writes-guest-ws0002", firstName: "Wren", profileType: "reserved" }).onConflictDoNothing();
  return db;
}

const catalyst = (name: string, comment = "c") => ({ podcast_id: SHOW, nominee_profile_id: GUEST, name, comment, display_order: 0 });

test("insert, then upsert on the named conflict target: ignore duplicates or take the new values", async () => {
  const db = await seed();
  assert.deepEqual(await executeOperation({ table: "nomination_catalysts", action: "insert", rows: [catalyst("Ann"), catalyst("Bo")] }), { table: "nomination_catalysts", action: "insert", items_affected: 2 });

  const ignored = await executeOperation({ table: "nomination_catalysts", action: "upsert", rows: [catalyst("Ann", "new"), catalyst("Cy")], onConflict: "podcast_id,nominee_profile_id,name", ignoreDuplicates: true });
  assert.equal(ignored.items_affected, 1);
  const [ann] = await db.select().from(nominationCatalysts).where(eq(nominationCatalysts.name, "Ann"));
  assert.equal(ann.comment, "c");

  const merged = await executeOperation({ table: "nomination_catalysts", action: "upsert", rows: [catalyst("Ann", "merged")], onConflict: "podcast_id,nominee_profile_id,name" });
  assert.equal(merged.error, undefined);
  const [again] = await db.select().from(nominationCatalysts).where(eq(nominationCatalysts.name, "Ann"));
  assert.equal(again.comment, "merged");
});

test("update and delete by match count the rows they touched", async () => {
  await seed();
  const updated = await executeOperation({ table: "nomination_catalysts", action: "update", values: { comment: "edited" }, match: { podcast_id: SHOW, name: "Bo" } });
  assert.equal(updated.items_affected, 1);
  const deleted = await executeOperation({ table: "nomination_catalysts", action: "delete", match: { podcast_id: SHOW, name: "Cy" } });
  assert.equal(deleted.items_affected, 1);
  assert.equal((await executeOperation({ table: "nomination_catalysts", action: "delete", match: { name: "Nobody" } })).items_affected, 0);
});

test("merge shallow-merges the patch into page_config and keeps the other keys", async () => {
  const db = await seed();
  const out = await executeOperation({ table: "podcasts", action: "merge", patch: { similar_pods: [{ slug: "x" }] }, match: { id: SHOW } });
  assert.equal(out.items_affected, 1);
  const [row] = await db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, SHOW));
  assert.deepEqual(row.pageConfig, { keep: 1, similar_pods: [{ slug: "x" }] });
});

test("a database error comes back in the result as the database's own message", async () => {
  await seed();
  const out = await executeOperation({ table: "nomination_catalysts", action: "insert", rows: [{ ...catalyst("Orphan"), podcast_id: "00000000-0000-4000-9700-0000000000ff" }] });
  assert.equal(out.items_affected, 0);
  assert.match(out.error ?? "", /foreign key/);
  assert.doesNotMatch(out.error ?? "", /Failed query/);
});
