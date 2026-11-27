// `profiles.enrichProfileFromX` on PGlite (the `profile.xHandleSet` side effect, the port of the
// `x-profile-fetcher` edge function): a known follower count sets only the node type; else X fills
// the follower count, the node type and the empty fields, never what was typed. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { profiles } from "@/db/schema";
import { enrichProfileFromX } from "@/services/profiles";
import type { XProfile } from "@/services/xProfiles";

async function person(over: Partial<typeof profiles.$inferInsert> = {}) {
  const db = await getDemoDb();
  const tag = randomUUID().slice(0, 8);
  const [row] = await db.insert(profiles).values({ slug: `p-${tag}`, xHandle: `@p${tag}`, profileType: "reserved", nodeType: "fan", ...over }).returning({ id: profiles.id, xHandle: profiles.xHandle });
  return { db, id: row.id, handle: row.xHandle! };
}
const read = async (db: Awaited<ReturnType<typeof getDemoDb>>, id: string) =>
  (await db.select({ followers: profiles.xFollowerCount, nodeType: profiles.nodeType, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio, imageUrl: profiles.imageUrl }).from(profiles).where(eq(profiles.id, id)))[0];
const xOf = (handle: string, followers: number): XProfile => ({ handle, id: "1", name: "Ada Lovelace", bio: "Analyst", avatarUrl: "https://pbs.twimg.com/a.jpg", followers });

test("a follower count on the row: only the node type, and X is never asked", async () => {
  const { db, id } = await person({ xFollowerCount: 25_000 });
  const lookUp = async () => assert.fail("X asked");
  assert.deepEqual(await enrichProfileFromX(db, { profileId: id, deps: { lookUp, storePhoto: async (u) => u } }), { status: "known", followers: 25_000, nodeType: "kol" });
  assert.equal((await read(db, id)).nodeType, "kol");
});

test("X fills the follower count, the node type and the empty fields; typed fields stay", async () => {
  const { db, id, handle } = await person({ bio: "Typed bio" });
  const out = await enrichProfileFromX(db, { profileId: id, deps: { lookUp: async (h) => (assert.equal(h, handle), xOf(h, 12_000)), storePhoto: async () => "https://stored/a.jpg" } });
  assert.deepEqual(out, { status: "updated", followers: 12_000, nodeType: "kol" });
  assert.deepEqual(await read(db, id), { followers: 12_000, nodeType: "kol", firstName: "Ada", lastName: "Lovelace", bio: "Typed bio", imageUrl: "https://stored/a.jpg" });
});

test("no X account, no lookup allowed, no handle: nothing written", async () => {
  const { db, id } = await person();
  assert.deepEqual(await enrichProfileFromX(db, { profileId: id, deps: { lookUp: async () => null, storePhoto: async (u) => u } }), { status: "not_found" });
  assert.deepEqual(await enrichProfileFromX(db, { profileId: id, deps: { lookUp: null, storePhoto: async (u) => u } }), { status: "skipped" });
  const bare = await person({ xHandle: null });
  assert.deepEqual(await enrichProfileFromX(bare.db, { profileId: bare.id, deps: { lookUp: async () => assert.fail("X asked"), storePhoto: async (u) => u } }), { status: "no_handle" });
  assert.equal((await read(db, id)).followers ?? 0, 0);
});
