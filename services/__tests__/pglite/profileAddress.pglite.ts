// The proxy's profile-address check against real SQL (demo mode's PGlite database, the demo
// fixtures). Runs under Node's test runner (`npm run test:pglite`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { profiles as profilesTable } from "@/db/schema";
import { findLegacyProfileSlug, hasProfileAt, profileAddressOf } from "@/services/profiles";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const profiles = FIXTURES.profiles as Row[];
const withHandle = profiles.find((p) => typeof p.x_handle === "string" && p.x_handle !== `@${p.slug}`)!;

async function exists(segment: string) {
  const address = profileAddressOf(segment);
  assert.ok(address, segment);
  const result = await hasProfileAt(await getDemoDb(), address);
  return result;
}

test("finds a profile by slug, username and X handle", async () => {
  // The fixtures carry no usernames: give one profile a username.
  const db = await getDemoDb();
  await db.update(profilesTable).set({ username: "address_test_user" }).where(eq(profilesTable.slug, profiles[0].slug as string));
  assert.equal(await exists(profiles[0].slug as string), true);
  assert.equal(await exists("address_test_user"), true);
  assert.equal(await exists("@Address_Test_User"), true);
  assert.equal(await exists((withHandle.x_handle as string).toUpperCase()), true);
});

test("finds no profile at an unknown address", async () => {
  assert.equal(await exists("nope-000000"), false);
  assert.equal(await exists("@nope_000000"), false);
});

test("reads only what can be an address", () => {
  assert.deepEqual(profileAddressOf("%40Saylor"), { slug: "@saylor", username: "saylor", xHandle: "@saylor" });
  for (const segment of ["manifest.json", "a%2Cb", "%E0%A4%A", "a b", ""]) assert.equal(profileAddressOf(segment), null, segment);
});

test("findLegacyProfileSlug: a username first, then an X handle, to the slug; null for neither", async () => {
  const db = await getDemoDb();
  const people = (FIXTURES.profiles as Record<string, unknown>[]).filter((p) => p.slug);
  const withUsername = people.find((p) => typeof p.username === "string" && p.username)!;
  const withHandle = people.find((p) => typeof p.x_handle === "string")!;
  assert.equal(await findLegacyProfileSlug(db, { segment: String(withUsername.username) }), withUsername.slug);
  assert.equal(await findLegacyProfileSlug(db, { segment: String(withHandle.x_handle) }), withHandle.slug);
  assert.equal(await findLegacyProfileSlug(db, { segment: "nobody-by-that-name" }), null);
});
