// One's own profile against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { getOwnProfile, updateProfile } from "@/services/profiles";

const code = (c: string, reason?: string) => (e: unknown) => isAppError(e) && e.code === c && (!reason || e.details?.reason === reason);

async function fan(xHandle: string | null) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(profiles)
    .values({ email: `fan-${Math.random().toString(36).slice(2)}@example.com`, firstName: "Fan", xHandle, profileType: "user", slug: `fan-${Math.random().toString(36).slice(2)}` })
    .returning({ id: profiles.id });
  return { db, id: row.id };
}

test("the owner reads and saves their profile; anyone else is forbidden; an admin may edit", async () => {
  const { db, id } = await fan(null);
  const own = await getOwnProfile(db, { profileId: id });
  assert.equal(own.first_name, "Fan");
  assert.equal(own.reservedHandleTaken, false);

  const saved = await updateProfile(db, { profileId: id, patch: { first_name: "Ada", last_name: "Lovelace", bio: "Math.", interests: ["ai"], image_url: "ada.png" }, actor: { profileId: id } });
  assert.deepEqual([saved.first_name, saved.last_name, saved.bio, saved.image_url], ["Ada", "Lovelace", "Math.", "ada.png"]);
  const [row] = await db.select({ interests: profiles.interests }).from(profiles).where(eq(profiles.id, id));
  assert.deepEqual(row.interests, ["ai"]);

  await assert.rejects(updateProfile(db, { profileId: id, patch: { bio: "x" }, actor: { profileId: "someone-else" } }), code("forbidden"));
  const byAdmin = await updateProfile(db, { profileId: id, patch: { bio: "edited" }, actor: { profileId: null, isAdmin: true } });
  assert.equal(byAdmin.bio, "edited");
  await assert.rejects(getOwnProfile(db, { profileId: "00000000-0000-4000-8000-00000000dead" }), code("not_found"));
});

test("going public needs an X handle no reserved profile holds; unlinking X clears the handle", async () => {
  const noHandle = await fan(null);
  await assert.rejects(updateProfile(noHandle.db, { profileId: noHandle.id, patch: { is_public: true }, actor: { profileId: noHandle.id } }), code("invalid_input", "x_handle_required"));

  const { db } = noHandle;
  const linked = await fan("@public_ok_test");
  const pub = await updateProfile(db, { profileId: linked.id, patch: { is_public: true }, actor: { profileId: linked.id } });
  assert.equal(pub.is_public, true);
  const unlinked = await updateProfile(db, { profileId: linked.id, patch: { x_handle: null }, actor: { profileId: linked.id } });
  assert.equal(unlinked.x_handle, null);
});

test("one's own profile says whether a reserved profile holds its X handle, in one statement", async () => {
  const held = await fan("@held_handle_test");
  const free = await fan("@free_handle_test");
  const { db } = held;
  // `profiles_x_handle_unique` keeps two rows from sharing a handle today; the check guards the form against a
  // database without it, so the test lifts it to put a reserved row on the same handle.
  await db.execute(sql`alter table profiles drop constraint if exists profiles_x_handle_unique`);
  await db.insert(profiles).values({ email: null, firstName: "Scraped", xHandle: "@held_handle_test", profileType: "reserved", slug: `scraped-${Math.random().toString(36).slice(2)}` });
  const client = (db as unknown as { $client: { query: (...a: unknown[]) => unknown } }).$client;
  const query = client.query.bind(client);
  let statements = 0;
  client.query = (...a: unknown[]) => {
    statements += 1;
    return query(...a);
  };
  try {
    assert.equal((await getOwnProfile(db, { profileId: held.id })).reservedHandleTaken, true);
    assert.equal(statements, 1, "the row and the reserved check are one statement");
    assert.equal((await getOwnProfile(db, { profileId: free.id })).reservedHandleTaken, false);
  } finally {
    client.query = query;
  }
  // Its own row never counts as the holder, even when it is the reserved one.
  const [own] = await db.insert(profiles).values({ email: null, firstName: "Self", xHandle: "@self_handle_test", profileType: "reserved", slug: `self-${Math.random().toString(36).slice(2)}` }).returning({ id: profiles.id });
  assert.equal((await getOwnProfile(db, { profileId: own.id })).reservedHandleTaken, false);
});
